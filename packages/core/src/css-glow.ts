// Elements that are lights, without WebGPU: they can't light the page there,
// but the halo round the element itself is most of what makes it look
// switched on. Loaded by css-renderer.ts with the first one. Each gets its
// halo as a custom property, a list of shadows, which the stylesheet's
// box-shadow (a word's text-shadow) begins with.
import type { Components } from "./components.ts";
import type { OwnLight } from "./css-near.ts";
import { elementLight } from "./element-light.ts";
import type { Light } from "./light.ts";
import { colorsIn, inStyle, parseColor } from "./material.ts";
import type { ElementStart } from "./start-up.ts";
import { lightOf } from "./start-up.ts";

const LIGHTS = "[data-depth]:is([data-light], [data-backlight], [data-light-hover])";
const HALO = "--penumbra-light";
/** How far a light is on, 0..1: animated as it comes on (start-up.ts), or by hovering. */
const LIT = "--penumbra-lit";
/** A light without a glare still glows a little. */
const PLAIN = 0.3;

const RULES = `@property ${LIT} { syntax: "<number>"; inherits: false; initial-value: 1; }
:where([data-light-hover]:not([data-light], [data-backlight])) { ${LIT}: 0; transition: ${LIT} 0.18s; }
:where([data-light-hover]):is(:focus-visible, :active) { ${LIT}: 1; }
@media (hover: hover) { :where([data-light-hover]):hover { ${LIT}: 1; } }
@media (prefers-reduced-motion: reduce) { :where([data-light-hover]) { transition: none; } }`;

const at = (color: string, share: number) =>
  `color-mix(in srgb, ${color} calc(var(${LIT}) * ${Math.round(share * 100)}%), transparent)`;

/** An element that is as bright as its light: a rounded box in the page's px. */
type Face = { el: Element; x: number; y: number; w: number; h: number; radius: number };
/** A backlight as it is by night: the box it is under, and its colours. */
export type Behind = Face & {
  colors: readonly string[];
  amount: number;
  /** Its halo by day as the element has it: a list of shadows, by how far it is on (LIT). */
  halo?: string;
  /** Emissive itself, not lit from behind: its light goes further, and fainter. */
  emits?: boolean;
};

/**
 * The halo as a list of shadows. `glare` is data-glare's: how strong, how far
 * its halo spreads (px). For a box: a tight rim (none for a backlight, which
 * is under it) in a wide halo. Two colours each lean to their own side. For
 * letters: round each stroke, and a halo as tall as they are. For a shape
 * the same as filters, which follow its outline, and its face with them. Last, wide and
 * faint, the light it would throw on the page around it.
 */
export function haloOf(
  colors: readonly string[],
  glare: readonly number[],
  kind: "box" | "behind" | "letters" | "shape",
): string {
  const [first = "transparent", second = first] = colors;
  const between = first === second ? first : `color-mix(in srgb, ${first}, ${second})`;
  const k = Math.min(Math.max(glare[0] ?? PLAIN, 0), 1);
  const size = Math.max(glare[1] ?? 60, 4);
  const two = first !== second;
  // Two colours share the middle: each gives a little less.
  const share = two ? 0.75 : 1;
  const lean = two ? 1 : 0;
  const pool = (x: number, color: string) =>
    `${Math.round(x * size)}px 0 ${Math.round(2.6 * size)}px ${at(color, 0.3 * share)}`;
  const pools = [pool(-lean, first), ...(two ? [pool(lean, second)] : [])];
  if (kind === "letters")
    return [
      `0 0 0.06em ${at(between, k)}`,
      `${-0.12 * lean}em 0 0.22em ${at(first, k * share)}`,
      ...(two ? [`0.12em 0 0.22em ${at(second, k * share)}`] : []),
      `0 0 ${size}px ${at(between, 0.6 * k)}`,
      ...pools,
    ].join(", ");
  if (kind === "shape") {
    const drop = (x: number, blur: number, color: string, much: number) =>
      `drop-shadow(${Math.round(x)}px 0 ${Math.round(blur)}px ${at(color, much)})`;
    return [
      `brightness(calc(0.35 + 0.65 * var(${LIT})))`,
      drop(0, 3, between, k),
      drop(-0.08 * lean * size, size / 6, first, 0.8 * k * share),
      ...(two ? [drop(0.16 * size, size / 6, second, 0.8 * k * share)] : []),
      drop(0, size / 2, between, 0.4 * k),
    ].join(" ");
  }
  const halo = (x: number, color: string) =>
    `${Math.round(0.3 * x * size)}px 0 ${size}px ${Math.round(size / 8)}px ${at(color, 0.8 * k * share)}`;
  if (kind === "behind") {
    // The page round it, as WebGPU lights it: 0.28 of the colour at the edge, 0.24 at
    // 25 px and 0.14 at 55. (An edge blurred by σ = 40 px that lies 48 px further out.)
    const round = (x: number, color: string) =>
      // (Two colours keep to a side each, as far out as one: moved there by 36 px, and
      // less wide. By 24 px and as wide as one they lay over each other all round, green and violet as blue.)
      `${36 * x}px 0 80px ${two ? 36 : 48}px ${at(color, 0.33)}`;
    const wide = [round(-lean, first), ...(two ? [round(lean, second)] : [])];
    return [
      ...(glare.length ? [halo(-lean, first)] : []),
      ...(two && glare.length ? [halo(lean, second)] : []),
      ...wide,
    ].join(", ");
  }
  return [
    ...(kind === "box" ? [`0 0 12px 1px ${at(between, k)}`] : []),
    halo(-lean, first),
    ...(two ? [halo(lean, second)] : []),
    ...pools,
  ].join(", ");
}

type Lamp = HTMLElement | SVGElement;

export interface CssGlow {
  /**
   * What light the page's lamps give now, for the pools they light at night,
   * and whether that is changing by itself (one is coming on, or going out).
   * `own`: the same as their neighbours see them (css-near.ts).
   */
  lamps(): {
    lights: Light[];
    own: OwnLight[];
    changing: boolean;
    faces: (Face & { share: number })[];
    behind: Behind[];
  };
  /** Looks in the shadow roots of the page's web components too. */
  look(parts: Components): void;
  destroy(): void;
}

/** Whether an element is held on the screen, or something it is in. */
const stays = (el: Element | null): boolean =>
  !!el && (/fixed|sticky/.test(getComputedStyle(el).position) || stays(el.parentElement));

/** As wantsMask in mask.ts, and the stylesheet's `:is(img, svg)`. */
const isShape = (el: Lamp) => el.dataset.depthShape === "alpha" && /^(img|svg)$/i.test(el.tagName);

/**
 * Keeps the halos of `root`'s lights as they are in the markup. `onChange`:
 * one is there, is gone, or begins to change (hovered, switched).
 */
export function createCssGlow(root: Element, onChange: () => void = () => {}): CssGlow {
  const style = document.createElement("style");
  style.dataset.penumbraFallback = "glow";
  style.textContent = RULES;
  document.head.append(style);
  const starts = new Map<Lamp, ElementStart | null>();

  // Colours that move by themselves, loaded with the first that has them.
  let live: typeof import("./css-live.ts") | undefined;
  let liveLoading = false;
  const loadLive = () => {
    if (liveLoading) return;
    liveLoading = true;
    import("./css-live.ts").then(
      (m) => {
        live = m;
        if (style.isConnected) scan();
      },
      (error: unknown) => console.warn("penumbra: live colours failed to load", error),
    );
  };

  let parts: Components | undefined;
  let sheet: CSSStyleSheet | undefined;
  const looked = new Set<ShadowRoot>();
  const scan = () => {
    const now = new Set(
      (
        parts?.find(LIGHTS) ?? [
          ...(root.matches(LIGHTS) ? [root] : []),
          ...root.querySelectorAll(LIGHTS),
        ]
      ).filter((el): el is Lamp => el instanceof HTMLElement || el instanceof SVGElement),
    );
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    for (const [el, start] of starts)
      if (!now.has(el)) {
        start?.stop();
        el.style.removeProperty(HALO);
        live?.playLive(el, "");
        starts.delete(el);
      }
    for (const el of now) {
      const { light, backlight, lightHover, lightSwitch, glare, emission, depthShape } = el.dataset;
      // (Held still, one that says its own colour has that.)
      const hues = el.dataset.lightColors;
      if (hues && !live) loadLive();
      const lightStart = still ? undefined : el.dataset.lightStart;
      const value = light ?? backlight ?? lightHover ?? "";
      const colors = colorsIn(value);
      if (!colors.length)
        colors.push(
          emission || getComputedStyle(parts?.boxOf(el as HTMLElement) ?? el).backgroundColor,
        );
      const flows = hues && !(still && (light || backlight)) ? live : undefined;
      const moving = [0, el.dataset.lightChase && !still ? 0 : 1].flatMap((behind) => {
        const colour = flows?.liveColour(hues ?? "", behind);
        return colour ? `var(${colour.name})` : [];
      });
      const halo = haloOf(
        moving.length ? moving : colors,
        glare?.trim() ? glare.trim().split(/\s+/).map(Number) : [],
        depthShape === "text"
          ? "letters"
          : isShape(el)
            ? "shape"
            : light === undefined && backlight !== undefined
              ? "behind"
              : "box",
      );
      if (el.style.getPropertyValue(HALO) !== halo) el.style.setProperty(HALO, halo);
      live?.playLive(el, halo, !still);
      const was = starts.get(el);
      const raw = lightSwitch === undefined ? lightStart : `${lightStart} ${lightSwitch}`;
      if (was?.raw === raw && starts.has(el)) continue;
      was?.stop();
      if (raw === undefined) starts.set(el, null);
      else {
        const begin = () => start.begin(performance.now());
        const start: ElementStart = lightOf(el, lightSwitch, lightStart, begin, !isShape(el));
        starts.set(el, start);
        begin();
      }
    }
    onChange();
  };
  // (A frame later: by then what was switched has begun.)
  const soon = (e: Event) => {
    if (e instanceof TransitionEvent && e.propertyName !== LIT) return;
    if (starts.size) requestAnimationFrame(onChange);
  };
  const EVENTS = ["transitionrun", "transitionend", "change", "input", "click", "toggle"];
  for (const type of EVENTS)
    document.addEventListener(type, soon, { passive: true, capture: true });
  const observer = new MutationObserver(scan);
  const watched: MutationObserverInit = {
    subtree: true,
    childList: true,
    attributeFilter: [
      "data-depth",
      "data-depth-shape",
      "data-light",
      "data-backlight",
      "data-light-hover",
      "data-light-start",
      "data-light-switch",
      "data-light-chase",
      "data-light-colors",
      "data-glare",
      "data-emission",
    ],
  };
  observer.observe(root, watched);
  scan();
  return {
    lamps() {
      const lights: Light[] = [];
      const own: OwnLight[] = [];
      const faces: (Face & { share: number })[] = [];
      const behind: Behind[] = [];
      let changing = false;
      for (const el of starts.keys()) {
        // (One under its element lights only what is around it: its halo.)
        const { light, backlight, lightHover, emission, depth, depthShape } = el.dataset;
        const under = light === undefined && backlight !== undefined;
        const box = parts?.boxOf(el as HTMLElement) ?? el;
        const r = box.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const style = getComputedStyle(box);
        changing ||= el
          .getAnimations()
          .some((a) => a.playState === "running" && !(a as CSSAnimation).animationName);
        const amount = Number(getComputedStyle(el).getPropertyValue(LIT));
        if (!(amount > 0)) continue;
        const place = {
          el,
          x: r.left + window.scrollX,
          y: r.top + window.scrollY,
          w: r.width,
          h: r.height,
          radius: Number.parseFloat(style.borderTopLeftRadius) || 0,
        };
        if (under) {
          const colors = colorsIn(inStyle(backlight, style));
          const own = [emission ?? "", style.backgroundColor].find((c) => parseColor(c));
          // (Not one that is turned, or that stays while the page scrolls: that would leave
          // its halo behind. Nor one whose colours move: its own halo has those.)
          const straight = /^(none|matrix\([^,]+, 0, 0,.*)$/.test(style.transform);
          const plain = depthShape === undefined && !el.dataset.lightColors;
          if (plain && straight && style.rotate === "none" && !stays(el))
            behind.push({
              ...place,
              amount,
              colors: parseColor(colors[0]) ? colors : [own ?? "#fff"],
              halo: el.style.getPropertyValue(HALO),
            });
          continue;
        }
        const [first, second] = colorsIn(inStyle(light ?? lightHover ?? "", style));
        const said = parseColor(first) ?? parseColor(emission) ?? parseColor(style.backgroundColor);
        const end = parseColor(second);
        const shaped = depthShape === "text" || isShape(el);
        const face = parseColor(style.backgroundColor);
        // (A tenth: a face said in other words than its light, or mixed a little.)
        if (said && face && !shaped && !style.transform.includes("matrix"))
          if (said.every((v, i) => Math.abs(v - (face[i] ?? 0)) < 0.1))
            faces.push({ ...place, share: Math.min(amount, 1) });
        // The light the engine makes of it, in the page's px.
        const { lightColors } = el.dataset;
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
        const lightOver = (grow: number): Light => ({
          ...elementLight({
            x: r.left + window.scrollX - grow * r.width,
            y: r.top + window.scrollY - grow * r.height,
            width: r.width * (1 + 2 * grow),
            height: r.height * (1 + 2 * grow),
            radius: Number.parseFloat(style.borderTopLeftRadius) || 0,
            z: Number.parseFloat(depth ?? "") || 0,
            light: said ?? [1, 1, 1],
            ...(end && { lightEnd: end }),
            lightAmount: amount,
            ...(shaped && { mask: 0 }),
          }),
          ...(lightColors && !still && live?.saidIn(lightColors)),
        });
        own.push({ el, light: lightOver(0) });
        // (With colours that move its pool is an ellipse: one that takes in most of the box.
        // A shape shines from its middle, as with WebGPU.)
        lights.push(lightOver(shaped || !lightColors ? 0 : 0.17));
      }
      return { lights, own, changing, faces, behind };
    },
    look(components) {
      parts = components;
      const found = [...components.roots].filter((inner) => !looked.has(inner));
      if (!found.length) return;
      if (!sheet) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(RULES);
      }
      for (const inner of found) {
        looked.add(inner);
        observer.observe(inner, watched);
        inner.adoptedStyleSheets = [sheet, ...inner.adoptedStyleSheets];
      }
      scan();
    },
    destroy() {
      observer.disconnect();
      for (const type of EVENTS) document.removeEventListener(type, soon, { capture: true });
      style.remove();
      for (const inner of looked)
        inner.adoptedStyleSheets = inner.adoptedStyleSheets.filter((s) => s !== sheet);
      for (const [el, start] of starts) {
        start?.stop();
        live?.playLive(el, "");
        el.style.removeProperty(HALO);
      }
      starts.clear();
    },
  };
}
