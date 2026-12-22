// What a page's first light with haze loads: the shader (haze.wgsl) and the
// passes that run it. Haze is marched at low resolution into a texture, blurred
// into a second, and the shading samples that.
import { hasDust, type Light } from "./light.ts";

export { default } from "./shaders/haze.wgsl?raw";

/**
 * The page's dust field: the most `dust` of any hazy light (0..1), and how
 * far it has drifted (that light's `dustPhase`, seconds). For the uniforms.
 */
export function beamDust(lights: readonly Light[]): [dust: number, time: number] {
  let dust = 0;
  let time = 0;
  for (const l of lights) {
    const d = Math.min(l.dust ?? 0, 1);
    if (hasDust(l) && d > dust) {
      dust = d;
      time = l.dustPhase ?? 0;
    }
  }
  return [dust, time];
}

/**
 * Haze is marched once per HAZE_CELL × HAZE_CELL CSS px (fs_haze); must
 * match HAZE_CELL in shadows.wgsl.
 */
export const HAZE_CELL = 4;
const FORMAT: GPUTextureFormat = "rgba16float";

type Pipelines = readonly [march: GPURenderPipeline, blur: GPURenderPipeline];
type Pass = (
  label: string,
  targets: { view: GPUTextureView; clearValue: GPUColorDict }[],
  draw: { pipeline: GPURenderPipeline; group: GPUBindGroup; timing: number },
) => void;

export interface Haze {
  /** `pipeline`: the shadow pass's own, for its shader module. */
  compile(
    pipeline: (
      label: string,
      entryPoint: string,
      targets: GPUColorTargetState[],
    ) => Promise<GPURenderPipeline>,
  ): Promise<Pipelines>;
  dust: typeof beamDust;
  /** The texture the haze ends up in, for a canvas of this size (CSS px). */
  view(width: number, height: number): GPUTextureView;
  /**
   * `entries`: the slabs, tiles, lights and masks fs_haze reads (not the
   * materials); a new array when one of them is another.
   */
  encode(pipelines: Pipelines, entries: GPUBindGroupEntry[], pass: Pass): void;
  destroy(): void;
}

/** `timing`: the first of its two places among the pass timings. */
export function createHaze(device: GPUDevice, timing: number): Haze {
  // fs_haze writes the first; fs_haze_blur reads it into the second.
  let textures: GPUTexture[] = [];
  let views: GPUTextureView[] = [];
  let groups: GPUBindGroup[] = [];
  let built: unknown[] = [];
  return {
    dust: beamDust,
    compile: (pipeline) =>
      Promise.all([
        pipeline("penumbra haze", "fs_haze", [{ format: FORMAT }]),
        pipeline("penumbra haze blur", "fs_haze_blur", [{ format: FORMAT }]),
      ]),
    view(width, height) {
      const w = Math.max(1, Math.ceil(width / HAZE_CELL));
      const h = Math.max(1, Math.ceil(height / HAZE_CELL));
      if (textures[0]?.width !== w || textures[0].height !== h) {
        for (const t of textures) t.destroy();
        textures = ["penumbra haze (raw)", "penumbra haze"].map((label) =>
          device.createTexture({
            label,
            size: [w, h],
            format: FORMAT,
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          }),
        );
        views = textures.map((t) => t.createView());
      }
      return views[1] as GPUTextureView;
    },
    encode(pipelines, entries, pass) {
      const [raw, blurred] = views as [GPUTextureView, GPUTextureView];
      const key = [pipelines, entries, raw];
      if (key.some((k, i) => k !== built[i])) {
        built = key;
        const group = (pipeline: GPURenderPipeline, list: GPUBindGroupEntry[]) =>
          device.createBindGroup({
            label: pipeline.label,
            layout: pipeline.getBindGroupLayout(0),
            entries: list,
          });
        groups = [
          group(pipelines[0], entries),
          group(pipelines[1], [{ binding: 11, resource: raw }]),
        ];
      }
      const [march, blur] = groups as [GPUBindGroup, GPUBindGroup];
      const clearValue = { r: 0, g: 0, b: 0, a: 0 };
      pass("penumbra haze", [{ view: raw, clearValue }], {
        pipeline: pipelines[0],
        group: march,
        timing,
      });
      pass("penumbra haze blur", [{ view: blurred, clearValue }], {
        pipeline: pipelines[1],
        group: blur,
        timing: timing + 1,
      });
    },
    destroy() {
      for (const t of textures) t.destroy();
    },
  };
}
