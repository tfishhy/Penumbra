import { createGpuTimer } from "./gpu-timer.ts";
import { LIGHT_FLOATS, type Light, MAX_LIGHTS, packLights } from "./light.ts";
import type { FrameInfo } from "./overlay.ts";
import { lightingScale, lightingSize, type Quality } from "./quality.ts";
import binSource from "./shaders/bin.wgsl?raw";
import commonSource from "./shaders/common.wgsl?raw";
import shadowSource from "./shaders/shadows.wgsl?raw";
import { changedRange, packSlabs, SLAB_FLOATS, type Slab } from "./slab.ts";
import { MAX_PER_TILE, TILE_SIZE } from "./tiles.ts";

/**
 * GPU resources and per-frame commands for shadows:
 *   1. bin (compute): build each tile's list of relevant slabs;
 *   2a. quality "high": shade the canvas directly, or
 *   2b. "medium"/"low": shade a smaller lighting texture, then
 *   3.  composite it onto the canvas with edge-aware upsampling.
 * Tiles are in lighting-texture pixels in both cases.
 */
export interface ShadowPass {
  setQuality(quality: Quality): void;
  /** Upload slabs; only the changed range is written. Returns slabs uploaded. */
  setSlabs(slabs: readonly Slab[]): number;
  /**
   * Set the lights. Cursor lights sit at `pointer` (viewport CSS px); with
   * no pointer position yet they're left out.
   */
  setLights(lights: readonly Light[], pointer: { x: number; y: number } | null): void;
  encode(encoder: GPUCommandEncoder, frame: FrameInfo, scrollX: number, scrollY: number): void;
  /** Run after the frame was submitted (starts the GPU timing readback). */
  afterSubmit(): void;
  /** Latest GPU pass times in ms, or null without timestamp-query support. */
  readonly gpuTimings: GpuTimings | null;
  /** Current lighting-buffer size in pixels. */
  readonly lightingSize: readonly [number, number];
  destroy(): void;
}

export interface GpuTimings {
  binMs: number;
  /** Shading (direct or low-res). */
  shadeMs: number;
  /** Upsample/composite; null at quality "high" (no composite pass). */
  compositeMs: number | null;
  totalMs: number;
}

/** Pass indices for GPU timing. */
const PASS_BIN = 0;
const PASS_SHADE = 1;
const PASS_COMPOSITE = 2;

/**
 * Uniform block layout, mirroring `struct Uniforms` in common.wgsl. WGSL
 * aligns vec2f to 8 bytes; this order packs with no padding:
 *
 *   byte  0  scroll      vec2f        byte 16  slabCount   u32
 *   byte  8  pxPerCss    f32          byte 20  tilesX      u32
 *   byte 12  scale       f32          byte 24  tilesY      u32
 *                                     byte 28  lightCount  u32
 * (pxPerCss is *lighting* pixels per CSS px.)
 */
const UNIFORM_BYTES = 32;
/** The light array: always MAX_LIGHTS entries (a fixed-size uniform array). */
const LIGHTS_BYTES = MAX_LIGHTS * LIGHT_FLOATS * 4;
const SLAB_BYTES = SLAB_FLOATS * 4;

/** Lighting texture: r = shadow alpha, g = surface height (or −1 = mixed). */
const LIGHTING_FORMAT: GPUTextureFormat = "rg16float";

export function createShadowPass(
  device: GPUDevice,
  format: GPUTextureFormat,
  initialQuality: Quality = "auto",
): ShadowPass {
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

  // Premultiplied "over": out = src + dst × (1 − srcAlpha). Composites the
  // shadows over whatever the canvas was cleared to (transparent, or the
  // debug tint).
  const over: GPUBlendState = {
    color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
    alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  };
  const fullScreenPipeline = (
    label: string,
    entryPoint: string,
    target: GPUColorTargetState,
  ): GPURenderPipeline =>
    device.createRenderPipeline({
      label,
      layout: "auto",
      vertex: { module: shadeModule, entryPoint: "vs_main" },
      fragment: { module: shadeModule, entryPoint, targets: [target] },
      primitive: { topology: "triangle-list" },
    });
  const directPipeline = fullScreenPipeline("penumbra shade (direct)", "fs_main", {
    format,
    blend: over,
  });
  const lowresPipeline = fullScreenPipeline("penumbra shade (low-res)", "fs_lowres", {
    format: LIGHTING_FORMAT, // written, not blended
  });
  const compositePipeline = fullScreenPipeline("penumbra composite", "fs_composite", {
    format,
    blend: over,
  });

  const uniformData = new ArrayBuffer(UNIFORM_BYTES);
  const uniformF32 = new Float32Array(uniformData);
  const uniformU32 = new Uint32Array(uniformData);
  const uniformBuffer = device.createBuffer({
    label: "penumbra uniforms",
    size: UNIFORM_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  const lightsBuffer = device.createBuffer({
    label: "penumbra lights",
    size: LIGHTS_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  let lightData = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
  let lightCount = 0;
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
  let lightingTexture: GPUTexture | null = null;
  // Bilinear filtering for the composite's upsample. Clamp so the screen
  // border reads the edge texel instead of wrapping to the opposite side.
  const lightingSampler = device.createSampler({
    label: "penumbra lighting",
    magFilter: "linear",
    minFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });
  let bindGroups: {
    bin: GPUBindGroup;
    direct: GPUBindGroup;
    lowres: GPUBindGroup;
    composite: GPUBindGroup | null;
  } | null = null;
  let scale = lightingScale(initialQuality);
  let currentLightingSize: [number, number] = [0, 0];
  const timer = createGpuTimer(device, 3);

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

  // The lighting texture is (re)created when the lighting size changes.
  const ensureLightingTexture = (width: number, height: number) => {
    if (lightingTexture && lightingTexture.width === width && lightingTexture.height === height) {
      return lightingTexture;
    }
    lightingTexture?.destroy();
    lightingTexture = device.createTexture({
      label: "penumbra lighting",
      size: [width, height],
      format: LIGHTING_FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    if (bindGroups) bindGroups.composite = null;
    return lightingTexture;
  };

  const getBindGroups = () => {
    if (!slabBuffer || !tileCountsBuffer || !tileSlabsBuffer) throw new Error("buffers missing");
    const entries: GPUBindGroupEntry[] = [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: { buffer: slabBuffer } },
      { binding: 2, resource: { buffer: tileCountsBuffer } },
      { binding: 3, resource: { buffer: tileSlabsBuffer } },
      { binding: 6, resource: { buffer: lightsBuffer } },
    ];
    const group = (label: string, pipeline: GPUPipelineBase, extra: GPUBindGroupEntry[] = []) =>
      device.createBindGroup({
        label,
        layout: pipeline.getBindGroupLayout(0),
        entries: [...entries, ...extra],
      });
    bindGroups ??= {
      bin: group("penumbra bin", binPipeline),
      direct: group("penumbra shade (direct)", directPipeline),
      lowres: group("penumbra shade (low-res)", lowresPipeline),
      composite: null,
    };
    if (!bindGroups.composite && lightingTexture) {
      bindGroups.composite = group("penumbra composite", compositePipeline, [
        { binding: 4, resource: lightingTexture.createView() },
        { binding: 5, resource: lightingSampler },
      ]);
    }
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

    setLights(lights, pointer) {
      const packed = packLights(lights, pointer, lightData);
      lightData = packed.data;
      lightCount = packed.count;
      device.queue.writeBuffer(lightsBuffer, 0, lightData);
    },

    setQuality(quality) {
      scale = lightingScale(quality);
    },

    encode(encoder, frame, scrollX, scrollY) {
      // A full-screen pass into `view`: clear, then (optionally) one draw.
      const fullScreenPass = (
        label: string,
        view: GPUTextureView,
        clearValue: GPUColorDict,
        draw?: { pipeline: GPURenderPipeline; group: GPUBindGroup; timing: number },
      ) => {
        const rp = encoder.beginRenderPass({
          label,
          colorAttachments: [{ view, clearValue, loadOp: "clear", storeOp: "store" }],
          ...(draw && timer?.writes(draw.timing)),
        });
        if (draw) {
          rp.setPipeline(draw.pipeline);
          rp.setBindGroup(0, draw.group);
          rp.draw(3); // the full-screen triangle
        }
        rp.end();
      };

      if (lightCount === 0 || slabCount === 0) {
        fullScreenPass("penumbra clear", frame.view, frame.clearValue); // nothing to light
        return;
      }

      // Lighting resolution. At scale 1 the lighting buffer *is* the canvas.
      const [lw, lh] = lightingSize(frame.width, frame.height, scale);
      currentLightingSize = [lw, lh];
      const tilesX = Math.ceil(lw / TILE_SIZE);
      const tilesY = Math.ceil(lh / TILE_SIZE);
      ensureTileCapacity(tilesX * tilesY);
      const texture = scale < 1 ? ensureLightingTexture(lw, lh) : null;

      uniformF32[0] = scrollX;
      uniformF32[1] = scrollY;
      uniformF32[2] = frame.pxPerCss * scale; // lighting px per CSS px
      uniformF32[3] = scale;
      uniformU32[4] = slabCount;
      uniformU32[5] = tilesX;
      uniformU32[6] = tilesY;
      uniformU32[7] = lightCount;
      // queue.writeBuffer is ordered before the submit of this encoder, so
      // every pass sees these values.
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);

      const groups = getBindGroups();
      const cp = encoder.beginComputePass({ label: "penumbra bin", ...timer?.writes(PASS_BIN) });
      cp.setPipeline(binPipeline);
      cp.setBindGroup(0, groups.bin);
      cp.dispatchWorkgroups(Math.ceil(tilesX / 8), Math.ceil(tilesY / 8)); // 8×8 tiles per group
      cp.end();

      if (!texture) {
        fullScreenPass("penumbra shade (direct)", frame.view, frame.clearValue, {
          pipeline: directPipeline,
          group: groups.direct,
          timing: PASS_SHADE,
        });
        timer?.resolve(encoder);
        return;
      }
      fullScreenPass(
        "penumbra shade (low-res)",
        texture.createView(),
        { r: 0, g: 0, b: 0, a: 0 },
        {
          pipeline: lowresPipeline,
          group: groups.lowres,
          timing: PASS_SHADE,
        },
      );
      const composite = groups.composite;
      if (!composite) throw new Error("composite bind group missing");
      fullScreenPass("penumbra composite", frame.view, frame.clearValue, {
        pipeline: compositePipeline,
        group: composite,
        timing: PASS_COMPOSITE,
      });
      timer?.resolve(encoder);
    },

    afterSubmit() {
      timer?.afterSubmit();
    },

    get gpuTimings() {
      const t = timer?.latest;
      if (!t) return null;
      const binMs = t[PASS_BIN] ?? 0;
      const shadeMs = t[PASS_SHADE] ?? 0;
      const compositeMs = t[PASS_COMPOSITE] ?? null;
      return { binMs, shadeMs, compositeMs, totalMs: binMs + shadeMs + (compositeMs ?? 0) };
    },

    get lightingSize() {
      return currentLightingSize;
    },

    destroy() {
      slabBuffer?.destroy();
      tileCountsBuffer?.destroy();
      tileSlabsBuffer?.destroy();
      lightingTexture?.destroy();
      timer?.destroy();
      uniformBuffer.destroy();
      lightsBuffer.destroy();
    },
  };
}
