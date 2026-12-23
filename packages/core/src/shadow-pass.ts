import type { AutoQuality, Feed } from "./auto-quality.ts";
import type { Bounce } from "./bounce.ts";
import type { ElementLights } from "./element-light.ts";
import type { GpuTimer } from "./gpu-timer.ts";
import type { Haze } from "./haze-gpu.ts";
import {
  chaseOf,
  endOf,
  isLong,
  LIGHT_FLOATS,
  LIGHT_KIND,
  LIGHT_SHAPE_FLOATS,
  type Light,
  MAX_LIGHTS,
  needsViewport,
  type PackBeam,
  type PackExtras,
  type PackLong,
  packLights,
} from "./light.ts";
import type { MaskImage } from "./mask.ts";
import {
  BLOOM_MIN,
  bloomOf,
  EMISSIVE,
  isExtended,
  MATERIAL_NAMES,
  MATERIALS,
  type Material,
  packMaterials,
  parseColor,
} from "./material.ts";
import type { FrameInfo } from "./overlay.ts";
import type { PickView } from "./pick-lights.ts";
import { lightingScale, lightingSize, type Quality, type QualityLevel } from "./quality.ts";
import type { FloorOptions } from "./scene.ts";
import beamStub from "./shaders/beam-stub.wgsl?raw";
import bevelStub from "./shaders/bevel-stub.wgsl?raw";
import binSource from "./shaders/bin.wgsl?raw";
import bloomStub from "./shaders/bloom-stub.wgsl?raw";
import causticsStub from "./shaders/caustics-stub.wgsl?raw";
import commonSource from "./shaders/common.wgsl?raw";
import endsStub from "./shaders/ends-stub.wgsl?raw";
import glareStub from "./shaders/glare-stub.wgsl?raw";
import goboStub from "./shaders/gobo-stub.wgsl?raw";
import groundedStub from "./shaders/grounded-stub.wgsl?raw";
import hazeStub from "./shaders/haze-stub.wgsl?raw";
import hueStub from "./shaders/hue-stub.wgsl?raw";
import knobsStub from "./shaders/knobs-stub.wgsl?raw";
import maskStub from "./shaders/mask-stub.wgsl?raw";
import matxStub from "./shaders/matx-stub.wgsl?raw";
import nightStub from "./shaders/night-stub.wgsl?raw";
import reflectStub from "./shaders/reflect-stub.wgsl?raw";
import rimStub from "./shaders/rim-stub.wgsl?raw";
import shadowSource from "./shaders/shadows.wgsl?raw";
import spotStub from "./shaders/spot-stub.wgsl?raw";
import textureStub from "./shaders/texture-stub.wgsl?raw";
import tiltStub from "./shaders/tilt-stub.wgsl?raw";
import wellStub from "./shaders/well-stub.wgsl?raw";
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
  /** What there will be (ahead.ts): not drawn, but compiled for from now on. */
  expect(needs: Partial<Features>, emitters: boolean): void;
  /** How dark the room is away from the lights, 0 (day) .. 1 (night). Default 0. */
  setNight(night: number): void;
  /** How much of the lighting is shown, 0..1 (the load fade; 1 otherwise). */
  setFade(fade: number): void;
  /** Elements as solid blocks (attached, contact-hardening shadows) or floating plates. */
  setGrounded(grounded: boolean): void;
  /** The page as a surface: how glossy (see reflected), and its grain (texture.wgsl). */
  setFloor(floor: FloorOptions): void;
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
   *
   * `same`: nothing has changed since the last frame but where the viewport is
   * (for fixed-layer.ts).
   */
  encode(
    encoder: GPUCommandEncoder,
    frame: FrameInfo,
    scrollX: number,
    scrollY: number,
    view?: { x: number; y: number; width: number; height: number },
    partial?: boolean,
    same?: boolean,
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
// Haze's first of two (haze-gpu.ts).
const PASS_HAZE = 4;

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
export interface Features {
  /** Some light has haze: light shafts. */
  haze: boolean;
  /** Some glass is coloured: tinted shadows. */
  tint: boolean;
  /** Some slab is rotated (a CSS transform) or has uneven corners: per-slab frames. */
  frame: boolean;
  /** Something is in a box that clips it. */
  lists: boolean;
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
  rim: boolean;
  tilt: boolean;
  /** Some slab is cut into the page (data-depth below 0): see well.wgsl. */
  well: boolean;
  /** Some slab has a round edge (data-bevel): see bevel.wgsl. */
  bevel: boolean;
  /** Some slab has a grain (data-texture): see texture.wgsl. */
  texture: boolean;
  /** The page is glossy: raised elements are reflected on it (see reflected). */
  reflect: boolean;
}

/**
 * The features that are override constants in the shaders (HAZE, TINT…,
 * their names in capitals), then the ones that aren't: `night`, `reflect`,
 * `mask`, `well`, `bevel`, `texture` and `ends` swap a stub for their code instead.
 */
export const OVERRIDES = [
  "haze",
  "tint",
  "frame",
  "lists",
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
  "tilt",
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

/** Table indices of the materials that `are` something. */
const those = (are: (m: Material) => boolean) =>
  new Set(MATERIAL_NAMES.map((name, i) => (are(MATERIALS[name]) ? i : -1)));
/** Those whose highlights bloom (the BLOOM feature). */
const BLOOMING = those((m) => bloomOf(m) > BLOOM_MIN);
/** The extended ones (the MATX feature). */
const EXTENDED_MATERIALS = those(isExtended);
const saturation = (l: Light) => {
  const c = parseColor(l.color) ?? [1, 1, 1];
  const peak = Math.max(...c);
  return peak > 0 ? 1 - Math.min(...c) / peak : 0;
};

/** Says what didn't load or compile: a page goes on without it. */
const warn = (what: string) => (error: unknown) => console.warn(`penumbra: ${what} failed`, error);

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
  let packLong: PackLong | null = null; // with the first light that has a length
  let longCode = false;
  let packBeam: PackBeam | null = null; // with the beams' shader
  let packExtras: PackExtras | null = null;
  // What some slabs need written over their packed data, with its shader.
  // (One may return the page's own grain, for the uniforms.)
  type Packer = (slabs: readonly Slab[], data: Float32Array, floor?: string) => number | void;
  const packers: Packer[] = [];
  let floorTexture: string | undefined;
  const withSlabs = async (code: Promise<{ default: string; pack: Packer }>) => {
    const m = await code;
    packers.push(m.pack);
    if (!destroyed) pass.setSlabs(lastSlabs);
    return m;
  };
  let haze: Haze | null = null; // with its shader
  const withPack = (code: Promise<{ default: string }>) =>
    Promise.all([code, import("./pack-extras.ts")]).then(([shader, m]) => {
      packExtras = m.packExtras;
      if (!destroyed) uploadLights();
      return shader;
    });
  const extras = {
    gobo: extra(goboStub, () => withPack(import("./shaders/gobo.wgsl?raw"))),
    grounded: extra(groundedStub, () => import("./shaders/grounded.wgsl?raw")),
    hue: extra(hueStub, () => import("./shaders/hue.wgsl?raw")),
    glass: extra(causticsStub, () => import("./shaders/caustics.wgsl?raw")),
    bloom: extra(bloomStub, () => import("./shaders/bloom.wgsl?raw")),
    haze: extra(hazeStub, () =>
      import("./haze-gpu.ts").then((m) => {
        haze ??= m.createHaze(device, PASS_HAZE);
        if (!destroyed) uploadLights(); // its dust
        return m;
      }),
    ),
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
    spot: extra(spotStub, () => import("./shaders/spot.wgsl?raw")),
    tilt: extra(tiltStub, () => withSlabs(import("./tilt-gpu.ts"))),
    bevel: extra(bevelStub, () => withSlabs(import("./bevel-gpu.ts"))),
    texture: extra(textureStub, () => withSlabs(import("./texture-gpu.ts"))),
    well: extra(wellStub, () => withSlabs(import("./well-gpu.ts"))),
    ends: extra(endsStub, () => withPack(import("./shaders/ends.wgsl?raw"))),
    mask: extra(maskStub, () => import("./shaders/mask.wgsl?raw")),
    matx: extra(matxStub, () => import("./shaders/matx.wgsl?raw")),
  };
  // The code of what is on, stubs for the rest: an effect's branches cost a
  // frame a quarter more while it was off, once it had been on (night, by day).
  const shadeCode = (on: Features) =>
    commonSource +
    shadowSource +
    Object.entries(extras)
      .map(([name, x]) => (on[name as keyof typeof extras] && x.code) || x.stub)
      .join("");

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
  // Code that only some pages need. Offline, or with the file missing, the
  // page goes without what it does.
  let loads = 0; // of those, on their way
  const part = <T>(what: string, code: Promise<T>, then: (module: T) => void) => {
    const done =
      <A>(what: (a: A) => void) =>
      (a: A) => {
        loads--;
        if (!destroyed) what(a);
        flush();
      };
    loads++;
    track(code).then(done(then), done(warn(what)));
  };

  // Each slab's influence box, once per frame (bin.wgsl, box_main), then
  // each tile's list from those boxes (bin_main).
  let boxPipeline: GPUComputePipeline | null = null;
  let binPipeline: GPUComputePipeline | null = null;
  const compute = (entryPoint: string) =>
    device.createComputePipelineAsync({
      label: entryPoint,
      layout: "auto",
      compute: { module: binModule, entryPoint },
    });
  track(Promise.all([compute("box_main"), compute("bin_main")])).then(([box, bin]) => {
    boxPipeline = box;
    binPipeline = bin;
    bindGroups = null;
    onChange?.();
  }, warn("binning"));

  // Premultiplied "over": out = src + dst × (1 − srcAlpha). Composites the
  // shadows over whatever the canvas was cleared to (transparent, or the
  // debug tint).
  // (Written in full: Chrome warns of a default left out.)
  const both: GPUBlendComponent = { srcFactor: "one", dstFactor: "one-minus-src-alpha" };
  const over: GPUBlendState = { color: both, alpha: both };
  // The shading pipelines come in variants, one per set of optional
  // features (haze, coloured glass, rotated slabs or uneven corners,
  // coloured lights), each compiled only once a page needs it. The shader's
  // override constants (HAZE, TINT, FRAME, HUE)
  // are fixed per pipeline, so a variant without a feature carries none of
  // its code (see shadows.wgsl).
  const shadingPipelines = async (on: Features) => {
    const constants = Object.fromEntries(OVERRIDES.map((f) => [f.toUpperCase(), +on[f]]));
    const module = device.createShaderModule({ code: shadeCode(on) });
    const pipeline = (entryPoint: string, targets: GPUColorTargetState[], vertex = "vs_main") =>
      device.createRenderPipelineAsync({
        label: entryPoint,
        layout: "auto",
        vertex: { module, entryPoint: vertex },
        fragment: { module, entryPoint, targets, constants },
      });
    // Shaded straight to the canvas ("high"), or small and then enlarged: a
    // page waits for the ones it draws with, not for all four.
    const sharp = scale === 1;
    const [shade, upsample, composite, air] = await Promise.all([
      sharp
        ? pipeline("fs_main", [{ format, blend: over }])
        : // Two render targets, written (not blended): colour, and surface height.
          pipeline("fs_lowres", [{ format: LIGHTING_FORMAT }, { format: SURFACE_FORMAT }]),
      // The composite: every pixel that can be interpolated, then the edges.
      sharp ? null : pipeline("fs_upsample", [{ format, blend: over }]),
      sharp ? null : pipeline("fs_composite", [{ format, blend: over }], "vs_edges"),
      // Only pages with haze compile the haze pass.
      on.haze && haze ? haze.compile(pipeline) : null,
    ]);
    return { shade, upsample, composite, haze: air, lists: on.lists };
  };
  type Pipelines = Awaited<ReturnType<typeof shadingPipelines>>;
  // Compiled variants by feature key.
  const variants = new Map<string, Pipelines>();
  const features = Object.fromEntries(
    [...OVERRIDES, ...Object.keys(extras)].map((f) => [f, false]),
  ) as unknown as Features;
  const featureKey = () => Object.values(features).join() + (scale === 1);
  let pipelines: Pipelines | null = null;
  // One compile at a time, and always of the features wanted *now*: a page
  // turns its features on one by one as it starts (night, haze, a spot…),
  // and compiling each step in turn queued five sets (3.2 s in software)
  // of which only the last was ever drawn. When a compile finishes, the
  // latest features are compiled next if they differ; the steps between
  // are skipped.
  // The first waits for `settled()`, which is asked for once the page is read,
  // and every one for the code of the effects it has: compiled before that, a set with
  // no effects was thrown away and held up the real one for as long again.
  let busy = false;
  let told = false;
  const flush = () => {
    if (busy || destroyed || !told || loads) return;
    const key = featureKey();
    const ready = variants.get(key);
    if (ready) {
      if (ready !== pipelines) {
        pipelines = ready;
        bindGroups = null;
        if (ready.lists) pass.setSlabs(lastSlabs); // (Slab.whole)
        onChange?.();
      }
      return;
    }
    busy = true;
    track(shadingPipelines({ ...features })).then(
      (set) => {
        busy = false;
        if (destroyed) return;
        variants.set(key, set);
        flush();
      },
      (error: unknown) => {
        busy = false;
        warn("shading")(error);
      },
    );
  };
  // Switch pipeline variants when a feature turns on or off. "auto"
  // layouts tie bind groups to their pipeline, so those are rebuilt too.
  let always: Partial<Features> = {}; // for what is still to appear (expect)
  let emitting = false;
  const selectFeatures = (change: Partial<Features>) => {
    change = { ...change, ...always };
    for (const name of Object.keys(extras) as (keyof typeof extras)[]) {
      const extra = extras[name];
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
    part(`${name} shader`, extra.load(), (m) => {
      extra.code = m.default;
      selectFeatures({ [name]: extra.wanted });
      onChange?.();
    });
  };

  const uniformData = new ArrayBuffer(UNIFORM_BYTES);
  const uniformF32 = new Float32Array(uniformData);
  const uniformU32 = new Uint32Array(uniformData);
  uniformF32.set([1, 1, 1], 12); // pageColor: white until the page says otherwise
  uniformF32[22] = 1; // fade: the lighting in full (see setFade)
  const buffer = (size: number, usage: number) => device.createBuffer({ size, usage });
  const uniforms = (size: number) => buffer(size, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
  const uniformBuffer = uniforms(UNIFORM_BYTES);

  const lightsBuffer = uniforms(LIGHTS_BYTES);
  let lightData = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS);
  // Any slab is position: fixed (placed against the viewport).
  let anyFixed = false;
  // Positioned lights' shapes (bars, panels), a separate array: see
  // lightShapes in common.wgsl.
  const lightShapesBuffer = uniforms(SHAPES_FLOATS * 4);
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
        part("element lights", import("./element-light.ts"), (m) => {
          element = m;
          packLong = m.packLong;
          if (readElements()) onChange?.();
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
  const materialsBuffer = uniforms(materialData.byteLength);
  device.queue.writeBuffer(materialsBuffer, 0, materialData);
  let lightCount = 0;
  let slabCount = 0;
  // Some light shows on a page with nothing raised: a lamp's pool, haze, or a pattern.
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
  // Bilinear filtering for the composite's upsample. It clamps (WebGPU's
  // default), so the screen border reads the edge texel instead of wrapping to
  // the opposite side.
  const lightingSampler = device.createSampler({
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear", // the masks have smaller copies
  });
  let bindGroups: {
    shared: GPUBindGroupEntry[];
    boxes: GPUBindGroup;
    bin: GPUBindGroup;
    shade: GPUBindGroup;
    upsample: GPUBindGroup | null;
    composite: GPUBindGroup | null;
    haze: GPUBindGroupEntry[];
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

  // Quality "auto" (roadmap 1.17): each drawn frame's GPU time decides the
  // resolution (auto-quality.ts).
  let auto: AutoQuality | null = null;
  let adapts = false;
  let level: QualityLevel = "medium";
  let scale = 0.5;
  let feed: Feed | null = null; // with it: each frame's GPU time
  // Whether some light asks for haze; auto may still switch it off.
  let hazeWanted = false;
  const applyQuality = (quality: Quality) => {
    if (hazeWanted) selectFeatures({ haze: true });
    auto = feed = null;
    level = quality === "auto" ? "medium" : quality;
    adapts = quality === "auto";
    if (adapts)
      import("./auto-quality.ts").then(
        (m) => {
          if (!adapts || auto || destroyed) return;
          const mine = m.createAutoQuality();
          auto = mine;
          feed = m.createFeed(device.queue, mine, () => {
            if (auto !== mine || destroyed) return;
            level = mine.level;
            scale = lightingScale(level);
            // Below "low", auto turns bounce and then haze off (roadmap 6.3).
            // (And compiles for the new resolution, if that needs others.)
            selectFeatures({ haze: hazeWanted && mine.haze });
            onChange?.(); // redraw at the new resolution
          });
        },
        () => {}, // it stays at medium
      );
    scale = lightingScale(level);
    flush();
  };
  applyQuality(initialQuality);
  // Bounce light. The code is a separate chunk, loaded the first time an
  // emitter appears. Until then (and with bounce off, or no emitter on the
  // page) shading samples a 1×1 black texture with gain 0.
  let bounceSettings: BounceSettings | null = null;
  let hasEmitters = false;
  let bounce: Bounce | null = null;
  let bounceLoading = false;
  const blankFluence = device.createTexture({
    size: [1, 1],
    format: "rgba16float",
    usage: GPUTextureUsage.TEXTURE_BINDING,
  });
  const blankView = blankFluence.createView();
  let boundFluence = blankView;
  // The haze texture (haze-gpu.ts), or the blank one while no light has haze.
  let boundHaze = blankView;

  // Alpha masks (data-depth-shape="alpha"): a 1×1 stand-in until the first
  // arrives (the shaders always declare the binding), then mask-atlas.ts's.
  let maskAtlas = blankFluence;
  const loadBounce = () => {
    if (bounce || bounceLoading || !bounceSettings || !(hasEmitters || emitting)) return;
    bounceLoading = true;
    part(
      "bounce light",
      import("./bounce.ts").then((m) => m.createBounce(device)),
      (created) => {
        bounce = created;
        selectFeatures({ rim: true }); // edges catching the glow
        onChange?.();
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
    slabBuffer = buffer(
      slabCapacity * SLAB_BYTES,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    );
    boxBuffer?.destroy();
    boxBuffer = buffer(slabCapacity * 16, GPUBufferUsage.STORAGE);
    bindGroups = null;
  };

  const ensureTileCapacity = (tiles: number) => {
    if (tileCountsBuffer && tiles <= tileCapacity) return;
    tileCapacity = 2 ** Math.ceil(Math.log2(Math.max(tiles, 1)));
    tileCountsBuffer?.destroy();
    tileSlabsBuffer?.destroy();
    tileCountsBuffer = buffer(tileCapacity * 4, GPUBufferUsage.STORAGE);
    tileSlabsBuffer = buffer(tileCapacity * MAX_PER_TILE * 4, GPUBufferUsage.STORAGE);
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
      const texture = (format: GPUTextureFormat) =>
        device.createTexture({
          size: [width, height],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
      lightingTexture = texture(LIGHTING_FORMAT);
      surfaceTexture = texture(SURFACE_FORMAT);
      if (bindGroups) bindGroups.composite = null;
    }
    return { color: lightingTexture, surface: surfaceTexture };
  };

  // (Asked for once the pipelines are there and every buffer is large enough:
  // encode.)
  const getBindGroups = (set: Pipelines, box: GPUComputePipeline, bin: GPUComputePipeline) => {
    const whole = (buffer: GPUBuffer | null) => ({ buffer: buffer as GPUBuffer });
    // "auto" layouts contain exactly the bindings each pipeline's shaders
    // use, and a bind group must match its layout: the bin pass doesn't
    // read materials, and only the composite reads the lighting textures.
    const entries: GPUBindGroupEntry[] = [
      { binding: 0, resource: whole(uniformBuffer) },
      { binding: 1, resource: whole(slabBuffer) },
      { binding: 2, resource: whole(tileCountsBuffer) },
      { binding: 3, resource: whole(tileSlabsBuffer) },
      { binding: 6, resource: whole(lightsBuffer) },
      { binding: 12, resource: whole(lightShapesBuffer) },
    ];
    const shared = [...entries, { binding: 7, resource: whole(materialsBuffer) }];
    const shading = [
      ...shared,
      { binding: 5, resource: lightingSampler },
      { binding: 9, resource: boundFluence },
      { binding: 10, resource: boundHaze },
      { binding: 20, resource: maskAtlas.createView() },
      { binding: 21, resource: lightingSampler },
    ];
    const group = (pipeline: GPUPipelineBase, list: GPUBindGroupEntry[]) =>
      device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: list });
    bindGroups ??= {
      shared: shading, // the bounce pass picks from it
      // "auto" layouts: the box pass reads the slabs and lights, the bin
      // pass the boxes, the tile lists and the lights (which ones each
      // tile needs, roadmap 17.4).
      boxes: group(box, [
        ...entries.filter((e) => e.binding !== 2 && e.binding !== 3),
        { binding: 4, resource: whole(boxBuffer) },
      ]),
      bin: group(bin, [...shared, { binding: 4, resource: whole(boxBuffer) }]),
      shade: group(set.shade, shading),
      upsample: null,
      composite: null,
      // fs_haze reads the slabs, tiles, lights, materials (how much light
      // glass lets by) and masks.
      haze: [
        ...shared,
        { binding: 20, resource: maskAtlas.createView() },
        { binding: 21, resource: lightingSampler },
      ],
    };
    if (
      set.upsample &&
      set.composite &&
      !bindGroups.composite &&
      lightingTexture &&
      surfaceTexture
    ) {
      const lit = [
        { binding: 4, resource: lightingTexture.createView() },
        { binding: 8, resource: surfaceTexture.createView() },
      ];
      bindGroups.upsample = group(set.upsample, [
        ...shading.filter((e) => e.binding === 0 || e.binding === 5),
        ...lit,
      ]);
      bindGroups.composite = group(set.composite, [...shading, ...lit]);
    }
    return bindGroups;
  };

  ensureSlabCapacity(1);

  // More lights than fit: those near the screen are drawn (pick-lights.ts),
  // chosen again as it moves.
  let crowded = false;
  let pick: ReturnType<typeof import("./pick-lights.ts").createPicker> | null = null;
  let picking = false;
  let seenView: PickView | null = null;
  let drawn: readonly Light[] = [];
  // `scrolled`: nothing has changed but the view.
  const uploadLights = (scrolled = false) => {
    if (!lastLights) return;
    const all = [...lastLights.lights, ...elements.lights];
    crowded = all.length > MAX_LIGHTS;
    let lights = all;
    if (crowded && pick && seenView) {
      const isFixed = (l: Light) => !!elements.sources.get(l)?.fixed;
      lights = pick(all, seenView, isFixed);
      if (scrolled && lights.every((l, i) => l === drawn[i])) return;
      drawn = lights;
    } else if (crowded && !picking) {
      picking = true;
      part("more lights", import("./pick-lights.ts"), (m) => {
        pick = m.createPicker();
        onChange?.();
      });
    }
    if (!packLong && !longCode && all.some(isLong)) {
      longCode = true;
      part("long lights", import("./long-lights.ts"), (m) => {
        packLong = m.packLong;
        uploadLights();
        onChange?.();
      });
    }
    const packed = packLights(
      lights,
      lastLights.pointer,
      lightData,
      shapeData,
      packedViewport,
      elements.sources,
      packBeam,
      packExtras,
      packLong,
    );
    lightData = packed.data;
    shapeData = packed.shapes;
    device.queue.writeBuffer(lightShapesBuffer, 0, shapeData);
    lightCount = packed.count;
    device.queue.writeBuffer(lightsBuffer, 0, lightData);
    // (What any of them needs, so that a scroll compiles nothing.)
    hazeWanted = all.some((l) => (l.haze ?? 0) > 0 && l.type !== "ambient");
    lightsPage =
      hazeWanted ||
      all.some((l) => l.type !== "ambient" && (l.type !== "directional" || l.pattern));
    [uniformF32[17], uniformF32[18]] = haze?.dust(all) ?? [0, 0];
    selectFeatures({
      haze: hazeWanted && (auto?.haze ?? true),
      hue: all.some((l) => l.type !== "ambient" && (!!endOf(l) || saturation(l) > SATURATED)),
      ends: all.some((l) => endOf(l) || chaseOf(l)),
      // A bar or panel (a shape's first three floats); a spot's cone lives
      // in the rest.
      // (An element's too. All of them count, not only the ones picked: a
      // scroll that brought the first compiled for it.)
      shaped:
        elements.lights.length > 0 ||
        all.some(isLong) ||
        packed.shapes.some((v, i) => v !== 0 && i % LIGHT_SHAPE_FLOATS < 3),
      spot: all.some((l) => l.type === "spot"),
      beam: all.some((l) => l.type === "beam"),
      sky: all.some((l) => l.type === "ambient" && (l.gradient ?? 0) > 0),
      glare: all.some(
        (l) => (l.glare ?? 0) > 0 && l.type !== "ambient" && l.type !== "directional",
      ),
      gobo: all.some((l) => l.pattern && l.type !== "ambient"),
    });
  };

  const pass: ShadowPass = {
    setSlabs(slabs) {
      lastSlabs = slabs;
      // One time over them for all: a change to one element comes here with
      // every other.
      const needs = {
        tint: false,
        glass: false,
        matx: false,
        knobs: false,
        bloom: false,
        frame: false,
        lists: false,
        mask: false,
        tilt: false,
        well: false,
        bevel: false,
        texture: !!floorTexture,
      };
      hasEmitters = anyFixed = false;
      for (const s of slabs) {
        const material = s.material ?? 0;
        needs.glass ||= isGlass(s);
        needs.tint ||= isTintedGlass(s);
        needs.matx ||= EXTENDED_MATERIALS.has(material);
        needs.knobs ||= hasSlabKnobs(s);
        needs.bloom ||= BLOOMING.has(material) || s.knobs?.roughness !== undefined;
        needs.frame ||= needsFrame(s);
        needs.lists ||= !!s.within;
        needs.mask ||= s.mask !== undefined;
        needs.tilt ||= !!s.lean;
        needs.bevel ||= !!s.bevel;
        needs.texture ||= !!s.texture;
        needs.well ||= !!s.sunk;
        anyFixed ||= !!s.fixed;
        hasEmitters ||= material === EMISSIVE;
      }
      selectFeatures(needs);
      // (After that: it may have come to shaders that know of lists.)
      const grew = !slabBuffer || slabs.length > slabCapacity;
      ensureSlabCapacity(slabs.length);
      // Element lights: re-packed only when one appears, moves or changes.
      if (pipelines?.lists) slabs = slabs.map((s) => ({ ...s, ...s.whole }));
      scratch = packSlabs(slabs, scratch);
      for (const pack of packers)
        uniformF32[11] = pack(slabs, scratch, floorTexture) ?? uniformF32[11] ?? 0;
      const lightsChanged = readElements();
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

    setFloor({ gloss = 0, texture }) {
      uniformF32[19] = Math.min(Math.max(gloss, 0), 1);
      if (texture !== floorTexture) {
        floorTexture = texture;
        pass.setSlabs(lastSlabs);
      }
      selectFeatures({ reflect: gloss > 0 });
    },

    expect(needs, emitters) {
      always = needs;
      emitting = emitters;
      selectFeatures({});
      loadBounce();
    },

    setPageColor(rgb) {
      uniformF32.set(rgb, 12);
      uniformF32[15] = shadowFloor(rgb);
    },

    setMask(mask) {
      part("masks", import("./mask-atlas.ts"), (m) => {
        if (maskAtlas === blankFluence) {
          maskAtlas = m.createMaskAtlas(device);
          bindGroups = null;
        }
        m.putMask(device, maskAtlas, mask);
        onChange?.();
      });
    },

    setLights(lights, pointer) {
      lastLights = { lights, pointer };
      uploadLights();
    },

    async settled() {
      told = true;
      flush();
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
      if (crowded && pick) {
        seenView = { x: view?.x ?? scrollX, y: view?.y ?? scrollY, ...viewport };
        uploadLights(true);
      }
      let tilesX = 0;
      let tilesY = 0;
      // A full-screen pass into one or more targets: clear each, then
      // (optionally) one draw, and one over the tiles with edges.
      const fullScreenPass = (
        targets: { view: GPUTextureView; clearValue: GPUColorDict }[],
        draw?: { pipeline: GPURenderPipeline; group: GPUBindGroup; timing: number },
        rows?: readonly [top: number, height: number],
        width = frame.width,
        edges?: { pipeline: GPURenderPipeline; group: GPUBindGroup },
      ) => {
        const rp = encoder.beginRenderPass({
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
      const bare =
        slabCount === 0 && !lightsPage && !floorTexture && !((uniformF32[16] as number) > 0);
      if (!set || !box || !bin || bare || (lightCount === 0 && !bounceActive())) {
        fullScreenPass([canvas]); // nothing to light (yet)
        return false;
      }

      // Lighting resolution. At scale 1 the lighting buffer *is* the canvas.
      // (frame.view is only read now that the frame really draws.)
      // Until the pipelines for a new resolution are there, at the one before.
      const size = set.composite ? scale : 1;
      const [lw, lh] = lightingSize(frame.width, frame.height, size);
      currentLightingSize = [lw, lh];
      tilesX = Math.ceil(lw / TILE_SIZE);
      tilesY = Math.ceil(lh / TILE_SIZE);
      ensureTileCapacity(tilesX * tilesY);
      const textures = set.composite ? ensureLightingTextures(lw, lh) : null;

      uniformF32[0] = scrollX;
      uniformF32[1] = scrollY;
      uniformF32[20] = view?.x ?? scrollX;
      uniformF32[21] = view?.y ?? scrollY;
      uniformF32[2] = frame.pxPerCss * size; // lighting px per CSS px
      uniformF32[3] = size;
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
        lightingScale: size,
        reach: bounceSettings?.reach ?? 0,
      });
      const fluence = glow?.fluence ?? blankView;
      if (fluence !== boundFluence) {
        boundFluence = fluence;
        bindGroups = null; // the shading groups bind the fluence texture
      }
      const hazeView =
        (set.haze && haze?.view(frame.width / frame.pxPerCss, frame.height / frame.pxPerCss)) ||
        blankView;
      if (hazeView !== boundHaze) {
        boundHaze = hazeView;
        bindGroups = null; // the shading groups bind the haze texture
      }
      [uniformF32[8], uniformF32[9]] = glow ? glow.uvScale : [0, 0];
      uniformF32[10] = glow ? BOUNCE_GAIN * (bounceSettings?.strength ?? 0) : 0;
      // queue.writeBuffer is ordered before the submit of this encoder, so
      // every pass sees these values.
      device.queue.writeBuffer(uniformBuffer, 0, uniformData);

      const groups = getBindGroups(set, box, bin);
      const cp = encoder.beginComputePass({ ...timer?.writes(PASS_BIN) });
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
      if (set.haze) haze?.encode(set.haze, groups.haze, fullScreenPass);

      if (!textures) {
        fullScreenPass([canvas], {
          pipeline: set.shade,
          group: groups.shade,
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
        [
          { view: textures.color.createView(), clearValue: none },
          { view: textures.surface.createView(), clearValue: none },
        ],
        {
          pipeline: set.shade,
          group: groups.shade,
          timing: PASS_SHADE,
        },
        strip(frame.pxPerCss * size, lh),
        lw,
      );
      // (There with the lighting textures.)
      const composite = groups.composite as GPUBindGroup;
      const upsample = groups.upsample as GPUBindGroup;
      fullScreenPass(
        [canvas],
        { pipeline: set.upsample as GPURenderPipeline, group: upsample, timing: PASS_COMPOSITE },
        strip(frame.pxPerCss, frame.height),
        frame.width,
        { pipeline: set.composite as GPURenderPipeline, group: composite },
      );
      timer?.resolve(encoder);
      return partial;
    },

    afterSubmit() {
      timer?.afterSubmit();
      feed?.(timer?.latest);
    },

    get gpuTimings() {
      return timer?.timings ?? null;
    },

    get lightingSize() {
      return currentLightingSize;
    },

    get level() {
      return level;
    },

    get effectsOff() {
      return (["bounce", "haze"] as const).filter((effect) => auto && !auto[effect]);
    },

    get drawInterval() {
      return auto?.interval ?? 1;
    },

    get followsView() {
      if (anyFixed || crowded || bounceActive()) return true;
      for (let i = 0; i < lightCount; i++) {
        const o = i * LIGHT_FLOATS;
        // Positioned lights (params.x ≈ 1) flag viewport px in geom.w's
        // lowest bit (lightViewport in common.wgsl).
        const positioned = Math.round(lightData[o + 4] as number) === LIGHT_KIND.positioned;
        if (positioned && (lightData[o + 3] as number) % 2 >= 1) return true;
      }
      return false;
    },

    destroy() {
      // Its buffers and textures go with the device, which whoever made the
      // pass destroys next.
      destroyed = true;
    },
  };
  return pass;
}
