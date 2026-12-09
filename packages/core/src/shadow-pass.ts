import { type DirectionalLight, shadowStep } from "./light.ts";
import type { FrameInfo } from "./overlay.ts";
import binSource from "./shaders/bin.wgsl?raw";
import commonSource from "./shaders/common.wgsl?raw";
import shadowSource from "./shaders/shadows.wgsl?raw";
import { changedRange, packSlabs, SLAB_FLOATS, type Slab } from "./slab.ts";
import { MAX_PER_TILE, TILE_SIZE } from "./tiles.ts";

/**
 * GPU resources and per-frame commands for shadows:
 *   1. bin (compute): build each screen tile's list of relevant slabs;
 *   2. shade (render): full-screen pass that reads its tile's list.
 */
export interface ShadowPass {
  /** Upload slabs; only the changed range is written. Returns slabs uploaded. */
  setSlabs(slabs: readonly Slab[]): number;
  setLight(light: DirectionalLight): void;
  encode(encoder: GPUCommandEncoder, frame: FrameInfo, scrollX: number, scrollY: number): void;
  destroy(): void;
}

/**
 * Uniform block layout, mirroring `struct Uniforms` in common.wgsl. WGSL
 * aligns vec2f to 8 bytes; this order packs with no padding (40 bytes used,
 * buffer rounded up to 48):
 *
 *   byte  0  scroll      vec2f        byte 24  strength   f32
 *   byte  8  shadowStep  vec2f        byte 28  slabCount  u32
 *   byte 16  pxPerCss    f32          byte 32  tilesX     u32
 *   byte 20  softness    f32          byte 36  tilesY     u32
 */
const UNIFORM_BYTES = 48;
const SLAB_BYTES = SLAB_FLOATS * 4;

export function createShadowPass(device: GPUDevice, format: GPUTextureFormat): ShadowPass {
  // WGSL has no #include: each pass is the shared code + its own entry points.
  const binModule = device.createShaderModule({
    label: "penumbra bin",
    code: commonSource + binSource,
  });
  const shadeModule = device.createShaderModule({
    label: "penumbra shade",
    code: commonSource + shadowSource,
  });

  const binPipeline = device.createComputePipeline({
    label: "penumbra bin",
    layout: "auto",
    compute: { module: binModule, entryPoint: "bin_main" },
  });

  const shadePipeline = device.createRenderPipeline({
    label: "penumbra shade",
    layout: "auto",
    vertex: { module: shadeModule, entryPoint: "vs_main" },
    fragment: {
      module: shadeModule,
      entryPoint: "fs_main",
      targets: [
        {
          format,
          // Premultiplied "over": out = src + dst × (1 − srcAlpha). Composites
          // the shadows over whatever the pass was cleared to (transparent, or
          // the debug tint).
          blend: {
            color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
            alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
          },
        },
      ],
    },
    primitive: { topology: "triangle-list" },
  });

  const uniformData = new ArrayBuffer(UNIFORM_BYTES);
  const uniformF32 = new Float32Array(uniformData);
  const uniformU32 = new Uint32Array(uniformData);
  const uniformBuffer = device.createBuffer({
    label: "penumbra uniforms",
    size: UNIFORM_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  let light: DirectionalLight | null = null;
  let slabCount = 0;
  // What the GPU buffer currently holds, and a scratch array for the next
  // version. They swap after each upload, so nothing is allocated per frame.
  let current = new Float32Array(0);
  let scratch = new Float32Array(0);

  // Buffers that get re-created when they must grow. Bind groups reference
  // buffers, so they're rebuilt (lazily, at the next frame) whenever one is.
  let slabBuffer: GPUBuffer | null = null;
  let slabCapacity = 0;
  let tileCountsBuffer: GPUBuffer | null = null;
  let tileSlabsBuffer: GPUBuffer | null = null;
  let tileCapacity = 0;
  let bindGroups: { bin: GPUBindGroup; shade: GPUBindGroup } | null = null;

  // Grow by powers of two so adding elements one at a time doesn't
  // re-allocate every time. WebGPU can't bind a zero-size buffer: min 1.
  const ensureSlabCapacity = (count: number) => {
    if (slabBuffer && count <= slabCapacity) return;
    slabCapacity = Math.max(1, 2 ** Math.ceil(Math.log2(Math.max(count, 1))));
    slabBuffer?.destroy();
    slabBuffer = device.createBuffer({
      label: "penumbra slabs",
      size: slabCapacity * SLAB_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    bindGroups = null;
  };

  const ensureTileCapacity = (tiles: number) => {
    if (tileCountsBuffer && tiles <= tileCapacity) return;
    tileCapacity = 2 ** Math.ceil(Math.log2(Math.max(tiles, 1)));
    tileCountsBuffer?.destroy();
    tileSlabsBuffer?.destroy();
    tileCountsBuffer = device.createBuffer({
      label: "penumbra tile counts",
      size: tileCapacity * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    tileSlabsBuffer = device.createBuffer({
      label: "penumbra tile slabs",
      size: tileCapacity * MAX_PER_TILE * 4,
      usage: GPUBufferUsage.STORAGE,
    });
    bindGroups = null;
  };

  const getBindGroups = () => {
    if (bindGroups) return bindGroups;
    if (!slabBuffer || !tileCountsBuffer || !tileSlabsBuffer) throw new Error("buffers missing");
    const entries: GPUBindGroupEntry[] = [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: { buffer: slabBuffer } },
      { binding: 2, resource: { buffer: tileCountsBuffer } },
      { binding: 3, resource: { buffer: tileSlabsBuffer } },
    ];
    bindGroups = {
      bin: device.createBindGroup({
        label: "penumbra bin",
        layout: binPipeline.getBindGroupLayout(0),
        entries,
      }),
      shade: device.createBindGroup({
        label: "penumbra shade",
        layout: shadePipeline.getBindGroupLayout(0),
        entries,
      }),
    };
    return bindGroups;
  };

  ensureSlabCapacity(1);

  return {
    setSlabs(slabs) {
      const grew = !slabBuffer || slabs.length > slabCapacity;
      ensureSlabCapacity(slabs.length);
      scratch = packSlabs(slabs, scratch);
      // A re-created buffer is empty: everything must be uploaded.
      const range = grew
        ? slabs.length > 0
          ? ([0, slabs.length] as [number, number])
          : null
        : changedRange(current, slabCount, scratch, slabs.length);
      if (range && slabBuffer) {
        const [start, end] = range;
        device.queue.writeBuffer(
          slabBuffer,
          start * SLAB_BYTES,
          scratch,
          start * SLAB_FLOATS,
          (end - start) * SLAB_FLOATS,
        );
      }
      [current, scratch] = [scratch, current];
      slabCount = slabs.length;
      return range ? range[1] - range[0] : 0;
    },

    setLight(next) {
      light = { ...next };
    },

    encode(encoder, frame, scrollX, scrollY) {
      const pass = (draw: boolean) => {
        const rp = encoder.beginRenderPass({
          label: "penumbra shade",
          colorAttachments: [
            { view: frame.view, clearValue: frame.clearValue, loadOp: "clear", storeOp: "store" },
          ],
        });
        if (draw) {
          rp.setPipeline(shadePipeline);
          rp.setBindGroup(0, getBindGroups().shade);
          rp.draw(3); // the full-screen triangle
        }
        rp.end();
      };

      if (!light || slabCount === 0) {
        pass(false); // nothing to light: just clear
        return;
      }

      const tilesX = Math.ceil(frame.width / TILE_SIZE);
      const tilesY = Math.ceil(frame.height / TILE_SIZE);
      ensureTileCapacity(tilesX * tilesY);

      const [stepX, stepY] = shadowStep(light);
      uniformF32[0] = scrollX;
      uniformF32[1] = scrollY;
      uniformF32[2] = stepX;
      uniformF32[3] = stepY;
      uniformF32[4] = frame.pxPerCss;
      uniformF32[5] = Math.max(light.softness, 0);
      uniformF32[6] = Math.min(Math.max(light.strength, 0), 1);
      uniformU32[7] = slabCount;
      uniformU32[8] = tilesX;
      uniformU32[9] = tilesY;
      // queue.writeBuffer is ordered before the submit of this encoder, so
      // both passes see these values.
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);

      const groups = getBindGroups();
      const cp = encoder.beginComputePass({ label: "penumbra bin" });
      cp.setPipeline(binPipeline);
      cp.setBindGroup(0, groups.bin);
      cp.dispatchWorkgroups(Math.ceil(tilesX / 8), Math.ceil(tilesY / 8)); // 8×8 tiles per group
      cp.end();

      pass(true);
    },

    destroy() {
      slabBuffer?.destroy();
      tileCountsBuffer?.destroy();
      tileSlabsBuffer?.destroy();
      uniformBuffer.destroy();
    },
  };
}
