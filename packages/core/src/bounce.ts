import { bounceSpacing, type Cascade, cascade, cascadeCount, gridSize } from "./cascades.ts";
import bounceSource from "./shaders/bounce.wgsl?raw";
import commonSource from "./shaders/common.wgsl?raw";
import maskSource from "./shaders/mask.wgsl?raw";

/**
 * Bounce light: the GPU side of the radiance cascades in shaders/bounce.wgsl.
 * Loaded lazily (a separate chunk) the first time an emissive element
 * appears; pages without one never download it.
 *
 * Per frame, one compute pass: the scene texture, then cascades n−1 … 1
 * (each reading the one above it), then cascade 0 into the fluence texture
 * (blurred in two more dispatches, x then y) that the shading passes sample.
 */
export interface Bounce {
  /** Size the grid for this frame's view and write the cascade uniforms. */
  prepare(view: BounceView): void;
  /**
   * Record the bounce pass, after the bin pass. `shared` are the bindings it
   * shares with the other passes (uniforms, slabs, tile lists, materials);
   * the array must be a new one whenever any of them changed.
   */
  encode(
    encoder: GPUCommandEncoder,
    shared: readonly GPUBindGroupEntry[],
    timestampWrites?: GPUComputePassTimestampWrites,
  ): void;
  /** The fluence texture (rgb = light arriving per texel), once prepared. */
  readonly fluence: GPUTextureView | null;
  /** Viewport CSS px → fluence uv: multiply by this. */
  readonly uvScale: readonly [number, number];
  destroy(): void;
}

export interface BounceView {
  /** Viewport size, CSS px. */
  width: number;
  height: number;
  /** Lighting px per canvas px (quality.ts): sets the probe spacing. */
  lightingScale: number;
  /** How far glow reaches, CSS px. */
  reach: number;
}

/** Horizon slope for occlusion (see march() in bounce.wgsl): ≈ 14°. */
export const SLOPE = 0.25;

/**
 * The fluence blur (gi_blur_x/y in bounce.wgsl): σ in CSS px, so the halo
 * is the same size at every quality, but at least 1.5 grid texels, enough
 * to smooth the cascade artifacts of the coarse low-quality grid.
 */
const BLUR_SIGMA_CSS = 10;
const BLUR_MIN_SIGMA = 1.5;

/** Bytes per cascade uniform (struct Gi), and the stride between them. */
const GI_BYTES = 64;
const GI_STRIDE = 256; // minUniformBufferOffsetAlignment
/** One ray result: rgb as f16, packed in 2 × u32. */
const RAY_BYTES = 8;
/** Enough uniforms for any grid: 2^16 texels of reach. */
const MAX_CASCADES = 16;

const SCENE_FORMAT: GPUTextureFormat = "rgba16float";

/**
 * Async: its pipelines compile off the page's thread (a synchronous
 * compile froze the page, as for the shading pipelines in shadow-pass.ts).
 */
export async function createBounce(device: GPUDevice): Promise<Bounce> {
  const module = device.createShaderModule({
    label: "penumbra bounce",
    code: commonSource + maskSource + bounceSource,
  });
  const pipeline = (entryPoint: string) =>
    device.createComputePipelineAsync({
      label: `penumbra ${entryPoint}`,
      layout: "auto",
      compute: { module, entryPoint },
    });
  const [scenePipeline, cascadePipeline, finalPipeline, blurXPipeline, blurYPipeline] =
    await Promise.all([
      pipeline("gi_scene"),
      pipeline("gi_cascade"),
      pipeline("gi_final"),
      pipeline("gi_blur_x"),
      pipeline("gi_blur_y"),
    ]);

  const giData = new ArrayBuffer(MAX_CASCADES * GI_STRIDE);
  const giF32 = new Float32Array(giData);
  const giU32 = new Uint32Array(giData);
  const giBuffer = device.createBuffer({
    label: "penumbra bounce cascades",
    size: giData.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const sampler = device.createSampler({
    label: "penumbra bounce scene",
    magFilter: "linear",
    minFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });

  // Sized per grid; re-created (with the bind groups) when the grid changes.
  let grid: [number, number] = [0, 0];
  let count = 0;
  let cascades: Cascade[] = [];
  let sceneTexture: GPUTexture | null = null;
  let fluenceTexture: GPUTexture | null = null;
  // gi_final writes the raw fluence here; the blur's x pass writes `blurTemp`.
  let rawTexture: GPUTexture | null = null;
  let blurTemp: GPUTexture | null = null;
  let fluenceView: GPUTextureView | null = null;
  let rayBuffers: [GPUBuffer, GPUBuffer] | null = null;
  let groups: {
    scene: GPUBindGroup;
    cascades: GPUBindGroup[];
    final: GPUBindGroup;
    blurX: GPUBindGroup;
    blurY: GPUBindGroup;
  } | null = null;
  let groupsShared: readonly GPUBindGroupEntry[] | null = null;
  let spacingCss = 0;
  let reachTexels = 1;

  const resize = (w: number, h: number, n: number) => {
    if (sceneTexture && w === grid[0] && h === grid[1] && n === count) return;
    grid = [w, h];
    count = n;
    cascades = Array.from({ length: n }, (_, i) => cascade(i, w, h));
    sceneTexture?.destroy();
    fluenceTexture?.destroy();
    rawTexture?.destroy();
    blurTemp?.destroy();
    rayBuffers?.[0].destroy();
    rayBuffers?.[1].destroy();
    const texture = (label: string) =>
      device.createTexture({
        label,
        size: [w, h],
        format: SCENE_FORMAT,
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
    sceneTexture = texture("penumbra bounce scene");
    fluenceTexture = texture("penumbra fluence");
    fluenceView = fluenceTexture.createView();
    rawTexture = texture("penumbra fluence (raw)");
    blurTemp = texture("penumbra fluence (blur x)");
    // Cascade 0 is never stored (gi_final consumes it directly), so the
    // buffers hold the largest of cascades 1…n−1. At least 1 ray: WebGPU
    // can't bind an empty buffer.
    const rays = Math.max(1, ...cascades.slice(1).map((c) => c.rays));
    const buffer = (label: string) =>
      device.createBuffer({ label, size: rays * RAY_BYTES, usage: GPUBufferUsage.STORAGE });
    rayBuffers = [buffer("penumbra rays A"), buffer("penumbra rays B")];
    groups = null;
  };

  const writeUniforms = () => {
    const f32 = giF32;
    const u32 = giU32;
    cascades.forEach((c, i) => {
      const o = (i * GI_STRIDE) / 4;
      const up = cascades[i + 1];
      u32[o] = grid[0];
      u32[o + 1] = grid[1];
      f32[o + 2] = spacingCss;
      f32[o + 3] = SLOPE;
      u32[o + 4] = c.probesX;
      u32[o + 5] = c.probesY;
      u32[o + 6] = c.directions;
      u32[o + 7] = c.spacing;
      u32[o + 8] = up ? up.probesX : 0;
      u32[o + 9] = up ? up.probesY : 0;
      f32[o + 10] = c.start;
      f32[o + 11] = c.end;
      f32[o + 12] = reachTexels;
      f32[o + 13] = Math.max(BLUR_SIGMA_CSS / spacingCss, BLUR_MIN_SIGMA);
    });
    device.queue.writeBuffer(giBuffer, 0, giData, 0, count * GI_STRIDE);
  };

  // Cascade i writes buffer i % 2 and reads (i + 1) % 2, which cascade i+1
  // just wrote. The top cascade reads the other buffer too (unused: it has
  // nothing above), since a binding can't be left empty.
  const getGroups = (shared: readonly GPUBindGroupEntry[]) => {
    if (groups && groupsShared === shared) return groups;
    if (!sceneTexture || !fluenceView || !rawTexture || !blurTemp || !rayBuffers) {
      throw new Error("bounce not sized");
    }
    const raw = rawTexture.createView();
    const temp = blurTemp.createView();
    const [rayA, rayB] = rayBuffers;
    const rb = (i: number) => (i % 2 === 0 ? rayA : rayB);
    const gi = (i: number): GPUBindGroupEntry => ({
      binding: 10,
      resource: { buffer: giBuffer, offset: i * GI_STRIDE, size: GI_BYTES },
    });
    const scene = sceneTexture.createView();
    const read = [
      { binding: 12, resource: scene },
      { binding: 13, resource: sampler },
    ];
    // Each "auto" layout holds exactly the bindings its entry point uses.
    const byBinding = (list: number[]) => shared.filter((e) => list.includes(e.binding));
    const group = (label: string, p: GPUComputePipeline, entries: GPUBindGroupEntry[]) =>
      device.createBindGroup({ label, layout: p.getBindGroupLayout(0), entries });
    groups = {
      scene: group("penumbra gi_scene", scenePipeline, [
        ...byBinding([0, 1, 2, 3, 7, 20, 21]),
        gi(0),
        { binding: 11, resource: scene },
      ]),
      cascades: cascades.map((_, i) =>
        group(`penumbra gi_cascade ${i}`, cascadePipeline, [
          gi(i),
          ...read,
          { binding: 14, resource: { buffer: rb(i + 1) } },
          { binding: 15, resource: { buffer: rb(i) } },
        ]),
      ),
      final: group("penumbra gi_final", finalPipeline, [
        gi(0),
        ...read,
        { binding: 14, resource: { buffer: rb(1) } },
        { binding: 16, resource: raw },
      ]),
      blurX: group("penumbra gi_blur_x", blurXPipeline, [
        gi(0),
        { binding: 16, resource: temp },
        { binding: 17, resource: raw },
      ]),
      blurY: group("penumbra gi_blur_y", blurYPipeline, [
        gi(0),
        { binding: 16, resource: fluenceView },
        { binding: 17, resource: temp },
      ]),
    };
    groupsShared = shared;
    return groups;
  };

  return {
    prepare(view) {
      spacingCss = bounceSpacing(view.lightingScale);
      reachTexels = Math.max(view.reach / spacingCss, 1);
      const [w, h] = gridSize(view.width, view.height, spacingCss);
      resize(w, h, Math.min(cascadeCount(view.reach, spacingCss), MAX_CASCADES));
      writeUniforms();
    },

    encode(encoder, shared, timestampWrites) {
      const [w, h] = grid;
      const g = getGroups(shared);

      const pass = encoder.beginComputePass({
        label: "penumbra bounce",
        ...(timestampWrites && { timestampWrites }),
      });
      pass.setPipeline(scenePipeline);
      pass.setBindGroup(0, g.scene);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      // Top-down: each cascade merges the one above, already computed.
      // Dispatches in one pass are ordered, and storage writes of one are
      // visible to the next.
      pass.setPipeline(cascadePipeline);
      for (let i = count - 1; i >= 1; i--) {
        const c = cascades[i];
        if (!c) continue;
        pass.setBindGroup(0, g.cascades[i] ?? null);
        pass.dispatchWorkgroups(Math.ceil((c.probesX * c.directions) / 64), c.probesY);
      }
      pass.setPipeline(finalPipeline);
      pass.setBindGroup(0, g.final);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.setPipeline(blurXPipeline);
      pass.setBindGroup(0, g.blurX);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.setPipeline(blurYPipeline);
      pass.setBindGroup(0, g.blurY);
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.end();
    },

    get fluence() {
      return fluenceView;
    },

    get uvScale() {
      return [1 / (spacingCss * grid[0]), 1 / (spacingCss * grid[1])] as const;
    },

    destroy() {
      sceneTexture?.destroy();
      fluenceTexture?.destroy();
      rawTexture?.destroy();
      blurTemp?.destroy();
      rayBuffers?.[0].destroy();
      rayBuffers?.[1].destroy();
      giBuffer.destroy();
    },
  };
}
