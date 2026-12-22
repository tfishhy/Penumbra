import type { Bounce } from "./bounce.ts";
import type { ElementLights } from "./element-light.ts";
import type { GpuTimer } from "./gpu-timer.ts";
import {
  beamDust,
  chaseOf,
  endOf,
  LIGHT_FLOATS,
  LIGHT_KIND,
  LIGHT_SHAPE_FLOATS,
  type Light,
  MAX_LIGHTS,
  needsViewport,
  type PackBeam,
  type PackExtras,
  packLights,
} from "./light.ts";
import { MASK_COLUMNS, MASK_MIPS, MASK_ROWS, MASK_SLOT_PX, type MaskImage } from "./mask.ts";
import {
  BLOOM_MIN,
  bloomOf,
  EMISSIVE,
  isExtended,
  MATERIAL_NAMES,
  MATERIALS,
  packMaterials,
  parseColor,
} from "./material.ts";
import type { FrameInfo } from "./overlay.ts";
import {
  type AutoQuality,
  createAutoQuality,
  lightingScale,
  lightingSize,
  type Quality,
  type QualityLevel,
} from "./quality.ts";
import beamStub from "./shaders/beam-stub.wgsl?raw";
import binSource from "./shaders/bin.wgsl?raw";
import bloomStub from "./shaders/bloom-stub.wgsl?raw";
import causticsStub from "./shaders/caustics-stub.wgsl?raw";
import commonSource from "./shaders/common.wgsl?raw";
import glareStub from "./shaders/glare-stub.wgsl?raw";
import goboStub from "./shaders/gobo-stub.wgsl?raw";
import groundedStub from "./shaders/grounded-stub.wgsl?raw";
import hazeStub from "./shaders/haze-stub.wgsl?raw";
import knobsStub from "./shaders/knobs-stub.wgsl?raw";
import maskStub from "./shaders/mask-stub.wgsl?raw";
import matxStub from "./shaders/matx-stub.wgsl?raw";
import nightStub from "./shaders/night-stub.wgsl?raw";
import reflectStub from "./shaders/reflect-stub.wgsl?raw";
import rimStub from "./shaders/rim-stub.wgsl?raw";
import shadowSource from "./shaders/shadows.wgsl?raw";
import {
  changedRange,
  hasSlabKnobs,
  isGlass,
  isTintedGlass,
  needsFrame,
  packSlabs,
  SLAB_FLOATS,
  type Slab,
} from "./slab.ts";
import { MAX_PER_TILE, TILE_SIZE } from "./tiles.ts";

/**
 * How far past the viewport a partial frame still draws, CSS px: room for
 * a scroll to begin before the next frame draws the whole canvas again.
 */
const PARTIAL_REACH = 96;

/**
 * GPU resources and per-frame commands for shadows:
 *   1. bin (compute): build each tile's list of relevant slabs;
 *   2a. quality "high": shade the canvas directly, or
 *   2b. "medium"/"low": shade a smaller lighting texture, then
 *   3.  composite it onto the canvas with edge-aware upsampling.
 * Tiles are in lighting-texture pixels in both cases.
 */
export interface ShadowPass {
  /**
   * Resolves once no pipeline is compiling and no shader part loading (the
   * features set so far can be drawn).
   */
  settled(): Promise<void>;
  setQuality(quality: Quality): void;
  /** Bounce-light settings, or null to switch it off. */
  setBounce(bounce: BounceSettings | null): void;
  /**
   * Upload slabs; only the changed range is written. Returns the number of
   * slabs uploaded, at least 1 if the element lights changed (either way
   * the frame must be redrawn).
   */
  setSlabs(slabs: readonly Slab[]): number;
  /** How dark the room is away from the lights, 0 (day) .. 1 (night). Default 0. */
  setNight(night: number): void;
  /** How much of the lighting is shown, 0..1 (the load fade; 1 otherwise). */
  setFade(fade: number): void;
  /** Elements as solid blocks (attached, contact-hardening shadows) or floating plates. */
  setGrounded(grounded: boolean): void;
  /** How glossy the page is, 0..1: reflections of raised elements (see reflected). */
  setGloss(gloss: number): void;
  /** The page's background colour (0..1 RGB), for coloured shadows. Default white. */
  setPageColor(rgb: readonly [number, number, number]): void;
  /** Upload one alpha mask (all its mip levels) into its atlas slot. */
  setMask(mask: MaskImage): void;
  /**
   * Set the lights. Cursor lights sit at `pointer` (viewport CSS px); with
   * no pointer position yet they're left out.
   */
  setLights(lights: readonly Light[], pointer: { x: number; y: number } | null): void;
  /**
   * `scrollX`/`scrollY`: the document position of the canvas's top-left
   * corner. `view`: the viewport's rectangle in the document (fixed
   * elements and viewport-fixed lights are placed against it); defaults to
   * the canvas itself.
   *
   * `partial`: draw only a strip around the viewport (PARTIAL_REACH), for
   * animation over a page that isn't scrolling. Returns whether it did: the
   * rest of the canvas is then empty until a whole frame is drawn.
   */
  encode(
    encoder: GPUCommandEncoder,
    frame: FrameInfo,
    scrollX: number,
    scrollY: number,
    view?: { x: number; y: number; width: number; height: number },
    partial?: boolean,
  ): boolean;
  /** Run after the frame was submitted (starts the GPU timing readback). */
  afterSubmit(): void;
  /** Latest GPU pass times in ms, or null without timestamp-query support. */
  readonly gpuTimings: GpuTimings | null;
  /** Current lighting-buffer size in pixels. */
  readonly lightingSize: readonly [number, number];
  /** The resolution in use: the preset, or what "auto" chose. */
  readonly level: QualityLevel;
  /** Effects quality "auto" switched off to keep within budget. */
  readonly effectsOff: readonly ("bounce" | "haze")[];
  /** Quality "auto" at its floor: draw only every Nth animation frame. */
  readonly drawInterval: number;
  /**
   * Whether the image depends on where the viewport is, not only on where
   * the canvas is: a light fixed to the viewport (cursor, bars, a sun with
   * parallax, a fixed element's light), a fixed element, or bounce light
   * (its probe grid covers the viewport). Otherwise a scroll that doesn't
   * move the canvas leaves the image as it is (roadmap 26.3).
   */
  readonly followsView: boolean;
  destroy(): void;
}

export interface BounceSettings {
  /** Veil strength: 0 = none, 1 = default. */
  strength: number;
  /** How far glow reaches, CSS px. */
  reach: number;
}

export interface GpuTimings {
  binMs: number;
  /** Bounce light (radiance cascades); null when no emitter is on the page. */
  bounceMs: number | null;
  /** Haze (light shafts) at low resolution; null when no light has haze. */
  hazeMs: number | null;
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
const PASS_BOUNCE = 3;
const PASS_HAZE = 4;
const PASS_HAZE_BLUR = 5;

/**
 * Haze is marched once per HAZE_CELL × HAZE_CELL CSS px (fs_haze); must
 * match HAZE_CELL in shadows.wgsl.
 */
export const HAZE_CELL = 4;
const HAZE_FORMAT: GPUTextureFormat = "rgba16float";

/**
 * Uniform block layout, mirroring `struct Uniforms` in common.wgsl. WGSL
 * aligns vec2f to 8 bytes; this order packs with no padding:
 *
 *   byte  0  scroll      vec2f        byte 16  slabCount   u32
 *   byte  8  pxPerCss    f32          byte 20  tilesX      u32
 *   byte 12  scale       f32          byte 24  tilesY      u32
 *                                     byte 28  lightCount  u32
 *   byte 32  bounceScale vec2f        byte 40  bounceGain  f32
 *                                     byte 44  (padding)
 *   byte 48  pageColor   vec3f        byte 60  shadowFloor f32
 *   byte 64  night       f32          byte 68  dust        f32
 *   byte 72  dustTime    f32          byte 76  gloss       f32
 *   byte 80  view        vec2f        byte 88  fade        f32
 *                                     byte 92  (padding)
 *   byte 96  canvas      vec2f        byte 104 (padding to 112)
 * (pxPerCss is *lighting* pixels per CSS px.)
 */
const UNIFORM_BYTES = 112; // struct Uniforms in common.wgsl, padded to 16
/**
 * Veil gain per unit of strength: opacity = 1 − exp(−gain × luminance of
 * the fluence). Tuned so a white button's light tints the card beside it
 * clearly but leaves its text legible (see docs/plans/M4-bounce-light.md).
 */
const BOUNCE_GAIN = 3;
/** The light array: always MAX_LIGHTS entries (a fixed-size uniform array). */
const LIGHTS_BYTES = MAX_LIGHTS * LIGHT_FLOATS * 4;
/** The lights' shapes, then beams' outlines (OUTLINE_SLOTS in common.wgsl). */
const SHAPES_FLOATS = (MAX_LIGHTS + 16) * LIGHT_SHAPE_FLOATS;
const SLAB_BYTES = SLAB_FLOATS * 4;

/** Low-res lighting: premultiplied colour, plus the surface height (or −1 = mixed). */
const LIGHTING_FORMAT: GPUTextureFormat = "rgba16float";
const SURFACE_FORMAT: GPUTextureFormat = "r16float";

/**
 * `onChange` is called when the pass needs a redraw by itself: when the
 * bounce-light chunk has finished loading.
 */
/** Optional shader features, each compiled in only while used (see shadows.wgsl). */
interface Features {
  /** Some light has haze: light shafts. */
  haze: boolean;
  /** Some glass is coloured: tinted shadows. */
  tint: boolean;
  /** Some slab is rotated (a CSS transform) or has uneven corners: per-slab frames. */
  frame: boolean;
  /** Some light is coloured: it tints the ground it lights. */
  hue: boolean;
  /** Some light has extent (a bar or panel): lit from its nearest point. */
  shaped: boolean;
  /** Some slab is glass: refraction hint and inner shadow (see glassEdgeAt). */
  glass: boolean;
  /** Some light is a spotlight: its cone is evaluated (see spotReach). */
  spot: boolean;
  /** Some light is a beam: light along the page from an opening (see beamReach). */
  beam: boolean;
  /** The sky has a gradient: bottom bevels are shaded. */
  sky: boolean;
  /** Some slab uses an extended material (paper, acrylic…; see isExtended). */
  matx: boolean;
  /** Some slab has per-element material knobs (data-roughness…). */
  knobs: boolean;
  /** Some slab's material has a sharp enough highlight to bloom. */
  bloom: boolean;
  /** Some light has glare: a halo where it hangs (see glareAt). */
  glare: boolean;
  /** Elements are solid blocks: shadows attached to their base (see nearestLayer). */
  grounded: boolean;
  /** Some light casts a pattern: window, blinds, leaves, water (see goboAt). */
  gobo: boolean;
  /** The page is dark (night > 0): lamp pools and the room's exposure (see nightRoom). */
  night: boolean;
  /** Some slab casts the shadow of its shape (an icon, letters): see maskCover. */
  mask: boolean;
  /** Some light has two colours: see lightAt. */
  ends: boolean;
  /** The page is glossy: raised elements are reflected on it (see reflected). */
  reflect: boolean;
}

/**
 * The features that are override constants in the shaders (HAZE, TINT…,
 * their names in capitals), then the ones that aren't: `night`, `reflect`,
 * `mask` and `ends` swap a stub for their code instead.
 */
export const OVERRIDES = [
  "haze",
  "tint",
  "frame",
  "hue",
  "glass",
  "shaped",
  "spot",
  "beam",
  "sky",
  "matx",
  "knobs",
  "bloom",
  "glare",
  "grounded",
  "gobo",
] as const satisfies readonly (keyof Features)[];

/**
 * How much of the colour beneath a shadow must keep on a page of this
 * background colour: SHADOW_FLOOR on near-black pages, easing to 0 by
 * relative luminance 0.25 (about L* 57). On a dark page a shadow can only
 * darken by a few L*, while light text in it loses most of its contrast:
 * measured in the lab, text in red glass's shadow fell from 15:1 to 4.8:1.
 */
export const SHADOW_FLOOR = 0.7;
export function shadowFloor([r, g, b]: readonly [number, number, number]): number {
  const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const y = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const t = Math.min(Math.max(y / 0.25, 0), 1);
  return SHADOW_FLOOR * (1 - t * t * (3 - 2 * t)); // 1 − smoothstep
}

/** Saturation of a light's colour, 1 − min/max, as the shader computes it. */
const SATURATED = 0.01;

/** Table indices of the materials whose highlights bloom (the BLOOM feature). */
const BLOOMING = new Set(
  MATERIAL_NAMES.flatMap((name, i) => (bloomOf(MATERIALS[name]) > BLOOM_MIN ? [i] : [])),
);
/** Table indices of the extended materials (the MATX feature). */
const EXTENDED_MATERIALS = new Set(
  MATERIAL_NAMES.flatMap((name, i) => (isExtended(MATERIALS[name]) ? [i] : [])),
);
const saturation = (l: Light) => {
  const c = parseColor(l.color) ?? [1, 1, 1];
  const peak = Math.max(...c);
  return peak > 0 ? 1 - Math.min(...c) / peak : 0;
};

/**
 * Warns, once, that lights past MAX_LIGHTS were dropped (scene lights come
 * first, then data-light and data-backlight elements). One per shadow pass,
 * so once per scene: lights are re-packed on every change.
 */
export function dropWarner(): (dropped: number) => void {
  let warned = false;
  return (dropped) => {
    if (dropped > 0 && !warned) {
      warned = true;
      console.warn(`[penumbra] ${dropped} light(s) dropped: at most ${MAX_LIGHTS} per scene`);
    }
  };
}

export function createShadowPass(
  device: GPUDevice,
  format: GPUTextureFormat,
  initialQuality: Quality = "auto",
  onChange?: () => void,
): ShadowPass {
  // Set by destroy(); read by the async compiles and loads (declared first:
  // the first compile starts while the pass is being built).
  let destroyed = false;
  // WGSL has no #include: each pass is the shared code + its own entry points.
  const binModule = device.createShaderModule({
    label: "penumbra bin",
    code: commonSource + binSource,
  });
  // Optional effects whose shader code is loaded only once a page uses
  // them (patterns: gobo.wgsl; grounded shadows: grounded.wgsl; glass
  // caustics: caustics.wgsl; highlight bloom: bloom.wgsl; haze's passes:
  // haze.wgsl; material knobs: knobs.wgsl; glare: glare.wgsl; beams: beam.wgsl; edges
  // catching a glow: rim.wgsl, with bounce light; night: night.wgsl; a glossy page's reflections: reflect.wgsl; the extended
  // materials: matx.wgsl), so they
  // don't add to every page's download; until then a stub stands in.
  // Loading one rebuilds the module and the pipelines.
  const extra = (stub: string, load: () => Promise<{ default: string }>) => ({
    stub,
    load,
    code: null as string | null,
    wanted: false,
    loading: false,
  });
  let packBeam: PackBeam | null = null; // with the beams' shader
  let packExtras: PackExtras | null = null;
  const withPack = (code: Promise<{ default: string }>) =>
    Promise.all([code, import("./pack-extras.ts")]).then(([shader, m]) => {
      packExtras = m.packExtras;
      if (!destroyed) uploadLights();
      return shader;
    });
  const extras = {
    gobo: extra(goboStub, () => withPack(import("./shaders/gobo.wgsl?raw"))),
    grounded: extra(groundedStub, () => import("./shaders/grounded.wgsl?raw")),
    glass: extra(causticsStub, () => import("./shaders/caustics.wgsl?raw")),
    bloom: extra(bloomStub, () => import("./shaders/bloom.wgsl?raw")),
    haze: extra(hazeStub, () => import("./shaders/haze.wgsl?raw")),
    knobs: extra(knobsStub, () => import("./shaders/knobs.wgsl?raw")),
    beam: extra(beamStub, () =>
      import("./beam-gpu.ts").then((m) => {
        packBeam = m.packBeam;
        if (!destroyed) uploadLights();
        return m;
      }),
    ),
    glare: extra(glareStub, () => withPack(import("./shaders/glare.wgsl?raw"))),
    rim: extra(rimStub, () => import("./shaders/rim.wgsl?raw")),
    night: extra(nightStub, () => import("./shaders/night.wgsl?raw")),
    reflect: extra(reflectStub, () => import("./shaders/reflect.wgsl?raw")),
    ends: extra("", () => withPack(import("./shaders/ends.wgsl?raw"))),
    mask: extra(maskStub, () => import("./shaders/mask.wgsl?raw")),
    matx: extra(matxStub, () => import("./shaders/matx.wgsl?raw")),
  };
  const shadeCode = () => {
    const code =
      commonSource +
      shadowSource +
      Object.values(extras)
        .map((x) => x.code ?? x.stub)
        .join("");
    // Not by a stub: pages without one keep reading their lights straight.
    return extras.ends.code ? code.replaceAll("= lights[li];", "= lightAt(li, p);") : code;
  };
  let shadeModule = device.createShaderModule({ label: "penumbra shade", code: shadeCode() });

  // Every pipeline compiles asynchronously (owner report, 2026-12-12: the
  // page froze while a WebGPU page loaded). A synchronous create blocks the
  // page's thread where the browser compiles there (Safari), and elsewhere
  // stalls the GPU process that draws the whole tab (Chrome on Windows
  // compiles large shaders for seconds). Async, the page keeps running;
  // until a set is ready the last one keeps drawing (nothing at first).
  // `pending` is every compile and shader load in flight: `settled()`
  // waits for them, so the scene's `ready` means its first frame is lit.
  const pending = new Set<Promise<unknown>>();
  const track = <T>(p: Promise<T>): Promise<T> => {
    pending.add(p);
    const done = () => pending.delete(p);
    p.then(done, done);
    return p;
  };

  // Each slab's influence box, once per frame (bin.wgsl, box_main), then
  // each tile's list from those boxes (bin_main).
  let boxPipeline: GPUComputePipeline | null = null;
  let binPipeline: GPUComputePipeline | null = null;
  const compute = (label: string, entryPoint: string) =>
    device.createComputePipelineAsync({
      label,
      layout: "auto",
      compute: { module: binModule, entryPoint },
    });
  track(
    Promise.all([compute("penumbra boxes", "box_main"), compute("penumbra bin", "bin_main")]),
  ).then(
    ([box, bin]) => {
      boxPipeline = box;
      binPipeline = bin;
      bindGroups = null;
      onChange?.();
    },
    (error: unknown) => console.warn("penumbra: the bin pipelines failed to compile", error),
  );

  // Premultiplied "over": out = src + dst × (1 − srcAlpha). Composites the
  // shadows over whatever the canvas was cleared to (transparent, or the
  // debug tint).
  const over: GPUBlendState = {
    color: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
    alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
  };
  // The shading pipelines come in variants, one per set of optional
  // features (haze, coloured glass, rotated slabs or uneven corners,
  // coloured lights), each compiled only once a page needs it. The shader's
  // override constants (HAZE, TINT, FRAME, HUE)
  // are fixed per pipeline, so a variant without a feature carries none of
  // its code (see shadows.wgsl).
  const shadingPipelines = async (on: Features) => {
    const constants = Object.fromEntries(OVERRIDES.map((f) => [f.toUpperCase(), +on[f]]));
    const module = shadeModule;
    const pipeline = (
      label: string,
      entryPoint: string,
      targets: GPUColorTargetState[],
      vertex = "vs_main",
    ) =>
      device.createRenderPipelineAsync({
        label,
        layout: "auto",
        vertex: { module, entryPoint: vertex },
        fragment: { module, entryPoint, targets, constants },
        primitive: { topology: "triangle-list" },
      });
    const [direct, lowres, upsample, composite, hazePipeline, hazeBlur] = await Promise.all([
      pipeline("penumbra shade (direct)", "fs_main", [{ format, blend: over }]),
      // Two render targets, written (not blended): colour, and surface height.
      pipeline("penumbra shade (low-res)", "fs_lowres", [
        { format: LIGHTING_FORMAT },
        { format: SURFACE_FORMAT },
      ]),
      // The composite: every pixel that can be interpolated, then the edges.
      pipeline("penumbra upsample", "fs_upsample", [{ format, blend: over }]),
      pipeline("penumbra composite", "fs_composite", [{ format, blend: over }], "vs_edges"),
      // Only pages with haze compile the haze pass.
      on.haze ? pipeline("penumbra haze", "fs_haze", [{ format: HAZE_FORMAT }]) : null,
      on.haze ? pipeline("penumbra haze blur", "fs_haze_blur", [{ format: HAZE_FORMAT }]) : null,
    ]);
    return { direct, lowres, upsample, composite, haze: hazePipeline, hazeBlur };
  };
  type Pipelines = Awaited<ReturnType<typeof shadingPipelines>>;
  // Compiled variants by feature key. A rebuilt shade
  // module (an extra's code arrived) starts a new generation: older
  // compiles are dropped when they finish.
  const variants = new Map<string, Pipelines>();
  let generation = 0;
  const features = Object.fromEntries(
    [...OVERRIDES, "night", "reflect", "mask", "ends"].map((f) => [f, false]),
  ) as unknown as Features;
  const featureKey = () => Object.values(features).join();
  let pipelines: Pipelines | null = null;
  // One compile at a time, and always of the features wanted *now*: a page
  // turns its features on one by one as it starts (night, haze, a spot…),
  // and compiling each step in turn queued five sets (3.2 s in software)
  // of which only the last was ever drawn. When a compile finishes, the
  // latest features are compiled next if they differ; the steps between
  // are skipped.
  let busy = false;
  const flush = () => {
    if (busy || destroyed) return;
    const key = featureKey();
    const ready = variants.get(key);
    if (ready) {
      if (ready !== pipelines) {
        pipelines = ready;
        bindGroups = null;
        onChange?.();
      }
      return;
    }
    busy = true;
    const gen = generation;
    track(shadingPipelines({ ...features })).then(
      (set) => {
        busy = false;
        if (destroyed) return;
        // Compiled from an older shader module (an extra's code arrived
        // meanwhile): not kept.
        if (gen === generation) variants.set(key, set);
        flush();
      },
      (error: unknown) => {
        busy = false;
        console.warn("penumbra: a shading pipeline failed to compile", error);
      },
    );
  };
  flush();
  // Switch pipeline variants when a feature turns on or off. "auto"
  // layouts tie bind groups to their pipeline, so those are rebuilt too.
  const selectFeatures = (change: Partial<Features>) => {
    for (const name of Object.keys(extras) as (keyof typeof extras)[]) {
      const extra = extras[name];
      if (name === "rim") continue; // no override: loaded with bounce
      const on = change[name];
      if (on === undefined) continue;
      extra.wanted = on;
      if (on && !extra.code) {
        loadExtra(name);
        change = { ...change, [name]: false }; // until its code is here
      }
    }
    Object.assign(features, change);
    // Compiled already: drawn from the next frame. Not yet: compiled (or
    // queued), the current set drawing meanwhile.
    flush();
  };

  const loadExtra = (name: keyof typeof extras) => {
    const extra = extras[name];
    if (extra.loading) return;
    extra.loading = true;
    track(extra.load()).then(
      (m) => {
        if (destroyed) return;
        extra.code = m.default;
        shadeModule = device.createShaderModule({ label: "penumbra shade", code: shadeCode() });
        generation++;
        variants.clear();
        selectFeatures(name === "rim" ? {} : { [name]: extra.wanted });
        onChange?.();
      },
      (error: unknown) => {
        // Offline, or the chunk is missing: the page just goes without it.
        console.warn(`penumbra: ${name} shader failed to load`, error);
      },
    );
  };

  const uniformData = new ArrayBuffer(UNIFORM_BYTES);
  const uniformF32 = new Float32Array(uniformData);
  const uniformU32 = new Uint32Array(uniformData);
  uniformF32.set([1, 1, 1], 12); // pageColor: white until the page says otherwise
  uniformF32[22] = 1; // fade: the lighting in full (see setFade)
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
  // Any slab is position: fixed (placed against the viewport).
  let anyFixed = false;
  // Positioned lights' shapes (bars, panels), a separate array: see
  // lightShapes in common.wgsl.
  const lightShapesBuffer = device.createBuffer({
    label: "penumbra light shapes",
    size: SHAPES_FLOATS * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  let shapeData = new Float32Array(SHAPES_FLOATS);
  // Lights on the right or bottom edge are placed from the viewport's size:
  // the last lights set, and the viewport (CSS px) they were packed for.
  let lastLights: { lights: readonly Light[]; pointer: { x: number; y: number } | null } | null =
    null;
  let packedViewport: { width: number; height: number } | null = null;
  // Lights from elements (data-light, Slab.light), after the app's own;
  // those of fixed elements are in viewport px. Re-packed when they change.
  // The code (element-light.ts) loads with the first.
  let elements: ElementLights = { key: "", lights: [], sources: new Map() };
  let element: typeof import("./element-light.ts") | null = null;
  let elementLoading = false;
  let lastSlabs: readonly Slab[] = [];
  /** Whether the element lights have changed; they are uploaded then. */
  const readElements = (): boolean => {
    if (!element) {
      if (!elementLoading && lastSlabs.some((s) => s.light)) {
        elementLoading = true;
        track(import("./element-light.ts")).then((m) => {
          element = m;
          if (!destroyed && readElements()) onChange?.();
        });
      }
      return false;
    }
    const next = element.elementLights(lastSlabs, elements.key);
    if (!next) return false;
    elements = next;
    uploadLights();
    return true;
  };
  // The material table is fixed for now: written once.
  const materialData = packMaterials();
  const materialsBuffer = device.createBuffer({
    label: "penumbra materials",
    size: materialData.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  device.queue.writeBuffer(materialsBuffer, 0, materialData);
  let lightCount = 0;
  const warnDropped = dropWarner();
  let slabCount = 0;
  // Some light shows on a page with nothing raised: a lamp's pool, or haze.
  let lightsPage = false;
  // What the GPU buffer currently holds, and a scratch array for the next
  // version. They swap after each upload, so nothing is allocated per frame.
  let current = new Float32Array(0);
  let scratch = new Float32Array(0);

  // Buffers that get re-created when they must grow. Bind groups reference
  // buffers, so they're rebuilt (lazily, at the next frame) whenever one is.
  let slabBuffer: GPUBuffer | null = null;
  let boxBuffer: GPUBuffer | null = null; // one vec4f per slab (bin.wgsl)
  let slabCapacity = 0;
  let tileCountsBuffer: GPUBuffer | null = null;
  let tileSlabsBuffer: GPUBuffer | null = null;
  let tileCapacity = 0;
  let lightingTexture: GPUTexture | null = null;
  let surfaceTexture: GPUTexture | null = null;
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
    shared: GPUBindGroupEntry[];
    boxes: GPUBindGroup;
    bin: GPUBindGroup;
    direct: GPUBindGroup;
    lowres: GPUBindGroup;
    upsample: GPUBindGroup | null;
    composite: GPUBindGroup | null;
    haze: GPUBindGroup | null;
    hazeBlur: GPUBindGroup | null;
  } | null = null;
  let currentLightingSize: [number, number] = [0, 0];
  // GPU pass timings (gpu-timer.ts): loaded on first use, and only where
  // the device can take timestamps (roadmap 18.4). Until it arrives a frame
  // or two in, frames are timed as on devices without timestamp-query.
  let timer: GpuTimer | null = null;
  if (device.features.has("timestamp-query"))
    void import("./gpu-timer.ts").then((m) => {
      if (!destroyed) timer = m.createGpuTimer(device, 6);
    });

  // Quality "auto" (roadmap 1.17): measure each drawn frame's GPU time and
  // let the controller in quality.ts pick the resolution. With
  // timestamp-query the measure is the sum of the pass times; without it,
  // the time from submit until the queue reports the work done (an upper
  // bound: it includes queueing, so auto errs towards lower resolution).
  let auto: AutoQuality | null = null;
  let level: QualityLevel = "medium";
  let scale = 0.5;
  let fedTimings: readonly (number | null)[] | null = null;
  let waitingForQueue = false;
  // Timings arrive a few frames late (the readback pool): after a change,
  // skip that many so samples from the old resolution don't count.
  let settle = 0;
  // Whether some light asks for haze; auto may still switch it off.
  let hazeWanted = false;
  const applyQuality = (quality: Quality) => {
    auto = quality === "auto" ? createAutoQuality() : null;
    if (hazeWanted) selectFeatures({ haze: true });
    level = auto ? auto.level : (quality as QualityLevel);
    scale = lightingScale(level);
    settle = 0;
  };
  applyQuality(initialQuality);
  const autoSample = (ms: number) => {
    if (!auto) return;
    if (settle > 0) {
      settle--;
      return;
    }
    const next = auto.sample(ms);
    if (!next) return;
    level = next;
    scale = lightingScale(next);
    // Below "low", auto turns bounce and then haze off (roadmap 6.3).
    selectFeatures({ haze: hazeWanted && auto.haze });
    settle = 3;
    onChange?.(); // redraw at the new resolution
  };

  // Bounce light. The code is a separate chunk, loaded the first time an
  // emitter appears. Until then (and with bounce off, or no emitter on the
  // page) shading samples a 1×1 black texture with gain 0.
  let bounceSettings: BounceSettings | null = null;
  let hasEmitters = false;
  let bounce: Bounce | null = null;
  let bounceLoading = false;
  const blankFluence = device.createTexture({
    label: "penumbra fluence (none)",
    size: [1, 1],
    format: "rgba16float",
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  const blankView = blankFluence.createView();
  let boundFluence = blankView;
  // The haze texture (fs_haze writes it, shading reads it), or the blank
  // texture while no light has haze.
  let hazeTexture: GPUTexture | null = null;
  let boundHaze = blankView;
  let hazeTextureView: GPUTextureView | null = null;
  // fs_haze writes here; fs_haze_blur reads it into hazeTexture.
  let hazeRawTexture: GPUTexture | null = null;
  let hazeRawView: GPUTextureView | null = null;

  // Alpha masks (data-depth-shape="alpha"): one atlas of 8 slots, each a
  // 128 px square with its own mip chain, so a wide penumbra can read a
  // pre-blurred level instead of many texels. Until the first mask arrives
  // shading binds a 1×1 stand-in (the shaders always declare the binding).
  const blankMask = device.createTexture({
    label: "penumbra masks (none)",
    size: [1, 1],
    format: "rgba8unorm",
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  let maskAtlas: GPUTexture | null = null;
  let boundMask = blankMask.createView();
  const maskSampler = device.createSampler({
    label: "penumbra masks",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
    addressModeU: "clamp-to-edge",
    addressModeV: "clamp-to-edge",
  });
  const loadBounce = () => {
    if (bounce || bounceLoading || !bounceSettings || !hasEmitters) return;
    bounceLoading = true;
    track(import("./bounce.ts").then((m) => m.createBounce(device))).then(
      (created) => {
        if (destroyed) return;
        bounce = created;
        loadExtra("rim"); // edges catching the glow
        onChange?.();
      },
      (error: unknown) => {
        // Offline, or the chunk is missing: the page just has no glow.
        console.warn("penumbra: bounce light failed to load", error);
      },
    );
  };
  const bounceActive = () => !!(bounce && bounceSettings && hasEmitters && (auto?.bounce ?? true));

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
    boxBuffer?.destroy();
    boxBuffer = device.createBuffer({
      label: "penumbra slab boxes",
      size: slabCapacity * 16,
      usage: GPUBufferUsage.STORAGE,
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

  // The lighting textures are (re)created when the lighting size changes.
  const ensureLightingTextures = (width: number, height: number) => {
    if (
      !lightingTexture ||
      !surfaceTexture ||
      lightingTexture.width !== width ||
      lightingTexture.height !== height
    ) {
      lightingTexture?.destroy();
      surfaceTexture?.destroy();
      const texture = (label: string, format: GPUTextureFormat) =>
        device.createTexture({
          label,
          size: [width, height],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
      lightingTexture = texture("penumbra lighting", LIGHTING_FORMAT);
      surfaceTexture = texture("penumbra surfaces", SURFACE_FORMAT);
      if (bindGroups) bindGroups.composite = null;
    }
    return { color: lightingTexture, surface: surfaceTexture };
  };

  const getBindGroups = () => {
    const set = pipelines;
    if (!set || !boxPipeline || !binPipeline) throw new Error("pipelines not compiled");
    if (!slabBuffer || !boxBuffer || !tileCountsBuffer || !tileSlabsBuffer) {
      throw new Error("buffers missing");
    }
    // "auto" layouts contain exactly the bindings each pipeline's shaders
    // use, and a bind group must match its layout: the bin pass doesn't
    // read materials, and only the composite reads the lighting textures.
    const entries: GPUBindGroupEntry[] = [
      { binding: 0, resource: { buffer: uniformBuffer } },
      { binding: 1, resource: { buffer: slabBuffer } },
      { binding: 2, resource: { buffer: tileCountsBuffer } },
      { binding: 3, resource: { buffer: tileSlabsBuffer } },
      { binding: 6, resource: { buffer: lightsBuffer } },
      { binding: 12, resource: { buffer: lightShapesBuffer } },
    ];
    const shared = [...entries, { binding: 7, resource: { buffer: materialsBuffer } }];
    const shading = [
      ...shared,
      { binding: 5, resource: lightingSampler },
      { binding: 9, resource: boundFluence },
      { binding: 10, resource: boundHaze },
      { binding: 20, resource: boundMask },
      { binding: 21, resource: maskSampler },
    ];
    const group = (label: string, pipeline: GPUPipelineBase, list: GPUBindGroupEntry[]) =>
      device.createBindGroup({ label, layout: pipeline.getBindGroupLayout(0), entries: list });
    bindGroups ??= {
      shared,
      // "auto" layouts: the box pass reads the slabs and lights, the bin
      // pass the boxes, the tile lists and the lights (which ones each
      // tile needs, roadmap 17.4).
      boxes: group("penumbra boxes", boxPipeline, [
        ...entries.filter((e) => e.binding !== 2 && e.binding !== 3),
        { binding: 4, resource: { buffer: boxBuffer } },
      ]),
      bin: group("penumbra bin", binPipeline, [
        ...shared,
        { binding: 4, resource: { buffer: boxBuffer } },
      ]),
      direct: group("penumbra shade (direct)", set.direct, shading),
      lowres: group("penumbra shade (low-res)", set.lowres, shading),
      upsample: null,
      composite: null,
      // fs_haze reads the slabs, tiles, lights and masks; not the materials.
      haze: set.haze
        ? group("penumbra haze", set.haze, [
            ...entries,
            { binding: 20, resource: boundMask },
            { binding: 21, resource: maskSampler },
          ])
        : null,
      hazeBlur:
        set.hazeBlur && hazeRawView
          ? group("penumbra haze blur", set.hazeBlur, [{ binding: 11, resource: hazeRawView }])
          : null,
    };
    if (!bindGroups.composite && lightingTexture && surfaceTexture) {
      const lit = [
        { binding: 4, resource: lightingTexture.createView() },
        { binding: 8, resource: surfaceTexture.createView() },
      ];
      bindGroups.upsample = group("penumbra upsample", set.upsample, [
        ...shading.filter((e) => e.binding === 0 || e.binding === 5),
        ...lit,
      ]);
      bindGroups.composite = group("penumbra composite", set.composite, [...shading, ...lit]);
    }
    return bindGroups;
  };

  ensureSlabCapacity(1);

  const uploadLights = () => {
    if (!lastLights) return;
    const lights = [...lastLights.lights, ...elements.lights];
    const packed = packLights(
      lights,
      lastLights.pointer,
      lightData,
      shapeData,
      packedViewport,
      elements.sources,
      packBeam,
      packExtras,
    );
    lightData = packed.data;
    shapeData = packed.shapes;
    device.queue.writeBuffer(lightShapesBuffer, 0, shapeData);
    lightCount = packed.count;
    warnDropped(packed.dropped);
    device.queue.writeBuffer(lightsBuffer, 0, lightData);
    hazeWanted = lights.some((l) => (l.haze ?? 0) > 0 && l.type !== "ambient");
    lightsPage = hazeWanted || lights.some((l) => l.type !== "ambient" && l.type !== "directional");
    const dust = beamDust(lights);
    uniformF32[17] = dust.dust;
    uniformF32[18] = dust.time;
    selectFeatures({
      haze: hazeWanted && (auto?.haze ?? true),
      hue: lights.some((l) => l.type !== "ambient" && (!!endOf(l) || saturation(l) > SATURATED)),
      ends: lights.some((l) => endOf(l) || chaseOf(l)),
      // A bar or panel (a shape's first three floats); a spot's cone lives
      // in the rest.
      shaped: packed.shapes.some((v, i) => v !== 0 && i % LIGHT_SHAPE_FLOATS < 3),
      spot: lights.some((l) => l.type === "spot"),
      beam: lights.some((l) => l.type === "beam"),
      sky: lights.some((l) => l.type === "ambient" && (l.gradient ?? 0) > 0),
      glare: lights.some(
        (l) => (l.glare ?? 0) > 0 && l.type !== "ambient" && l.type !== "directional",
      ),
      gobo: lights.some((l) => l.pattern && l.type !== "ambient"),
    });
  };

  return {
    setSlabs(slabs) {
      const grew = !slabBuffer || slabs.length > slabCapacity;
      ensureSlabCapacity(slabs.length);
      scratch = packSlabs(slabs, scratch);
      anyFixed = slabs.some((s) => s.fixed);
      // Element lights: re-packed only when one appears, moves or changes.
      lastSlabs = slabs;
      const lightsChanged = readElements();
      selectFeatures({
        tint: slabs.some(isTintedGlass),
        glass: slabs.some(isGlass),
        matx: slabs.some((s) => EXTENDED_MATERIALS.has(s.material ?? 0)),
        knobs: slabs.some(hasSlabKnobs),
        bloom: slabs.some((s) => BLOOMING.has(s.material ?? 0) || s.knobs?.roughness !== undefined),
        frame: slabs.some(needsFrame),
        mask: slabs.some((x) => x.mask !== undefined),
      });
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
      hasEmitters = slabs.some((s) => s.material === EMISSIVE);
      loadBounce();
      const uploaded = range ? range[1] - range[0] : 0;
      return lightsChanged ? Math.max(uploaded, 1) : uploaded;
    },

    setFade(fade) {
      uniformF32[22] = Math.min(Math.max(fade, 0), 1);
    },

    setNight(night) {
      uniformF32[16] = Math.min(Math.max(night, 0), 1);
      if (night > 0 !== extras.night.wanted) selectFeatures({ night: night > 0 });
    },

    setGrounded(grounded) {
      selectFeatures({ grounded });
    },

    setGloss(gloss) {
      uniformF32[19] = Math.min(Math.max(gloss, 0), 1);
      selectFeatures({ reflect: gloss > 0 });
    },

    setPageColor(rgb) {
      uniformF32.set(rgb, 12);
      uniformF32[15] = shadowFloor(rgb);
    },

    setMask(mask) {
      if (!maskAtlas) {
        maskAtlas = device.createTexture({
          label: "penumbra masks",
          size: [MASK_SLOT_PX * MASK_COLUMNS, MASK_SLOT_PX * MASK_ROWS],
          format: "rgba8unorm",
          mipLevelCount: MASK_MIPS,
          usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT,
        });
        boundMask = maskAtlas.createView();
        bindGroups = null;
      }
      const column = mask.slot % MASK_COLUMNS;
      const row = Math.floor(mask.slot / MASK_COLUMNS);
      mask.levels.forEach((level, mipLevel) => {
        const size = MASK_SLOT_PX >> mipLevel;
        device.queue.copyExternalImageToTexture(
          { source: level },
          { texture: maskAtlas as GPUTexture, mipLevel, origin: [column * size, row * size] },
          [level.width, level.height],
        );
      });
    },

    setLights(lights, pointer) {
      lastLights = { lights, pointer };
      uploadLights();
    },

    async settled() {
      // A finished load may start a compile: wait until nothing is left.
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },

    setQuality(quality) {
      applyQuality(quality);
    },

    setBounce(settings) {
      bounceSettings = settings;
      loadBounce();
    },

    encode(encoder, frame, scrollX, scrollY, view, partial = false) {
      const viewport = {
        width: view?.width ?? frame.width / frame.pxPerCss,
        height: view?.height ?? frame.height / frame.pxPerCss,
      };
      if (
        !packedViewport ||
        packedViewport.width !== viewport.width ||
        packedViewport.height !== viewport.height
      ) {
        packedViewport = viewport;
        if (lastLights?.lights.some(needsViewport)) uploadLights();
      }
      let tilesX = 0;
      let tilesY = 0;
      // A full-screen pass into one or more targets: clear each, then
      // (optionally) one draw, and one over the tiles with edges.
      const fullScreenPass = (
        label: string,
        targets: { view: GPUTextureView; clearValue: GPUColorDict }[],
        draw?: { pipeline: GPURenderPipeline; group: GPUBindGroup; timing: number },
        rows?: readonly [top: number, height: number],
        width = frame.width,
        edges?: { pipeline: GPURenderPipeline; group: GPUBindGroup },
      ) => {
        const rp = encoder.beginRenderPass({
          label,
          colorAttachments: targets.map(({ view, clearValue }) => ({
            view,
            clearValue,
            loadOp: "clear",
            storeOp: "store",
          })),
          ...(draw && timer?.writes(draw.timing)),
        });
        if (draw) {
          if (rows) rp.setScissorRect(0, rows[0], width, rows[1]);
          rp.setPipeline(draw.pipeline);
          rp.setBindGroup(0, draw.group);
          rp.draw(3); // the full-screen triangle
          if (edges) {
            rp.setPipeline(edges.pipeline);
            rp.setBindGroup(0, edges.group);
            rp.draw(24, tilesX * tilesY); // four quads a tile (vs_edges)
          }
        }
        rp.end();
      };

      const canvas = { view: frame.view, clearValue: frame.clearValue };
      // Not compiled yet (the first moments of a page): nothing to draw
      // with. onChange redraws once they are.
      const set = pipelines;
      const box = boxPipeline;
      const bin = binPipeline;
      // With nothing raised there are no shadows, but a lamp still lights
      // the page, haze still shows, and a night is still dark.
      const bare = slabCount === 0 && !lightsPage && !((uniformF32[16] ?? 0) > 0);
      if (!set || !box || !bin || bare || (lightCount === 0 && !bounceActive())) {
        fullScreenPass("penumbra clear", [canvas]); // nothing to light (yet)
        return false;
      }

      // Lighting resolution. At scale 1 the lighting buffer *is* the canvas.
      // (frame.view is only read now that the frame really draws.)
      const [lw, lh] = lightingSize(frame.width, frame.height, scale);
      currentLightingSize = [lw, lh];
      tilesX = Math.ceil(lw / TILE_SIZE);
      tilesY = Math.ceil(lh / TILE_SIZE);
      ensureTileCapacity(tilesX * tilesY);
      const textures = scale < 1 ? ensureLightingTextures(lw, lh) : null;

      uniformF32[0] = scrollX;
      uniformF32[1] = scrollY;
      uniformF32[20] = view?.x ?? scrollX;
      uniformF32[21] = view?.y ?? scrollY;
      uniformF32[2] = frame.pxPerCss * scale; // lighting px per CSS px
      uniformF32[3] = scale;
      uniformF32[24] = frame.width;
      uniformF32[25] = frame.height;
      uniformU32[4] = slabCount;
      uniformU32[5] = tilesX;
      uniformU32[6] = tilesY;
      uniformU32[7] = lightCount;
      // Bounce light: sized for this view now; its pass is recorded after
      // the bin pass (it reads the tile lists) and before shading (which
      // samples its fluence texture).
      const glow = bounceActive() && bounceSettings ? bounce : null;
      // Bounce light is computed over the viewport (its probe grid starts at
      // u.view): the canvas's margins (overlay.ts) sample the grid's edge,
      // and the grid matches the worker's, whose canvas has none.
      glow?.prepare({
        width: viewport.width,
        height: viewport.height,
        lightingScale: scale,
        reach: bounceSettings?.reach ?? 0,
      });
      const fluence = glow?.fluence ?? blankView;
      if (fluence !== boundFluence) {
        boundFluence = fluence;
        bindGroups = null; // the shading groups bind the fluence texture
      }
      // Haze: one texel per HAZE_CELL² CSS px of the viewport.
      let hazeView = blankView;
      if (set.haze) {
        const hw = Math.max(1, Math.ceil(frame.width / frame.pxPerCss / HAZE_CELL));
        const hh = Math.max(1, Math.ceil(frame.height / frame.pxPerCss / HAZE_CELL));
        if (!hazeTexture || hazeTexture.width !== hw || hazeTexture.height !== hh) {
          hazeTexture?.destroy();
          hazeRawTexture?.destroy();
          const texture = (label: string) =>
            device.createTexture({
              label,
              size: [hw, hh],
              format: HAZE_FORMAT,
              usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
            });
          hazeTexture = texture("penumbra haze");
          hazeTextureView = hazeTexture.createView();
          hazeRawTexture = texture("penumbra haze (raw)");
          hazeRawView = hazeRawTexture.createView();
          bindGroups = null; // the blur group binds the raw texture
        }
        hazeView = hazeTextureView ?? blankView;
      }
      if (hazeView !== boundHaze) {
        boundHaze = hazeView;
        bindGroups = null; // the shading groups bind the haze texture
      }
      [uniformF32[8], uniformF32[9]] = glow ? glow.uvScale : [0, 0];
      uniformF32[10] = glow ? BOUNCE_GAIN * (bounceSettings?.strength ?? 0) : 0;
      // queue.writeBuffer is ordered before the submit of this encoder, so
      // every pass sees these values.
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);

      const groups = getBindGroups();
      const cp = encoder.beginComputePass({ label: "penumbra bin", ...timer?.writes(PASS_BIN) });
      // Boxes first: each dispatch sees the storage writes of the one before.
      cp.setPipeline(box);
      cp.setBindGroup(0, groups.boxes);
      // (None: nothing raised, a lamp still lights the page.)
      if (slabCount) cp.dispatchWorkgroups(Math.ceil(slabCount / 64));
      cp.setPipeline(bin);
      cp.setBindGroup(0, groups.bin);
      cp.dispatchWorkgroups(Math.ceil(tilesX / 8), Math.ceil(tilesY / 8)); // 8×8 tiles per group
      cp.end();
      glow?.encode(encoder, groups.shared, timer?.writes(PASS_BOUNCE).timestampWrites);
      if (set.haze && set.hazeBlur && groups.haze && groups.hazeBlur) {
        const none = { r: 0, g: 0, b: 0, a: 0 };
        if (!hazeRawView || !hazeTextureView) throw new Error("haze textures missing");
        fullScreenPass("penumbra haze", [{ view: hazeRawView, clearValue: none }], {
          pipeline: set.haze,
          group: groups.haze,
          timing: PASS_HAZE,
        });
        fullScreenPass("penumbra haze blur", [{ view: hazeTextureView, clearValue: none }], {
          pipeline: set.hazeBlur,
          group: groups.hazeBlur,
          timing: PASS_HAZE_BLUR,
        });
      }

      if (!textures) {
        fullScreenPass("penumbra shade (direct)", [canvas], {
          pipeline: set.direct,
          group: groups.direct,
          timing: PASS_SHADE,
        });
        timer?.resolve(encoder);
        return false;
      }
      // The strip around the viewport, as rows of a target `k` px per CSS px.
      const strip = (k: number, height: number): readonly [number, number] | undefined => {
        if (!partial || !view) return undefined;
        const top = Math.max(Math.floor((view.y - PARTIAL_REACH - scrollY) * k), 0);
        const end = Math.ceil((view.y + view.height + PARTIAL_REACH - scrollY) * k);
        return [top, Math.max(Math.min(end, height) - top, 0)];
      };
      const none = { r: 0, g: 0, b: 0, a: 0 };
      fullScreenPass(
        "penumbra shade (low-res)",
        [
          { view: textures.color.createView(), clearValue: none },
          { view: textures.surface.createView(), clearValue: none },
        ],
        {
          pipeline: set.lowres,
          group: groups.lowres,
          timing: PASS_SHADE,
        },
        strip(frame.pxPerCss * scale, lh),
        lw,
      );
      const composite = groups.composite;
      const upsample = groups.upsample;
      if (!composite || !upsample) throw new Error("composite bind group missing");
      fullScreenPass(
        "penumbra composite",
        [canvas],
        { pipeline: set.upsample, group: upsample, timing: PASS_COMPOSITE },
        strip(frame.pxPerCss, frame.height),
        frame.width,
        { pipeline: set.composite, group: composite },
      );
      timer?.resolve(encoder);
      return partial;
    },

    afterSubmit() {
      timer?.afterSubmit();
      if (!auto) return;
      if (timer) {
        // `latest` is a new array per readback: feed each one once.
        const t = timer.latest;
        if (t && t !== fedTimings) {
          fedTimings = t;
          autoSample(t.reduce<number>((sum, ms) => sum + (ms ?? 0), 0));
        }
      } else if (!waitingForQueue) {
        waitingForQueue = true;
        const start = performance.now();
        device.queue.onSubmittedWorkDone().then(
          () => {
            waitingForQueue = false;
            if (!destroyed) autoSample(performance.now() - start);
          },
          () => {
            waitingForQueue = false;
          },
        );
      }
    },

    get gpuTimings() {
      const t = timer?.latest;
      if (!t) return null;
      const binMs = t[PASS_BIN] ?? 0;
      const shadeMs = t[PASS_SHADE] ?? 0;
      const compositeMs = t[PASS_COMPOSITE] ?? null;
      const bounceMs = t[PASS_BOUNCE] ?? null;
      const hazePass = t[PASS_HAZE] ?? null;
      const hazeMs = hazePass === null ? null : hazePass + (t[PASS_HAZE_BLUR] ?? 0);
      const totalMs = binMs + shadeMs + (compositeMs ?? 0) + (bounceMs ?? 0) + (hazeMs ?? 0);
      return { binMs, bounceMs, hazeMs, shadeMs, compositeMs, totalMs };
    },

    get lightingSize() {
      return currentLightingSize;
    },

    get level() {
      return level;
    },

    get effectsOff() {
      const off: ("bounce" | "haze")[] = [];
      if (auto && !auto.bounce) off.push("bounce");
      if (auto && !auto.haze) off.push("haze");
      return off;
    },

    get drawInterval() {
      return auto?.interval ?? 1;
    },

    get followsView() {
      if (anyFixed || bounceActive()) return true;
      for (let i = 0; i < lightCount; i++) {
        const o = i * LIGHT_FLOATS;
        // Positioned lights (params.x ≈ 1) flag viewport px in geom.w's
        // lowest bit (lightViewport in common.wgsl).
        const positioned = Math.round(lightData[o + 4] ?? 0) === LIGHT_KIND.positioned;
        if (positioned && (lightData[o + 3] ?? 0) % 2 >= 1) return true;
      }
      return false;
    },

    destroy() {
      slabBuffer?.destroy();
      boxBuffer?.destroy();
      tileCountsBuffer?.destroy();
      tileSlabsBuffer?.destroy();
      lightingTexture?.destroy();
      surfaceTexture?.destroy();
      materialsBuffer.destroy();
      timer?.destroy();
      uniformBuffer.destroy();
      lightsBuffer.destroy();
      lightShapesBuffer.destroy();
      blankFluence.destroy();
      hazeTexture?.destroy();
      hazeRawTexture?.destroy();
      blankMask.destroy();
      maskAtlas?.destroy();
      bounce?.destroy();
      destroyed = true;
    },
  };
}
