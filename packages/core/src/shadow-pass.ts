import { type DirectionalLight, shadowStep } from "./light.ts";
import type { FrameInfo } from "./overlay.ts";
import shaderSource from "./shaders/shadows.wgsl?raw";
import { packSlabs, SLAB_FLOATS, type Slab } from "./slab.ts";

/**
 * GPU resources for the shadow pass: pipeline, uniform buffer, slab storage
 * buffer. It doesn't own the render pass; the overlay hands one in each frame.
 */
export interface ShadowPass {
  setSlabs(slabs: readonly Slab[]): void;
  setLight(light: DirectionalLight): void;
  draw(pass: GPURenderPassEncoder, frame: FrameInfo, scrollX: number, scrollY: number): void;
  destroy(): void;
}

/**
 * Uniform block layout, mirroring `struct Uniforms` in shadows.wgsl. WGSL
 * aligns vec2f to 8 bytes; this order packs with no padding:
 *
 *   byte  0  scroll      vec2f
 *   byte  8  shadowStep  vec2f
 *   byte 16  pxPerCss    f32
 *   byte 20  softness    f32
 *   byte 24  strength    f32
 *   byte 28  slabCount   u32
 */
const UNIFORM_BYTES = 32;
const SLAB_BYTES = SLAB_FLOATS * 4;

export function createShadowPass(device: GPUDevice, format: GPUTextureFormat): ShadowPass {
  const module = device.createShaderModule({ label: "penumbra shadows", code: shaderSource });

  const pipeline = device.createRenderPipeline({
    label: "penumbra shadows",
    layout: "auto",
    vertex: { module, entryPoint: "vs_main" },
    fragment: {
      module,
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
    label: "penumbra shadow uniforms",
    size: UNIFORM_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  let light: DirectionalLight | null = null;
  let slabCount = 0;
  let slabData = new Float32Array(0);
  let slabBuffer: GPUBuffer;
  let bindGroup: GPUBindGroup;

  // The storage buffer grows by powers of two, so adding elements one by one
  // doesn't re-allocate every time. WebGPU can't bind a zero-size buffer, so
  // the minimum capacity is one slab.
  let capacity = 0;
  const ensureCapacity = (count: number) => {
    if (count <= capacity) return;
    capacity = Math.max(1, 2 ** Math.ceil(Math.log2(count)));
    slabBuffer?.destroy();
    slabBuffer = device.createBuffer({
      label: "penumbra slabs",
      size: capacity * SLAB_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    bindGroup = device.createBindGroup({
      label: "penumbra shadows",
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuffer } },
        { binding: 1, resource: { buffer: slabBuffer } },
      ],
    });
  };
  ensureCapacity(1);

  return {
    setSlabs(slabs) {
      ensureCapacity(slabs.length);
      slabData = packSlabs(slabs, slabData);
      slabCount = slabs.length;
      if (slabCount > 0) {
        device.queue.writeBuffer(slabBuffer, 0, slabData, 0, slabCount * SLAB_FLOATS);
      }
    },

    setLight(next) {
      light = { ...next };
    },

    draw(pass, frame, scrollX, scrollY) {
      if (!light || slabCount === 0) return;
      const [stepX, stepY] = shadowStep(light);
      uniformF32[0] = scrollX;
      uniformF32[1] = scrollY;
      uniformF32[2] = stepX;
      uniformF32[3] = stepY;
      uniformF32[4] = frame.pxPerCss;
      uniformF32[5] = Math.max(light.softness, 0);
      uniformF32[6] = Math.min(Math.max(light.strength, 0), 1);
      uniformU32[7] = slabCount;
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);

      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(3); // the full-screen triangle
    },

    destroy() {
      slabBuffer.destroy();
      uniformBuffer.destroy();
    },
  };
}
