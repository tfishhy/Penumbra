import type { DayTime } from "./day.ts";
import { embossShadows, keyShadowDirection } from "./emboss.ts";
import { requestDevice } from "./gpu-device.ts";
import {
  aimAtCursor,
  DEFAULT_LIGHT,
  type DirectionalLight,
  followsCursor,
  isAnimated,
  isHung,
  type Light,
  type LightInput,
  resolveLight,
  skyShadow,
} from "./light.ts";
import type { PenumbraLightElement } from "./light-element.ts";
import { clamp01 } from "./material.ts";
import type { OverlayOptions } from "./overlay.ts";
import { type PresetName, presetLights } from "./presets.ts";
import type { Quality } from "./quality.ts";
import type { FrameStats, Renderer, SceneStats } from "./renderer.ts";
import type { Slab } from "./slab.ts";
import {
  adaptLights,
  PLAIN,
  resolveTheme,
  THEME_LIFT,
  THEME_LIGHTS,
  THEME_SHADOW,
  type Theme,
  type ThemeOption,
  watchPreferences,
} from "./theme.ts";

export type { FrameStats, SceneStats } from "./renderer.ts";

/**
 * Which renderer a scene runs on: "starting" until decided (WebGPU device
 * creation is asynchronous), then "webgpu", "css" (the fallback), or
 * "none" (renderer: "webgpu" without WebGPU, or destroyed). A "webgpu"
 * scene whose GPU device is lost turns "css" (or "none" with renderer:
 * "webgpu").
 */
export type SceneMode = "starting" | "webgpu" | "css" | "none";

/** How a change of lights takes effect (Scene.setLights, Scene.setNight). */
export interface TransitionOptions {
  /** Ease from the current setting over this many ms (0: at once). */
  duration?: number;
}

export interface SceneOptions extends OverlayOptions {
  /**
   * The lights: directional, point, cursor, spot, area, tube, beam, overhead,
   * edge and ambient (see light.ts). Missing fields take each type's
   * defaults. At most 8 (MAX_LIGHTS) are drawn, counting data-light and
   * data-backlight elements after these; the rest are dropped with a
   * console warning. Default: the theme's sun and sky light (cast shadows
   * plus contact shadows; see theme.ts).
   */
  lights?: readonly LightInput[];
  /**
   * A tuned lighting rig by name (see presets.ts): "studio", "desk-lamp",
   * "sunset", "neon-night", "overcast", "gallery" or "aurora". Placed for the
   * viewport at creation. Ignored if `lights` is given. A preset may imply
   * a theme (neon-night is dark) unless `theme` is given.
   */
  preset?: PresetName;
  /**
   * Shorthand: override the default sun's fields (merged over the theme's
   * sun; the sky light stays). Ignored if `lights` is given.
   */
  light?: Partial<DirectionalLight>;
  /**
   * Which default light rig to use: "light" (default), "dark", or "auto" to
   * follow the reader's `prefers-color-scheme` (for pages that do too).
   * Has no effect on explicit `lights`.
   */
  theme?: ThemeOption;
  /**
   * Element whose `[data-depth]` descendants are lit and kept in sync.
   * Defaults to `document.body`. Ignored when `slabs` is given.
   */
  root?: Element;
  /** Manual mode: light these slabs instead of syncing from the DOM. */
  slabs?: readonly Slab[];
  /** Lighting resolution preset (see quality.ts). Default "auto". */
  quality?: Quality;
  /**
   * Bounce light: emissive elements (`data-material="emissive"`) tint the
   * surfaces around them in their colour. On by default; `false` turns it
   * off. Its code is loaded only once an emissive element appears.
   */
  bounce?: false | BounceOptions;
  /**
   * How dark the room is away from the lights: 0 (default) is day, where
   * lights cast shadows on a lit page; 1 is night, where lights *add* light
   * to a dark page: positioned lights (point, spot, tube…) as pools that
   * fall off by the inverse-square law, directional lights (moonlight)
   * evenly, and sky (ambient) lights as a fill by their strength. The CSS
   * fallback approximates it with one dark layer and a soft pool cut out
   * around each positioned light.
   */
  night?: number;
  /**
   * The time of day the page's sun is at: hours (17.5) or "17:30", "now" for
   * the visitor's clock, or two of them, ["7:00", "20:00"], for a day that
   * passes as the page is scrolled. `night` is then how dark it gets once the
   * sun is down. The sun is the theme's, or the first directional light.
   */
  time?: DayTime;
  /**
   * Elements as solid blocks standing on the surface below them, rather
   * than plates floating at their height (default false). A block's shadow
   * starts at its base, sharp, and grows softer toward its far end; under a
   * low light this keeps long shadows attached and real. Costs a few more
   * shadow evaluations per pixel while on.
   */
  grounded?: boolean;
  /** The page as a surface: a glossy page reflects what stands on it (see FloorOptions). */
  floor?: FloorOptions;
  /**
   * Which renderer to use: "auto" (default) is WebGPU where available and
   * the CSS fallback elsewhere; "webgpu" never falls back (the scene's mode
   * becomes "none" without WebGPU); "css" always uses the fallback.
   */
  renderer?: "auto" | "webgpu" | "css";
  /**
   * Run the GPU work in a worker (OffscreenCanvas). The main thread keeps
   * only the layout reads. Off by default: see ADR 0007 for the trade-off.
   * Where workers can't use WebGPU, the scene renders on the main thread.
   */
  worker?: boolean;
  /** Called after every rendered frame (benchmarks, debugging overlays). WebGPU only. */
  onFrameStats?: (stats: FrameStats) => void;
  /**
   * Fade the lighting in when it first appears, ms (default 120), or false
   * to show it at once. WebGPU draws its first lit frame a moment after the
   * page (it compiles its shaders first, off the page's thread); fading in
   * makes that read as intended rather than as shadows popping in. Off
   * under prefers-reduced-motion, and on a page that has its shadows from
   * its own stylesheet until then (`penumbra-light/first`). The CSS fallback
   * has no delay and doesn't fade. Once the lighting is shown in full,
   * `<html>` has `data-penumbra-lit`.
   */
  fadeIn?: number | false;
}

/** The page as a surface (SceneOptions.floor). */
export interface FloorOptions {
  /**
   * How glossy the page is, 0 (matte, the default) to 1 (a polished desk or
   * a wet street): raised elements show a faint reflection on the surface
   * below them, in their colour, blurred and fainter the higher they stand.
   * WebGPU only; costs nothing at 0.
   */
  gloss?: number;
  /**
   * The page's own grain, as `data-texture` gives an element one: "linen",
   * "leather", "hammered", "ribbed" or "plaster", with "fine" or "coarse".
   */
  texture?: string;
}

export interface BounceOptions {
  /** How strongly glow tints its surroundings: 0 = not at all, 1 = default. */
  strength?: number;
  /** How far glow reaches, CSS px. Default 512. */
  reach?: number;
}

/** Defaults for `SceneOptions.bounce`. */
export const DEFAULT_BOUNCE: Required<BounceOptions> = { strength: 1, reach: 512 };

export interface Scene {
  /** The renderer in use (see SceneMode). */
  readonly mode: SceneMode;
  /**
   * Resolves with the mode once the renderer is chosen and running, and
   * (WebGPU) its shaders for the lights and options set have compiled.
   */
  readonly ready: Promise<SceneMode>;
  /**
   * Resolves once everything set so far can be drawn: WebGPU compiles its
   * shaders off the page's thread, so a change that turns on a new effect
   * (night, haze, glass…) shows a moment later. For screenshots and tests
   * that sample right after a change. Resolves at once without WebGPU.
   */
  settled(): Promise<void>;
  /** The WebGPU device and canvas, for diagnostics; null in other modes and with `worker`. */
  readonly gpu: { device: GPUDevice; format: GPUTextureFormat; canvas: HTMLCanvasElement } | null;
  /** Manual mode: replace all slabs. (In DOM mode, edit the DOM instead.) WebGPU only. */
  setSlabs(slabs: readonly Slab[]): void;
  /**
   * Replace all lights. With `duration` (ms), ease from the lights shown to
   * the new ones (instantly under reduced motion, and in the CSS fallback).
   */
  setLights(lights: readonly LightInput[], options?: TransitionOptions): void;
  readonly lights: readonly Light[];
  /**
   * Update the first directional light (adding one if there is none);
   * omitted fields keep their current value.
   */
  setLight(light: Partial<DirectionalLight>): void;
  /** The first directional light (or the default, if there is none). */
  readonly light: Readonly<DirectionalLight>;
  /**
   * Switch to a lighting preset (replacing the lights; see
   * SceneOptions.preset); with `duration` (ms), ease there, as setLights does.
   */
  setPreset(preset: PresetName, options?: TransitionOptions): void;
  /** Change the theme (see SceneOptions.theme). */
  setTheme(theme: ThemeOption): void;
  /** The theme in effect ("auto" resolved). */
  readonly theme: Theme;
  /** Change the lighting resolution preset. */
  setQuality(quality: Quality): void;
  /** Change the bounce light (see SceneOptions.bounce). */
  setBounce(bounce: false | BounceOptions): void;
  /**
   * Change how dark the room is away from the lights (see SceneOptions.night);
   * with `duration` (ms), ease there, as setLights does.
   */
  setNight(night: number, options?: TransitionOptions): void;
  /** Change the time of day (see SceneOptions.time); null leaves the sun where it is. */
  setTime(time: DayTime | null): void;
  /** Elements as solid blocks or floating plates (see SceneOptions.grounded). */
  setGrounded(grounded: boolean): void;
  /** Change the page's surface (see SceneOptions.floor). */
  setFloor(floor: FloorOptions): void;
  /** Current numbers: slab count, last frame's CPU cost, GPU pass times. */
  stats(): SceneStats;
  /**
   * DOM mode: re-scan and re-read everything next frame. For layout changes
   * no observer can see (e.g. a hover style that moves a sibling).
   */
  refresh(): void;
  /** Remove the overlay (or the fallback stylesheet) and stop all work. */
  destroy(): void;
}

/** What preload() asked for, for the next scene. */
let early: Promise<GPUDevice | null> | undefined;

/**
 * Ask for the renderer's code and the GPU now, for a scene that is created later (once a
 * framework has mounted, or data has arrived): the browser fetches it
 * meanwhile, and `createScene` finds it there. Loads the WebGPU renderer, or
 * the CSS fallback in a browser without WebGPU. Does nothing on a server.
 * Not for scenes with `renderer: "css"` or `worker`, which use other code.
 */
export function preload(): void {
  if (typeof document === "undefined") return;
  // The GPU too: finding one takes about as long as the code.
  early ??= requestDevice();
  // If it fails, createScene meets the same failure and deals with it.
  const code = navigator.gpu ? import("./webgpu.ts") : import("./css-renderer.ts");
  code.catch(() => {});
}

/**
 * Create a lit scene. Returns at once: the renderer starts asynchronously
 * (WebGPU device creation), and everything set before then is applied when
 * it does. With WebGPU it draws on an overlay canvas, kept in sync with the
 * page's `[data-depth]` elements (or explicit slabs in manual mode); without
 * it, the CSS fallback writes box-shadows (see css-renderer.ts).
 */
/**
 * Animation alone is sent at most this often (roadmap 22.3): 30 fps less a
 * margin for frame-time jitter, so every 2nd frame at 60 Hz, every 4th at 120.
 */
const MOTION_MS = 1000 / 30 - 4;

export function createScene(options: SceneOptions = {}): Scene {
  const root = options.root ?? document.body;
  let renderer: Renderer | null = null;
  let mode: SceneMode = "starting";
  let gpu: Scene["gpu"] = null;
  let destroyed = false;

  // Configuration, owned here and pushed to whichever renderer runs.
  // Lights: either the app's own (`explicit`), or the theme's rig with the
  // app's tweaks to its sun (`sunOverride`). Either way they are adapted to
  // the reader's preferences (reduced motion, contrast) before use.
  let explicit: Light[] | null = options.lights ? options.lights.map(resolveLight) : null;
  let sunOverride: Partial<DirectionalLight> = { ...options.light };
  let themeOption: ThemeOption = options.theme ?? "light";
  // A preset's rig, placed for the current viewport; its theme applies
  // unless the app chose one.
  let themeChosen = options.theme !== undefined;
  // As dark as asked for, and as it is: by day (`time`) it isn't.
  let darkest = options.night ?? 0;
  let dusk = options.time === undefined ? 1 : 0;
  let night = darkest * dusk;
  let grounded = options.grounded ?? false;
  let floor: FloorOptions = options.floor ?? {};
  const loadPreset = (name: PresetName) => {
    const view =
      typeof window === "undefined"
        ? { width: 1280, height: 800 }
        : {
            // What is on screen (see restPoint): on a phone page wider than
            // the screen, innerWidth is the widened layout viewport.
            width: window.visualViewport?.width ?? window.innerWidth,
            height: window.visualViewport?.height ?? window.innerHeight,
          };
    const preset = presetLights(name, view);
    explicit = preset.lights.map(resolveLight);
    if (!themeChosen) themeOption = preset.theme ?? "light";
  };
  if (options.preset && !options.lights) loadPreset(options.preset);
  let quality: Quality = options.quality ?? "auto";
  let slabs = options.slabs;
  const bounceSettings = (b: false | BounceOptions | undefined) =>
    b === false ? null : { ...DEFAULT_BOUNCE, ...b };
  let bounce = bounceSettings(options.bounce);

  const prefs = watchPreferences(() => applyLights());
  // What the page shows (`theme: "page"`, page-theme.ts); the system's until
  // its code is here.
  let page: import("./page-theme.ts").PageTheme | true | undefined;
  const currentTheme = () => {
    if (themeOption === "page" && !page && typeof document !== "undefined") {
      page = true;
      load(import("./page-theme.ts"), (m) => {
        page = m.watchPage(() => themeOption === "page" && applyLights());
        applyLights();
      });
    }
    return themeOption === "page" && page && page !== true
      ? page.current
      : resolveTheme(themeOption, prefs.current);
  };
  // Lights placed in the markup (<penumbra-light>, light-element.ts): read
  // when one says that something about them changed.
  let markup: Light[] = [];
  const readMarkup = () => {
    // (No selector finds those in the shadow roots of components: they are
    // in a list they keep themselves.)
    const inside = (e: Element | undefined): boolean =>
      !!e && (root.contains(e) || inside((e.getRootNode() as Partial<ShadowRoot>).host));
    const all = (globalThis as { penumbraLights?: Set<PenumbraLightElement> }).penumbraLights ?? [];
    markup = [
      ...new Set([
        ...root.querySelectorAll<PenumbraLightElement>("penumbra-light"),
        ...[...all].filter(inside),
      ]),
    ].flatMap((e) => (e.light ? resolveLight(e.light) : []));
  };
  const onMarkup = () => {
    readMarkup();
    applyLights();
  };
  const configuredLights = (): Light[] => {
    const theme = currentTheme();
    const rig = THEME_LIGHTS[theme];
    // The default rig's sun sets with night (roadmap 19.4): at night a
    // directional light is moonlight at its own intensity, so a full-strength
    // default sun left `night` with almost nothing to show (night 0.7 barely
    // dimmed the page). Lights the page gives itself are left as given.
    const defaults = (): Light[] => {
      const set = 1 - clamp01(night);
      const sun = resolveLight({ ...rig.sun, ...sunOverride, type: "directional" });
      return [
        {
          ...sun,
          strength: sun.strength * set,
          intensity: sun.intensity * set,
          sets: true,
        } as Light,
        resolveLight({ ...rig.sky, type: "ambient" }),
      ];
    };
    const lights = [...(explicit ?? defaults()), ...markup];
    // Sky lift and shadow colour follow the theme unless a light sets its
    // own; under a coloured sky, shadows take the sky's colour (skyShadow).
    const shade = skyShadow(lights) ?? THEME_SHADOW[theme];
    return lights.map((l) => ({
      ...l,
      shadowColor: l.shadowColor ?? shade,
      ...(l.type === "ambient" && l.lift === undefined ? { lift: THEME_LIFT[theme] } : {}),
    }));
  };

  // Code that only some pages need loads with the first light that needs
  // it; settled() and `ready` wait for it.
  let loading: Promise<unknown> | undefined;
  const load = <T>(code: Promise<T>, then: (module: T) => void) => {
    loading = Promise.all([
      loading,
      code.then(
        (m) => {
          if (!destroyed) then(m);
        },
        (error: unknown) => console.warn("penumbra: part of the lighting failed to load", error),
      ),
    ]);
  };

  // Lights that follow the pointer (cursor.ts): out until their code is
  // here. It is told of the first move it missed, if there was one.
  let cursor: import("./cursor.ts").Cursor | undefined;
  let cursorLoading = false;
  const isCursor = (l: Light) => l.type === "cursor" || followsCursor(l);
  const loadCursor = () => {
    if (cursorLoading || typeof window === "undefined") return;
    cursorLoading = true;
    let missed: PointerEvent | undefined;
    const onMove = (e: PointerEvent) => {
      missed = e;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    load(import("./cursor.ts"), (m) => {
      window.removeEventListener("pointermove", onMove);
      cursor = m.createCursor({
        night: () => night,
        still: () => prefs.current.reducedMotion || mode === "css",
        changed: () => applyLights(true),
      });
      if (missed) cursor.follow(missed);
      else applyLights(true);
    });
  };
  const send = (lights: Light[]) =>
    renderer?.setLights(
      cursor ? cursor.present(lights) : lights.filter((l) => !isCursor(l)),
      cursor?.at() ?? null,
    );

  // Flickering and pulsing lights: while any is on (and WebGPU draws), a
  // frame loop re-sends them as they are at that moment (animateLight).
  // Nothing runs otherwise. Reduced motion stills them (adaptLights).
  let shown: Light[] = [];
  let animationFrame = 0;
  let stepping: Renderer | null = null; // the renderer running step in its frames
  let motionAt = Number.NEGATIVE_INFINITY; // when animation alone was last sent
  // Easing (setLights/setNight with a duration; ease.ts, loaded on first
  // use): the lights and night actually sent, and the fades under way.
  let sent: Light[] = [];
  let nightSent = night;
  let fade: { from: Light[]; t0: number; ms: number } | null = null;
  let nightFade: { from: number; t0: number; ms: number } | null = null;
  let ease: typeof import("./ease.ts") | undefined;
  // Lights coming on (start-up.ts, loaded with the first that has a
  // `startUp`): whether any still is, and since when they may be seen.
  let starts: import("./start-up.ts").StartUps | undefined;
  let starting = false;
  let seenFrom = 0;
  const easing = () =>
    (fade || nightFade || cursor?.fading || (starting && seenFrom)) && mode !== "css" && !destroyed;
  const share = (f: { t0: number; ms: number }, now: number) =>
    ease ? ease.smooth((now - f.t0) / f.ms) : 0;
  // One step of the frame loop: eases and animated lights as they are at
  // `now`. With WebGPU on the main thread it runs inside the overlay's own
  // frame (Renderer.beforeFrame), so what it changes draws in that frame.
  // Before 22.3 it ran in a requestAnimationFrame of its own: its change
  // asked for a frame, which came one animation frame later, and the next
  // step's request was already taken, so the canvas drew every other frame
  // (measured: 63 frames in 2 s of 125 animation frames), fades included.
  const step = (now: number) => {
    // Animation alone (dust, flicker, pulse, patterns' motion; no fade or
    // glide under way) is sent at most every MOTION_MS: motes and flames
    // read as continuous at 30 fps, and a 120 Hz screen would otherwise
    // draw them 120 times a second. Fades and glides go every frame.
    const changing = !!easing();
    if (!changing && now - motionAt < MOTION_MS && shown.some(isAnimated)) return;
    motionAt = now;
    if (nightFade) {
      const t = share(nightFade, now);
      nightSent = nightFade.from + (night - nightFade.from) * t;
      renderer?.setNight(nightSent);
      if (t >= 1) nightFade = null;
    }
    cursor?.step(now);
    let base = shown;
    if (fade) {
      const t = share(fade, now);
      base = t >= 1 ? shown : (ease?.blendLights(fade.from, shown, t) ?? fade.from);
      if (t >= 1) fade = null;
    }
    sent = base;
    if (starting) {
      // (Out until it is known how they come on.)
      base = starts?.at(base, now, seenFrom) ?? base.filter((l) => !l.startUp);
      starting = starts?.busy ?? true;
    }
    // Animated lights as they are now (animate-light.ts, loaded the
    // first time one is shown; held still for the frame or two before).
    send(motion ? base.map((l) => motion?.animateLight(l, now / 1000) ?? l) : base);
    if (!easing() && !shown.some(isAnimated)) runAnimation(false);
  };
  const animate = (now: number) => {
    animationFrame = requestAnimationFrame(animate);
    step(now);
  };
  const startEase = (ms: number | undefined) => {
    if (!(ms && ms > 0) || prefs.current.reducedMotion || mode === "css") return false;
    if (!ease)
      load(import("./ease.ts"), (m) => {
        ease = m;
      });
    return true;
  };
  // setLights/setPreset with a duration: ease from the lights now shown.
  const fadeFrom = (options: TransitionOptions | undefined) => {
    if (startEase(options?.duration)) {
      fade = { from: sent, t0: performance.now(), ms: options?.duration ?? 0 };
    }
  };
  let motion: typeof import("./animate-light.ts") | undefined;
  const runAnimation = (on: boolean) => {
    if (on && !motion && shown.some(isAnimated))
      load(import("./animate-light.ts"), (m) => {
        motion = m;
      });
    // In the renderer's own frames where it offers them (the main thread's
    // WebGPU), else a frame loop of its own (the worker).
    if (stepping !== renderer) {
      stepping?.beforeFrame?.(null);
      stepping = null;
    }
    if (renderer?.beforeFrame) {
      if (on && !stepping) {
        stepping = renderer;
        renderer.beforeFrame(step);
      } else if (!on && stepping) {
        stepping = null;
        renderer.beforeFrame(null);
      }
      // A loop of its own from before there was a renderer ends here: left
      // running, it redrew the page at every frame for good.
      on = false;
    }
    if (on && !animationFrame && typeof requestAnimationFrame === "function") {
      animationFrame = requestAnimationFrame(animate);
    } else if (!on && animationFrame) {
      cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    }
  };

  // Embossed text (data-depth-text) follows the key light (emboss.ts).
  // Loaded (emboss-dom.ts) the first time the page has some.
  let emboss: ReturnType<typeof import("./emboss-dom.ts").createEmboss> | null = null;
  let embossLoading = false;

  // Lights that belong to elements (hang.ts), loaded with the first one;
  // until then they are out.
  let hangers: import("./hang.ts").Hangers | null = null;
  let hanging = false;
  const hang = (lights: Light[]): Light[] => {
    if (!lights.some(isHung) || typeof document === "undefined") {
      hangers?.destroy();
      hangers = null;
      hanging = false;
      return lights;
    }
    if (!hanging) {
      hanging = true;
      load(import("./hang.ts"), (m) => {
        hangers = m.createHangers((ms) => {
          if (ms) fadeFrom({ duration: ms });
          applyLights(true);
        });
        applyLights(true);
      });
    }
    return hangers ? hangers.place(lights) : lights.filter((l) => !isHung(l));
  };

  // fromPointer: a cursor move, which doesn't re-check the page for
  // embossed text (light, theme and preference changes do).
  function applyLights(fromPointer = false) {
    const adapted = adaptLights(configuredLights(), prefs.current);
    const following = adapted.some(isCursor);
    if (following) loadCursor();
    const lights = aimAtCursor(hang(adapted), cursor?.aim() ?? null);
    if (emboss) {
      if (!fromPointer) emboss.rescan();
      emboss.update(lights, cursor?.pointer ?? null, currentTheme() === "dark");
    } else if (
      !fromPointer &&
      !embossLoading &&
      typeof document !== "undefined" &&
      document.querySelector("[data-depth-text]")
    ) {
      embossLoading = true;
      load(import("./emboss-dom.ts"), (m) => {
        emboss = m.createEmboss({ embossShadows, keyShadowDirection }, document);
        applyLights();
      });
    }
    shown = lights;
    // (Once loaded it also has to know which lights went out.)
    starting = !prefs.current.reducedMotion && (!!starts || lights.some((l) => l.startUp));
    if (starting && !starts)
      load(import("./start-up.ts"), (m) => {
        starts ??= m.createStartUps();
      });
    // Both renderers follow a cursor light (the fallback with box-shadows);
    // only WebGPU animates.
    cursor?.track(following, adapted.some(followsCursor));
    runAnimation(!destroyed && mode !== "css" && (lights.some(isAnimated) || !!easing()));
    if (easing()) return; // the frame loop sends them, eased
    sent = lights;
    send(lights);
  }
  const setSun = (next: Partial<DirectionalLight>) => {
    if (!explicit) {
      sunOverride = { ...sunOverride, ...next };
    } else {
      const i = explicit.findIndex((l) => l.type === "directional");
      const current = explicit[i] ?? DEFAULT_LIGHT;
      const updated = resolveLight({ ...current, ...next, type: "directional" });
      explicit = i >= 0 ? explicit.map((l, j) => (j === i ? updated : l)) : [updated, ...explicit];
    }
    applyLights();
  };
  // The time of day (day.ts): it moves the sun, and says how much of the
  // night has come.
  let time: DayTime | null = null;
  let stopDay: (() => void) | undefined;
  const setTime = (next: DayTime | null) => {
    time = next;
    stopDay?.();
    stopDay = undefined;
    if (next === null) return;
    load(import("./day.ts"), (m) => {
      if (time !== next) return;
      stopDay = m.followDay(next, root, (sun, dark) => {
        dusk = dark;
        if (night !== darkest * dusk) {
          night = nightSent = darkest * dusk;
          nightFade = null;
          renderer?.setNight(night);
        }
        setSun(sun);
      });
    });
  };
  // On paper, and for readers whose system sets the colours (Windows' high
  // contrast), the page is shown without lighting: it would only take
  // contrast away, and a night would print as a dark sheet. (Hidden, not
  // taken out: nothing is measured or drawn again after printing.)
  let plain: HTMLStyleElement | undefined;
  if (typeof document !== "undefined") {
    plain = document.createElement("style");
    plain.textContent = `@media ${PLAIN}{[data-penumbra-overlay-anchor],[data-penumbra-overlay],[data-penumbra-fixed],[data-penumbra-layers]{visibility:hidden!important}}`;
    document.head.append(plain);
    readMarkup();
    document.addEventListener("penumbra-lights", onMarkup);
  }
  if (options.time !== undefined) setTime(options.time);
  applyLights();

  // Start the renderer: WebGPU if wanted and available, else the fallback.
  // What each renderer takes from the scene's options, as they are by now.
  const settings = () => ({ ...options, root, quality });
  const start = async (): Promise<SceneMode> => {
    const want = options.renderer ?? "auto";
    let next: Renderer | null = null;
    let nextMode: SceneMode = "none";
    if (want !== "css" && options.worker) {
      // Loaded only where it's used: pages without `worker` never fetch it.
      const { createWorkerRenderer } = await import("./worker-renderer.ts");
      next = await createWorkerRenderer({
        ...settings(),
        ...(slabs && { slabs }),
      });
      if (next) nextMode = "webgpu"; // gpu stays null: the device is in the worker
    }
    if (
      !next &&
      want !== "css" &&
      !destroyed &&
      typeof navigator !== "undefined" &&
      navigator.gpu
    ) {
      // The renderer's code loads while the browser finds a GPU, so a page
      // with WebGPU waits for the slower of the two, not for both.
      const asked = early ?? requestDevice();
      early = undefined;
      const [device, code] = await Promise.all([
        asked,
        import("./webgpu.ts").catch((error: unknown) => {
          // Offline, or the chunk is missing: as without WebGPU.
          console.warn("penumbra: the WebGPU renderer failed to load", error);
          return null;
        }),
      ]);
      if (device && code && !destroyed) {
        const overlay = code.createOverlay(device, options);
        if (overlay) {
          next = code.createGpuRenderer(overlay, {
            ...settings(),
            ...(slabs && { slabs }),
          });
          nextMode = "webgpu";
          gpu = { device, format: overlay.format, canvas: overlay.canvas };
        }
      } else device?.destroy();
    }
    if (!next && want !== "webgpu" && !destroyed) {
      next = await startCss();
      nextMode = "css";
    }
    // Hidden until its first lit frame, then faded in (fadeIn): the
    // lighting's own strength (a shader uniform) ramps from 0 to 1, so the
    // canvas composites as ever (animating its CSS opacity stalled
    // Chromium's software compositor).
    // `--penumbra-fade` on the page is the default: 0 where the stylesheet has
    // drawn the shadows already (first.ts).
    const fader = next?.setFade;
    const fade =
      !fader || options.fadeIn === false || prefs.current.reducedMotion
        ? 0
        : Math.max(
            options.fadeIn ??
              Number(
                getComputedStyle(document.documentElement).getPropertyValue("--penumbra-fade") ||
                  120,
              ),
            0,
          );
    fader?.(0);
    const adopted = adopt(next, nextMode);
    // Ready means the GPU's pipelines for what was set (adopt applied it
    // all) and for the page's elements have compiled, off the page's thread.
    await loading;
    await renderer?.settled?.();
    seenFrom = performance.now() + fade;
    if (starting) applyLights(true);
    if (next && !destroyed) {
      let t0 = -1;
      // Whether the GPU has finished what was submitted by the last step.
      let caughtUp = true;
      const step = (now: number) => {
        if (destroyed || renderer !== next) return;
        if (t0 < 0) t0 = now; // from the first frame drawn after ready
        // Each step redraws the lighting. Frames keep coming at the screen's
        // rate even when the GPU is behind (its work queues up): if the
        // last step's work isn't done yet (a slow device, software
        // rendering), a fade would be choppy and pile up GPU work, so the
        // lighting is shown in full instead.
        const t = caughtUp && fade ? Math.min((now - t0) / fade, 1) : 1;
        caughtUp = false;
        void next.gpuDone?.().then(() => {
          caughtUp = true;
        });
        fader?.(t * t * (3 - 2 * t)); // smoothstep: eases in and out
        requestAnimationFrame(t < 1 ? step : lit);
      };
      // The frame that shows it in full was asked for before this one, so it
      // has been drawn just now: what the page's own CSS did in the meantime
      // (first.ts) goes in the same frame. Also for a page (or a test) to wait
      // for.
      const lit = () => {
        document.documentElement.dataset.penumbraLit = "";
      };
      requestAnimationFrame(step);
    }
    return adopted;
  };
  // Loaded only where it's used: pages with WebGPU never fetch it.
  const startCss = async () => {
    const { createCssRenderer } = await import("./css-renderer.ts");
    return destroyed ? null : createCssRenderer(settings());
  };
  const adopt = (next: Renderer | null, nextMode: SceneMode): SceneMode => {
    if (destroyed) {
      next?.destroy();
      return "none";
    }
    renderer = next;
    mode = nextMode;
    // The fallback has no frame loop to step a fade begun while it loaded
    // (the pointer already moving, a setNight with a duration): finish it,
    // or the cursor's would never end and its light stay off for good.
    if (mode === "css") {
      cursor?.finish();
      fade = nightFade = null;
    }
    // Everything configured so far (slabs were passed at creation).
    renderer?.setQuality(quality);
    renderer?.setBounce(bounce);
    renderer?.setNight(night);
    renderer?.setGrounded(grounded);
    renderer?.setFloor(floor);
    applyLights();
    // A GPU device lost in use (driver reset, GPU process crash): go on
    // with the CSS fallback, as without WebGPU, keeping every setting
    // ("webgpu" never falls back: the mode becomes "none").
    void next?.lost?.then(async (lost) => {
      if (!lost || renderer !== next) return;
      next.destroy();
      renderer = null;
      gpu = null;
      mode = "starting";
      const css = options.renderer === "webgpu" ? null : await startCss();
      adopt(css, css ? "css" : "none");
    });
    return mode;
  };
  const ready = start();

  return {
    get mode() {
      return mode;
    },
    ready,
    async settled() {
      await ready;
      await loading;
      await renderer?.settled?.();
    },
    get gpu() {
      return gpu;
    },
    get lights() {
      return configuredLights();
    },
    setLights(next, options) {
      fadeFrom(options);
      explicit = next.map(resolveLight);
      applyLights();
    },
    get light() {
      return (
        configuredLights().find((l): l is DirectionalLight => l.type === "directional") ??
        DEFAULT_LIGHT
      );
    },
    setSlabs(next) {
      slabs = next;
      renderer?.setSlabs(next);
    },
    setLight: setSun,
    get theme() {
      return currentTheme();
    },
    setPreset(next, options) {
      fadeFrom(options);
      loadPreset(next);
      applyLights();
    },
    setTheme(next) {
      themeChosen = true;
      themeOption = next;
      applyLights();
    },
    setQuality(next) {
      quality = next;
      renderer?.setQuality(next);
    },
    setBounce(next) {
      bounce = bounceSettings(next);
      renderer?.setBounce(bounce);
    },
    setGrounded(next) {
      grounded = next;
      renderer?.setGrounded(next);
    },
    setFloor(next) {
      floor = next ?? {};
      renderer?.setFloor(floor);
    },
    setNight(next, options) {
      darkest = next;
      night = next * dusk;
      if (startEase(options?.duration)) {
        nightFade = { from: nightSent, t0: performance.now(), ms: options?.duration ?? 0 };
        applyLights();
      } else {
        nightSent = night;
        renderer?.setNight(night);
        applyLights(); // a resting cursor follows night (18.2)
      }
    },
    setTime,
    stats() {
      return (
        renderer?.stats() ?? {
          frames: 0,
          skippedFrames: 0,
          slabs: 0,
          quality,
          level: quality === "auto" ? "medium" : quality,
          lightingSize: [0, 0] as const,
          effectsOff: [],
          drawInterval: 1,
          lastFrame: null,
          gpu: null,
        }
      );
    },
    refresh() {
      renderer?.refresh();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cursor?.track(false, false);
      runAnimation(false);
      emboss?.destroy();
      hangers?.destroy();
      plain?.remove();
      if (typeof document !== "undefined")
        document.removeEventListener("penumbra-lights", onMarkup);
      prefs.stop();
      stopDay?.();
      if (page && page !== true) page.stop();
      renderer?.destroy();
      renderer = null;
      gpu = null;
      mode = "none";
    },
  };
}
