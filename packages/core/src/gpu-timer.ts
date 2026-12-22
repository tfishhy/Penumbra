import type { GpuTimings } from "./shadow-pass.ts";

/**
 * GPU pass timing with `timestamp-query`.
 *
 * Each pass gets two query slots: the GPU writes a timestamp (ns) when the
 * pass begins and ends. After the frame's passes, the query set is resolved
 * into a buffer and copied to a *readback* buffer, which is mapped
 * asynchronously after submit. A small pool of readback buffers means timing
 * never stalls rendering: if all are still in flight, that frame simply
 * isn't timed.
 *
 * Browsers quantise timestamps (typically to 100 µs) to limit timing attacks,
 * so single-frame values are coarse. Average over many frames.
 */

export interface GpuTimer {
  /** `timestampWrites` for pass `index`, to spread into a pass descriptor. */
  writes(index: number): { timestampWrites?: GPUComputePassTimestampWrites };
  /** Record the resolve + copy. Call after the frame's passes, before finish(). */
  resolve(encoder: GPUCommandEncoder): void;
  /** Start the async readback. Call after the command buffer was submitted. */
  afterSubmit(): void;
  /** Latest durations in ms, per pass index (null = pass didn't run). */
  readonly latest: readonly (number | null)[] | null;
  /** The same by name, for scene.stats(). */
  readonly timings: GpuTimings | null;
  destroy(): void;
}

const POOL = 3;

export function createGpuTimer(device: GPUDevice, passes: number): GpuTimer | null {
  if (!device.features.has("timestamp-query")) return null;

  const count = passes * 2;
  const querySet = device.createQuerySet({ label: "penumbra timing", type: "timestamp", count });
  const resolveBuffer = device.createBuffer({
    label: "penumbra timing resolve",
    size: count * 8,
    usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
  });
  const free: GPUBuffer[] = Array.from({ length: POOL }, (_, i) =>
    device.createBuffer({
      label: `penumbra timing readback ${i}`,
      size: count * 8,
      usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
    }),
  );

  const used = new Array<boolean>(passes).fill(false);
  let pending: { buffer: GPUBuffer; used: boolean[] } | null = null;
  let latest: (number | null)[] | null = null;
  let destroyed = false;

  return {
    writes(index) {
      used[index] = true;
      return {
        timestampWrites: {
          querySet,
          beginningOfPassWriteIndex: index * 2,
          endOfPassWriteIndex: index * 2 + 1,
        },
      };
    },

    resolve(encoder) {
      if (!used.some(Boolean)) return; // nothing timed this frame
      const buffer = free.pop();
      if (buffer) {
        encoder.resolveQuerySet(querySet, 0, count, resolveBuffer, 0);
        encoder.copyBufferToBuffer(resolveBuffer, 0, buffer, 0, count * 8);
        pending = { buffer, used: [...used] };
      }
      used.fill(false);
    },

    afterSubmit() {
      const job = pending;
      pending = null;
      if (!job) return;
      job.buffer.mapAsync(GPUMapMode.READ).then(
        () => {
          if (destroyed) return;
          const t = new BigInt64Array(job.buffer.getMappedRange());
          latest = job.used.map((ran, i) =>
            ran ? Number((t[i * 2 + 1] ?? 0n) - (t[i * 2] ?? 0n)) / 1e6 : null,
          );
          job.buffer.unmap();
          free.push(job.buffer);
        },
        () => {
          // Device lost or destroyed mid-flight: drop this sample.
        },
      );
    },

    get latest() {
      return latest;
    },

    get timings() {
      if (!latest) return null;
      // In the order of the PASS_ indices of shadow-pass.ts.
      const [bin, shade, composite = null, bounce = null, haze = null, blur] = latest;
      const binMs = bin ?? 0;
      const shadeMs = shade ?? 0;
      const hazeMs = haze === null ? null : haze + (blur ?? 0);
      const totalMs = binMs + shadeMs + (composite ?? 0) + (bounce ?? 0) + (hazeMs ?? 0);
      return { binMs, bounceMs: bounce, hazeMs, shadeMs, compositeMs: composite, totalMs };
    },

    destroy() {
      destroyed = true;
      querySet.destroy();
      resolveBuffer.destroy();
      for (const b of free) b.destroy();
    },
  };
}
