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
import type { OverlayOptions } from "./overlay.ts";
import { type PresetName, presetLights } from "./presets.ts";
import type { Quality } from "./quality.ts";
import type { FrameStats, Renderer, SceneStats } from "./renderer.ts";
import type { Slab } from "./slab.ts";
import {
  adaptLights,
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
   * "sunset", "neon-night", "overcast" or "gallery". Placed for the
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
   * Fade the lighting in when it first appears, ms (default 400), or false
   * to show it at once. WebGPU draws its first lit frame a moment after the
   * page (it compiles its shaders first, off the page's thread); fading in
   * makes that read as intended rather than as shadows popping in. Off
   * under prefers-reduced-motion. The CSS fallback has no delay and
   * doesn't fade.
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

/**
 * Ask for the renderer's code now, for a scene that is created later (once a
 * framework has mounted, or data has arrived): the browser fetches it
 * meanwhile, and `createScene` finds it there. Loads the WebGPU renderer, or
 * the CSS fallback in a browser without WebGPU. Does nothing on a server.
 * Not for scenes with `renderer: "css"` or `worker`, which use other code.
 */
export function preload(): void {
  if (typeof document === "undefined") return;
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
/** How long the cursor light takes to fade in or out (ms). */
const CURSOR_FADE_MS = 300;
/**
 * Animation alone is sent at most this often (roadmap 22.3): 30 fps less a
 * margin for frame-time jitter, so every 2nd frame at 60 Hz, every 4th at 120.
 */
const MOTION_MS = 1000 / 30 - 4;
const TOUCH_EVENTS = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;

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
  let night = options.night ?? 0;
  let grounded = options.grounded ?? false;
  const glossOf = (floor: FloorOptions | undefined) =>
    Math.min(Math.max(floor?.gloss ?? 0, 0), 1) || 0;
  let gloss = glossOf(options.floor);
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
  const currentTheme = () => resolveTheme(themeOption, prefs.current);
  // Lights placed in the markup (<penumbra-light>, light-element.ts): read
  // when one says that something about them changed.
  let markup: Light[] = [];
  const readMarkup = () => {
    markup = [...root.querySelectorAll<PenumbraLightElement>("penumbra-light")].flatMap((e) =>
      e.light ? resolveLight(e.light) : [],
    );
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
      const set = 1 - Math.min(Math.max(night, 0), 1);
      const sun = resolveLight({ ...rig.sun, ...sunOverride, type: "directional" });
      return [
        { ...sun, strength: sun.strength * set, intensity: sun.intensity * set },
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

  // Cursor lights follow the pointer, in viewport px. Until the pointer has
  // moved over the page (or after it leaves), they're switched off.
  let pointer: { x: number; y: number } | null = null;
  // Follow-spots (a spotlight whose target is "cursor") aim at the pointer
  // in document px, so they keep their aim when the pointer leaves, and
  // re-aim on scroll (the point under a still pointer moves).
  let aim: { x: number; y: number } | null = null;
  // The cursor fades in when the pointer arrives and out when it leaves
  // (CURSOR_FADE_MS): by day it dims the page outside its pool (16.1-16.2),
  // and the whole page shouldn't jump each time the pointer crosses its
  // edge. `presence` scales the cursor's strength and intensity; after a
  // fade out the pointer is dropped and the cursor is off, as before.
  let presence = 0;
  let presenceFade: { from: number; to: number; t0: number } | null = null;
  const fadeCursor = (to: number) => {
    if (presenceFade?.to === to || (!presenceFade && presence === to)) return;
    if (prefs.current.reducedMotion || mode === "css" || typeof performance === "undefined") {
      presence = to;
      presenceFade = null;
      if (to === 0) pointer = null;
      return;
    }
    presenceFade = { from: presence, to, t0: performance.now() };
  };
  // At night a page lit only by the pointer would stay black until the
  // pointer arrives, and on a touch screen it never hovers. So until it
  // does, the cursor rests at the viewport's centre, as strong as the night
  // is dark (by day, nothing: 16.2's behaviour), and a follow-spot aims
  // there (roadmap 18.2).
  const resting = () => pointer === null && night > 0 && typeof window !== "undefined";
  // The centre of what is on screen: the visual viewport, in the layout
  // viewport's px (where pointer events and lights live). On a phone page
  // wider than the screen, mobile browsers widen the layout viewport
  // (innerWidth 760 on a 390 px screen), so its centre is off screen
  // (roadmap 20.1); the visual viewport also follows a pinch-zoom.
  const restPoint = () => {
    const v = window.visualViewport;
    return v
      ? { x: v.offsetLeft + v.width / 2, y: v.offsetTop + v.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  };
  const sentPointer = () => pointer ?? (resting() ? restPoint() : null);
  const withPresence = (lights: Light[]) => {
    const p = resting() ? Math.min(night, 1) : presence;
    return p >= 1
      ? lights
      : lights.map((l) =>
          l.type === "cursor" ? { ...l, strength: l.strength * p, intensity: l.intensity * p } : l,
        );
  };
  const reAim = () => {
    if (pointer) aim = { x: pointer.x + window.scrollX, y: pointer.y + window.scrollY };
  };
  // The pointer (or a finger, below) is at (x, y): the cursor follows it.
  const follow = ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
    glide = null;
    pointer = { x, y };
    fadeCursor(1);
    reAim();
    applyLights(true);
  };
  const onScroll = () => {
    reAim();
    applyLights(true);
  };
  // When the pointer leaves or a finger lifts: by day the cursor fades out
  // where it was; at night it glides back to the resting point over
  // CURSOR_FADE_MS, easing to the resting strength, so the light doesn't go
  // out under the finger and pop back on in the middle (roadmap 21.1). A
  // follow-spot keeps its aim either way.
  let glide: { from: { x: number; y: number }; t0: number } | null = null;
  const lift = () => {
    if (pointer && night > 0 && !prefs.current.reducedMotion && mode !== "css") {
      glide = { from: pointer, t0: performance.now() };
      fadeCursor(Math.min(night, 1));
    } else fadeCursor(0);
    applyLights(true);
  };
  const onPointerLeave = (e: PointerEvent) => {
    // A finger's pointer leaves on every lift, and the browser cancels it
    // when a drag becomes a scroll: touch events below follow the finger.
    if (e.pointerType !== "touch") lift();
  };
  // A finger: touch events keep coming while the page scrolls under it
  // (pointer events stop at the first pan), so the light stays under it.
  const onTouch = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t) follow(t);
    else lift();
  };
  // A pan or pinch moves what is on screen, and the resting cursor with it.
  const onViewport = () => {
    if (resting()) applyLights(true);
  };
  let tracking = false;
  const trackPointer = (on: boolean) => {
    if (on === tracking) return;
    tracking = on;
    const html = document.documentElement;
    if (on) {
      window.addEventListener("pointermove", follow, { passive: true });
      html.addEventListener("pointerleave", onPointerLeave);
      for (const t of TOUCH_EVENTS) window.addEventListener(t, onTouch, { passive: true });
      window.visualViewport?.addEventListener("scroll", onViewport, { passive: true });
      window.visualViewport?.addEventListener("resize", onViewport, { passive: true });
    } else {
      window.removeEventListener("pointermove", follow);
      html.removeEventListener("pointerleave", onPointerLeave);
      for (const t of TOUCH_EVENTS) window.removeEventListener(t, onTouch);
      window.visualViewport?.removeEventListener("scroll", onViewport);
      window.visualViewport?.removeEventListener("resize", onViewport);
    }
  };
  let following = false;
  const trackScroll = (on: boolean) => {
    if (on === following) return;
    following = on;
    if (on) window.addEventListener("scroll", onScroll, { passive: true });
    else window.removeEventListener("scroll", onScroll);
  };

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
  const easing = () => (fade || nightFade || presenceFade || glide) && mode !== "css" && !destroyed;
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
    const changing = !!(nightFade || presenceFade || glide || fade);
    if (!changing && now - motionAt < MOTION_MS && shown.some(isAnimated)) return;
    motionAt = now;
    if (nightFade) {
      const t = share(nightFade, now);
      nightSent = nightFade.from + (night - nightFade.from) * t;
      renderer?.setNight(nightSent);
      if (t >= 1) nightFade = null;
    }
    if (presenceFade) {
      const f = presenceFade;
      const t = Math.min((now - f.t0) / CURSOR_FADE_MS, 1);
      presence = f.from + (f.to - f.from) * t * t * (3 - 2 * t);
      if (t >= 1) {
        presenceFade = null;
        if (f.to === 0) pointer = null;
      }
    }
    if (glide) {
      const t = Math.min((now - glide.t0) / CURSOR_FADE_MS, 1);
      const k = t * t * (3 - 2 * t);
      const to = restPoint();
      const { from } = glide;
      pointer = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
      // A follow-spot isn't re-aimed: it keeps its aim where the pointer
      // left, as an operator holds the spot where the performer exited
      // (roadmap 10.2). Only the cursor light goes back to rest.
      if (t >= 1) {
        glide = null;
        pointer = null; // resting from here, at the same point and strength
      }
    }
    let base = shown;
    if (fade) {
      const t = share(fade, now);
      base = t >= 1 ? shown : (ease?.blendLights(fade.from, shown, t) ?? fade.from);
      if (t >= 1) fade = null;
    }
    sent = base;
    renderer?.setLights(
      // Animated lights as they are now (animate-light.ts, loaded the
      // first time one is shown; held still for the frame or two before).
      withPresence(base).map((l) => (motion ? motion.animateLight(l, now / 1000) : l)),
      sentPointer(),
    );
    if (!easing() && !shown.some(isAnimated)) runAnimation(false);
  };
  const animate = (now: number) => {
    animationFrame = requestAnimationFrame(animate);
    step(now);
  };
  const startEase = (ms: number | undefined) => {
    if (!(ms && ms > 0) || prefs.current.reducedMotion || mode === "css") return false;
    if (!ease) void import("./ease.ts").then((m) => (ease = m));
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
      void import("./animate-light.ts").then((m) => (motion = m));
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
      return;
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

  // fromPointer: a cursor move, which doesn't re-check the page for
  // embossed text (light, theme and preference changes do).
  // Lights that belong to elements (hang.ts), loaded with the first one;
  // until then they are out.
  let hangers: import("./hang.ts").Hangers | null = null;
  let hanging = false;
  let loading: Promise<void> | undefined;
  const hang = (lights: Light[]): Light[] => {
    if (!lights.some(isHung) || typeof document === "undefined") {
      hangers?.destroy();
      hangers = null;
      hanging = false;
      return lights;
    }
    if (!hanging) {
      hanging = true;
      loading = import("./hang.ts").then((m) => {
        if (destroyed) return;
        hangers = m.createHangers((ms) => {
          if (ms) fadeFrom({ duration: ms });
          applyLights(true);
        });
        applyLights(true);
      });
    }
    return hangers ? hangers.place(lights) : lights.filter((l) => !isHung(l));
  };

  function applyLights(fromPointer = false) {
    const adapted = adaptLights(configuredLights(), prefs.current);
    const spots = adapted.some(followsCursor);
    const rest = resting() ? restPoint() : null;
    const lights = aimAtCursor(
      hang(adapted),
      aim ?? (rest && { x: rest.x + window.scrollX, y: rest.y + window.scrollY }),
    );
    if (emboss) {
      if (!fromPointer) emboss.rescan();
      emboss.update(lights, pointer, currentTheme() === "dark");
    } else if (
      !fromPointer &&
      !embossLoading &&
      typeof document !== "undefined" &&
      document.querySelector("[data-depth-text]")
    ) {
      embossLoading = true;
      void import("./emboss-dom.ts").then((m) => {
        if (destroyed) return;
        emboss = m.createEmboss({ embossShadows, keyShadowDirection }, document);
        applyLights();
      });
    }
    shown = lights;
    // Both renderers follow a cursor light (the fallback with box-shadows);
    // only WebGPU animates.
    trackPointer(spots || lights.some((l) => l.type === "cursor"));
    trackScroll(spots);
    runAnimation(!destroyed && mode !== "css" && (lights.some(isAnimated) || !!easing()));
    if (easing()) return; // the frame loop sends them, eased
    sent = lights;
    renderer?.setLights(withPresence(lights), sentPointer());
  }
  if (typeof document !== "undefined") {
    readMarkup();
    document.addEventListener("penumbra-lights", onMarkup);
  }
  applyLights();

  // Start the renderer: WebGPU if wanted and available, else the fallback.
  const start = async (): Promise<SceneMode> => {
    const want = options.renderer ?? "auto";
    let next: Renderer | null = null;
    let nextMode: SceneMode = "none";
    if (want !== "css" && options.worker) {
      // Loaded only where it's used: pages without `worker` never fetch it.
      const { createWorkerRenderer } = await import("./worker-renderer.ts");
      next = await createWorkerRenderer({
        root,
        ...(slabs && { slabs }),
        quality,
        ...(options.parent && { parent: options.parent }),
        ...(options.maxDpr !== undefined && { maxDpr: options.maxDpr }),
        ...(options.clearColor && { clearColor: options.clearColor }),
        ...(options.onFrameStats && { onFrameStats: options.onFrameStats }),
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
      const [device, code] = await Promise.all([
        requestDevice(),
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
            root,
            ...(slabs && { slabs }),
            quality,
            ...(options.onFrameStats && { onFrameStats: options.onFrameStats }),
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
    const fade = options.fadeIn === false ? 0 : Math.max(options.fadeIn ?? 400, 0);
    const fader = fade > 0 && !prefs.current.reducedMotion ? next?.setFade : undefined;
    fader?.call(next, 0);
    const adopted = adopt(next, nextMode);
    // Ready means the GPU's pipelines for what was set (adopt applied it
    // all) have compiled, off the page's thread. Not for the page's
    // elements: that needs a frame, and a hidden tab draws none.
    await renderer?.settled?.(false);
    if (fader && next && !destroyed) {
      // Marked while it runs, so a page (or a test) can wait for it.
      next.surface?.setAttribute("data-penumbra-fading", "");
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
        const t = caughtUp ? Math.min((now - t0) / fade, 1) : 1;
        caughtUp = false;
        void next.gpuDone?.().then(() => {
          caughtUp = true;
        });
        fader.call(next, t * t * (3 - 2 * t)); // smoothstep: eases in and out
        if (t < 1) requestAnimationFrame(step);
        else next.surface?.removeAttribute("data-penumbra-fading");
      };
      requestAnimationFrame(step);
    }
    return adopted;
  };
  // Loaded only where it's used: pages with WebGPU never fetch it.
  const startCss = async () => {
    const { createCssRenderer } = await import("./css-renderer.ts");
    return destroyed
      ? null
      : createCssRenderer({
          root,
          quality,
          ...(options.zIndex !== undefined && { zIndex: options.zIndex }),
        });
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
      if (presenceFade) presence = presenceFade.to;
      if (glide || (presenceFade && !presence)) pointer = null;
      fade = nightFade = presenceFade = glide = null;
    }
    // Everything configured so far (slabs were passed at creation).
    renderer?.setQuality(quality);
    renderer?.setBounce(bounce);
    renderer?.setNight(night);
    renderer?.setGrounded(grounded);
    renderer?.setGloss(gloss);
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
    setLight(next) {
      if (!explicit) {
        sunOverride = { ...sunOverride, ...next };
      } else {
        const i = explicit.findIndex((l) => l.type === "directional");
        const current = explicit[i] ?? DEFAULT_LIGHT;
        const updated = resolveLight({ ...current, ...next, type: "directional" });
        explicit =
          i >= 0 ? explicit.map((l, j) => (j === i ? updated : l)) : [updated, ...explicit];
      }
      applyLights();
    },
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
      gloss = glossOf(next);
      renderer?.setGloss(gloss);
    },
    setNight(next, options) {
      night = next;
      if (startEase(options?.duration)) {
        nightFade = { from: nightSent, t0: performance.now(), ms: options?.duration ?? 0 };
        applyLights();
      } else {
        nightSent = next;
        renderer?.setNight(next);
        applyLights(); // a resting cursor follows night (18.2)
      }
    },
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
      trackPointer(false);
      trackScroll(false);
      runAnimation(false);
      emboss?.destroy();
      hangers?.destroy();
      if (typeof document !== "undefined")
        document.removeEventListener("penumbra-lights", onMarkup);
      prefs.stop();
      renderer?.destroy();
      renderer = null;
      gpu = null;
      mode = "none";
    },
  };
}
