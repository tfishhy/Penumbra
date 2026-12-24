// The shadows on what is lit, by night and without WebGPU: of a button on its card, of
// the walls of a field. Loaded with css-covers.ts.

import { glowCap } from "./contrast.ts";
import { apart, type Bar, isSeen } from "./css-bars.ts";
import type { Behind } from "./css-glow.ts";
import type {
  footOf,
  LampBox,
  LampView,
  landing,
  MaskLayer,
  nightShadow,
  ViewRect,
  Window4,
} from "./css-renderer.ts";
import type { Light } from "./light.ts";
import { parseColor } from "./material.ts";
import { pointShadow } from "./shadow.ts";

/** What this needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
interface Tools {
  landing: typeof landing;
  footOf: typeof footOf;
  nightShadow: typeof nightShadow;
  isLamp(l: Light): boolean;
  boxPath(b: Bar): string;
  /** NIGHT_GAIN. */
  gain: number;
  /** Px of a CSS blur for each px of σ. */
  sigmas: number;
  /** How many there may be. */
  most: number;
}

/** An element whose own halo is over the shade: it has none itself. */
const OVER = "data-penumbra-over";

/** Whether it is held on the screen, or something it is in. (Asked once between two readings of the page: the answer takes styles.) */
let held = new WeakMap<Element, boolean>();
export const forgetStays = () => {
  held = new WeakMap();
};
export const stays = (el: Element | null): boolean => {
  if (!el) return false;
  const known = held.get(el);
  if (known !== undefined) return known;
  const is = /fixed|sticky/.test(getComputedStyle(el).position) || stays(el.parentElement);
  held.set(el, is);
  return is;
};

/** How far a backlight's halo reaches, px. */
const FAR = 170;

/** How much light a light of this strength is, by the page's own (shadowWeight in shadows.wgsl). */
const weigh = (strength: number) => 1 / (1 - Math.min(Math.max(strength, 0), 0.95)) - 1;

/**
 * How much of the shade beside a spotlight an element's own light of strength `s` fills,
 * at its edge. The shade is w / W of the light there, W = 1 + Σ w, and with one light more
 * w / (W + v): that is the same as 1 − v / (W + v) of the shade before.
 */
export const fills = (s: number, lights: readonly Light[]): number => {
  const all = lights.reduce((sum, l) => sum + (l.type === "ambient" ? 0 : weigh(l.strength)), 1);
  return weigh(s) / (all + weigh(s));
};
/**
 * How that falls off for a light that reaches R px, (1 − d²/R²)² of its strength at a
 * distance of d: as an edge blurred by σ = 0.23 R that lies 0.43 R further out.
 */
export const FILL_OUT = 0.43;
export const FILL_SOFT = 0.23;

/** The same as holes in the shade, for lights over the page and its cards (`data-light`). */
export const filledIn = (
  own: readonly Light[],
  lights: readonly Light[],
  at: { x: number; y: number },
): ViewRect[] =>
  own.flatMap((l) => {
    if (l.type !== "area" || !(l.radius > 0)) return [];
    const [w, h] = [l.width + 2 * FILL_OUT * l.radius, l.depth + 2 * FILL_OUT * l.radius];
    const share = Math.round(fills(l.strength, lights) * 50) / 50;
    return share > 0
      ? [
          {
            ...{ x: l.x - w / 2 - at.x, y: l.y - h / 2 - at.y, w, h, share },
            ...{ blur: FILL_SOFT * l.radius, radius: FILL_OUT * l.radius },
          },
        ]
      : [];
  });

/** The colour that an element lies on: of the nearest one around it that has any. */
const groundOf = (el: Element | null): string => {
  if (!el) return "#fff";
  const color = getComputedStyle(el).backgroundColor;
  return /^(transparent|rgba\(.*, 0\))$/.test(color) ? groundOf(el.parentElement) : color;
};

/** Something that casts one: on the face `on`, document px; `face`: it has one that nothing stands on. */
interface Caster {
  box: LampBox;
  on?: Window4 | undefined;
  face?: boolean;
  /** The most light its words bear (glowCap), if not all. */
  cap?: number | undefined;
  /** What it stands on, of these. */
  up?: Caster | undefined;
}

/** Whether there are words, an icon or a field on it. */
const hasInk = (el: Element) =>
  "value" in el || !!el.querySelector("svg,input") || !!el.textContent?.trim();
/** The caps of a reading of the page (`lit`), for as long as it holds and the page is as dark. */
let caps = new WeakMap<Element, number>();
let capsOf: readonly unknown[] = [];
/** The lit element that one is in, also out of a component's shadow root. */
const litAbove = (el: Element): Element | null => {
  const up = el.parentElement?.closest("[data-depth]");
  if (up) return up;
  const root = el.getRootNode();
  if (!(root instanceof ShadowRoot)) return null;
  return root.host.matches("[data-depth]") ? root.host : litAbove(root.host);
};
const capOf = (el: HTMLElement): number => {
  let cap = caps.get(el);
  if (cap === undefined) {
    const ink = hasInk(el) && parseColor(getComputedStyle(el).color);
    const under = ink && parseColor(groundOf(el));
    cap = ink && under ? glowCap(under, ink) : 1;
    caps.set(el, cap);
  }
  return cap;
};

/** Which of the lit elements may cast one that a night's light would lie over. */
export function castersOf(
  lit: readonly { el: HTMLElement; box: LampBox | null }[],
  /** What is another once their colours may be: the caps are worked out anew. */
  ...of: readonly unknown[]
): readonly Caster[] {
  if (of.some((v, i) => v !== capsOf[i])) caps = new WeakMap();
  capsOf = of;
  const made = new Map<Element, Caster>();
  const boxes = new Map(lit.map((e) => [e.el, e.box]));
  const parents = new Set(lit.map((e) => e.el.parentElement?.closest("[data-depth]")));
  return lit.flatMap(({ el, box }) => {
    if (!box || el.dataset.depthShape) return [];
    const up = box.receiverZ ? el.parentElement?.closest<HTMLElement>("[data-depth]") : null;
    const f = up && boxes.get(up);
    if (up && (!f || f.turn)) return [];
    const on: Window4 | undefined = f
      ? [f.cx - f.halfW, f.cy - f.halfH, f.cx + f.halfW, f.cy + f.halfH]
      : undefined;
    const { material, light } = el.dataset;
    const face = !parents.has(el) && material !== "emissive" && light === undefined;
    const cap = material === "emissive" ? 1 : capOf(el);
    const under = litAbove(el);
    const caster: Caster = { box, on, face, cap, up: under ? made.get(under) : undefined };
    made.set(el, caster);
    return [caster];
  });
}

/** CSS_NIGHT_DARK in css-renderer.ts. */
const DEEP = 0.88;
/** HAZE_GAIN and SUN_HAZE in haze.wgsl. */
const HAZE_GAIN = 0.6;
const SUN_HAZE = 0.15;

/** What of the light on faces with words is held back (holdBack). */
export interface Held {
  /** What of it each of them lets through at a point, 0..1. */
  lets: ReadonlyMap<Caster, (x: number, y: number) => number>;
  /** The same as holes in that light, and as what is put back of it in there. */
  cuts: ViewRect[];
  backs: Map<Caster, ViewRect>;
}

/** A caster's box, px from `origin`. */
const rectOf = ({ box }: Caster, origin: { x: number; y: number }): ViewRect => ({
  ...{ x: box.cx - box.halfW - origin.x, y: box.cy - box.halfH - origin.y },
  ...{ w: 2 * box.halfW, h: 2 * box.halfH, radius: box.radius ?? 0, radii: box.radii },
  ...(box.turn && { turn: box.turn }),
  clip: box.clip?.map((v, i) => v - (i % 2 ? origin.y : origin.x)) as Window4 | undefined,
});
/** In steps of 2 %: a light that moves doesn't make a new mask at each. */
const step = (share: number) => Math.round(share * 50) / 50;

/**
 * Of the light on a face with words, what is more than those bear. The shader holds it
 * to the element's cap at each point (slabGlowCap in shadows.wgsl). Here holes in the
 * light let cap / L of it through, L what gets to the face:
 *
 *   L = added · (1 − e^(−gain · Σ I·E)) + Σ haze · HAZE_GAIN · E^⅔,
 *
 * the light that a night adds (`added`: how much at most here) and the lit air
 * (css-glare.ts), E how much of a lamp's light lands, as by night (poolShapes). Round a
 * lamp that changes from px to px, so the hole is a gradient round it, with as much of
 * the others' light as there is at the brightest point. By other lights it is as deep
 * all over as it has to be there.
 */
export function holdBack(
  tools: Tools,
  boxes: readonly Caster[],
  lights: readonly Light[],
  view: LampView,
  /** The layers' box, document px. */
  origin: { x: number; y: number; w: number; h: number },
  added: number,
): Held {
  const lets = new Map<Caster, (x: number, y: number) => number>();
  const cuts: ViewRect[] = [];
  const backs = new Map<Caster, ViewRect>();
  /** Those with a hole so far. */
  const holed: { caster: Caster; rect: ViewRect }[] = [];
  const isUnder = (a: Caster, b: Caster | undefined): boolean =>
    !!b && (a === b || isUnder(a, b.up));
  const land = (l: Light, x: number, y: number) => {
    const e = tools.landing(l, x, y, null, view);
    if (!(e > 0) || !("radius" in l && l.radius > 0) || l.type === "beam") return e;
    // (One with a reach falls off within it as any other by night.)
    const free = l.type === "spot" ? { ...l, type: "point", radius: 0 } : { ...l, radius: 0 };
    return e * tools.landing(free as Light, x, y, null, view);
  };
  /** What `some` of the lights give a point: of the sum in the exponent, and air. */
  const sums = (some: readonly Light[], x: number, y: number) => {
    let [lamps, air] = [0, 0];
    for (const l of some) {
      if (l.type === "ambient" || !(l.intensity > 0)) continue;
      const sun = l.type === "directional";
      const e = sun ? 1 : land(l, x, y);
      if (!(sun && l.sets)) lamps += l.intensity * e;
      if (l.haze) air += l.haze * HAZE_GAIN * (sun ? SUN_HAZE : e ** (2 / 3));
    }
    return [lamps, air] as const;
  };
  const all = (...parts: (readonly [number, number])[]) => {
    const [lamps, air] = [0, 1].map((i) => parts.reduce((sum, p) => sum + (p[i as 0] ?? 0), 0));
    return added * (1 - Math.exp(-tools.gain * (lamps ?? 0))) + (air ?? 0);
  };
  const through = (cap: number, light: number) => (light > cap ? cap / light : 1);
  for (const caster of boxes) {
    const { box, cap = 1, up } = caster;
    const letAt = (x: number, y: number) => (cap < 1 ? through(cap, all(sums(lights, x, y))) : 1);
    const rect = rectOf(caster, origin);
    // (What the layers don't reach isn't drawn.)
    const seen =
      rect.x < origin.w && rect.y < origin.h && rect.x + rect.w > 0 && rect.y + rect.h > 0;
    // It lies over others that it isn't in: their holes aren't its own.
    const over = seen
      ? holed.some(
          ({ caster: c, rect: r }) =>
            c.box.z <= box.z &&
            !isUnder(c, up) &&
            r.x < rect.x + rect.w &&
            r.x + r.w > rect.x &&
            r.y < rect.y + rect.h &&
            r.y + r.h > rect.y,
        )
      : false;
    if (seen) lets.set(caster, letAt);
    if (!seen || (cap >= 1 && !up && !over)) continue;
    // Where it is the brightest, and where the least.
    let [here, most, bx, by] = [1, 0, box.cx, box.cy];
    for (const u of [-1, -0.5, 0, 0.5, 1])
      for (const v of [-1, 0, 1]) {
        const [x, y] = [box.cx + u * box.halfW, box.cy + v * box.halfH];
        const at = letAt(x, y);
        if (at < here) [here, bx, by] = [at, x, y];
        most = Math.max(most, at);
      }
    const below = (up && lets.get(up)?.(box.cx, box.cy)) ?? 1;
    const less = step(1 - here / below);
    // (A hole and all that it is to have put back; on what others stand on, that would hide their shadows.)
    if (over && caster.face && cuts.length < tools.most) {
      if (here < 1) {
        cuts.push(rect);
        holed.push({ caster, rect });
      }
      backs.set(caster, here < 1 ? { ...rect, share: Math.max(step(here), 0.02) } : rect);
      continue;
    }
    // (With no room for its hole, it has all of the light, and so what is on it.)
    if (less > 0 && cuts.length >= tools.most) lets.set(caster, () => below);
    if (less > 0 && cuts.length < tools.most) {
      holed.push({ caster, rect });
      const lamp =
        below === 1 && !box.turn && most - here > 0.08
          ? lights.reduce<Light | undefined>((a, l) => {
              const of = (one: Light) => all(sums([one], bx, by));
              return !a || of(l) > of(a) ? l : a;
            }, undefined)
          : undefined;
      let fill = "";
      if (lamp?.type === "point") {
        const others = sums(
          lights.filter((l) => l !== lamp),
          bx,
          by,
        );
        const [dx, dy] = [Math.abs(lamp.x - box.cx), Math.abs(lamp.y - box.cy)];
        const far = Math.hypot(dx + box.halfW, dy + box.halfH);
        const stops = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
          const light = all(sums([lamp], lamp.x + (far * i) / 8, lamp.y), others);
          return `<stop offset='${i / 8}' stop-opacity='${step(1 - through(cap, light))}'/>`;
        });
        const [x, y, r] = [lamp.x - origin.x - rect.x, lamp.y - origin.y - rect.y, far].map(
          Math.round,
        );
        fill = `<radialGradient id='g' gradientUnits='userSpaceOnUse' cx='${x}' cy='${y}' r='${r}'>${stops.join("")}</radialGradient>`;
      }
      cuts.push(fill ? { ...rect, fill } : less < 1 ? { ...rect, share: less } : rect);
    }
    // (More than what it stands on: the rest of it is put back.)
    if (less < 0) {
      const share = step((here - below) / (1 - below));
      if (share > 0) backs.set(caster, { ...rect, share });
    }
  }
  return { lets, cuts, backs };
}

/**
 * The shadows of `boxes` on something that is lit, and those of the walls of what
 * is cut in, to be taken out of the light that a night's lamps add: that lies over
 * the elements, and over the shadows on them. Each by the lamp that gives it the most.
 * `on`: the face it falls on, document px. And the `faces` of those that another's
 * shadow would cross: that falls between them, below their tops (`face`: it has one
 * that nothing stands on).
 */
export function innerCuts(
  tools: Tools,
  boxes: readonly Caster[],
  lights: readonly Light[],
  view: LampView,
  origin: { x: number; y: number },
  held?: Held,
): { cuts: ViewRect[]; faces: ViewRect[] } {
  const out: ViewRect[] = [];
  for (const { box, on } of boxes) {
    if (out.length >= tools.most) break;
    const cutIn = box.z < box.receiverZ;
    if (box.turn || box.opacity <= 0 || box.z === box.receiverZ || !(cutIn || on)) continue;
    let [all, most] = [0, 0];
    let lamp: Light | undefined;
    for (const l of lights) {
      const e = tools.isLamp(l) ? l.intensity * tools.landing(l, box.cx, box.cy, null, view) : 0;
      all += e;
      if (e > most) [most, lamp] = [e, l];
    }
    const foot = lamp && tools.footOf(lamp, box, null, view);
    const cast =
      foot &&
      pointShadow(
        foot,
        { ...box, radius: 0 },
        Math.max(box.z, box.receiverZ),
        Math.min(box.z, box.receiverZ),
      );
    if (!cast || most < 0.05) continue;
    const spread = Math.max(Math.min(cast.halfW - box.halfW, cast.halfH - box.halfH), 0);
    const blur = (cast.sigma * tools.sigmas) / 2;
    const [dx, dy] = [cast.cx - box.cx, cast.cy - box.cy];
    const own = { w: 2 * box.halfW, h: 2 * box.halfH, radius: box.radius ?? 0 };
    const thrown = {
      w: own.w + 2 * spread,
      h: own.h + 2 * spread,
      radius: own.radius + spread,
    };
    const [x, y] = [box.cx - box.halfW - origin.x, box.cy - box.halfH - origin.y];
    const share =
      most < 0.95 * all || box.opacity < 0.95
        ? Math.round((most / all) * box.opacity * 100) / 100
        : 0;
    // A shadow without what casts it; or a hole without the light that falls in.
    const [a, b] = cutIn ? [own, thrown] : [thrown, own];
    const side = cutIn ? 1 : -1;
    const at = cutIn ? { x, y } : { x: x + dx - spread, y: y + dy - spread };
    const clip = [on, box.clip].filter((c) => !!c);
    out.push({
      ...at,
      ...a,
      blur: cutIn ? 0 : blur,
      ...(share && { share }),
      less: { ...b, x: side * (dx - spread), y: side * (dy - spread), blur: cutIn ? blur : 0 },
      clip: clip.length
        ? ([0, 1, 2, 3].map(
            (i) =>
              Math[i < 2 ? "max" : "min"](...clip.map((c) => c[i as 0])) -
              (i % 2 ? origin.y : origin.x),
          ) as unknown as Window4)
        : undefined,
    });
  }
  const cuts = [...out, ...(held?.cuts ?? [])];
  const backs = new Map(held?.backs);
  const faces = boxes.flatMap((caster) => {
    const { box, on, face } = caster;
    if (!on || !face || box.turn || box.z <= box.receiverZ) return [];
    const rect = rectOf(caster, origin);
    const { x, y, w, h } = rect;
    const crossed = out.some(
      (c) =>
        Math.hypot(c.x + (c.less?.x ?? 0) - x, c.y + (c.less?.y ?? 0) - y) > 1 && // (not its own)
        c.x < x + w &&
        c.x + c.w > x &&
        c.y < y + h &&
        c.y + c.h > y,
    );
    if (!crossed) return [];
    backs.delete(caster);
    const here = held?.lets.get(caster)?.(box.cx, box.cy) ?? 1;
    if (here >= 1) return [rect];
    // (Taken out, and all that it is to have put back.)
    cuts.push(rect);
    return [{ ...rect, share: Math.max(step(here), 0.02) }];
  });
  return { cuts, faces: [...faces, ...backs.values()] };
}

/** The last one, and what it was of: the pointer moves over a page where nothing else does. */
let last: { of: readonly unknown[]; made: ReturnType<typeof onFaces> } | undefined;

/**
 * What the light over the faces of `lit` lacks (innerCuts, holdBack), and the same for
 * the lit air as a mask. `dark`: how much of a night adds light here, 0..1; `cones`:
 * which lights have their shadows elsewhere; `ofAll`: see castersOf.
 */
export function onFaces(
  tools: Tools & {
    adds: number;
    maskRect(r: ViewRect): MaskLayer;
    maskInTurn(first: MaskLayer[], ...rest: (readonly ViewRect[])[]): string;
  },
  lit: Parameters<typeof castersOf>[0],
  lights: readonly Light[],
  /** The elements that are lights. */
  signs: readonly Light[],
  cones: (l: Light) => boolean,
  view: LampView,
  origin: { x: number; y: number; w: number; h: number },
  dark: number,
  ofAll: readonly unknown[],
): {
  casters: readonly Caster[];
  mask?: string;
  cuts: ViewRect[];
  faces: ViewRect[];
  /** The mask of a light that has its shadows itself: without what shines, and what lies over it. */
  cone?: (bright: readonly ViewRect[], lying: readonly ViewRect[]) => string;
} {
  const night = dark > 0.2 ? dark : 0; // (Less isn't seen.)
  const hazy = lights.some((l) => l.type !== "ambient" && l.haze && l.intensity > 0);
  const coneOf =
    (cuts: ViewRect[], backs: ViewRect[]) =>
    (bright: readonly ViewRect[], lying: readonly ViewRect[]) =>
      tools.maskInTurn([...lying, ...backs].map(tools.maskRect), [...bright, ...cuts]);
  if (!night && !hazy) return { casters: [], cuts: [], faces: [], cone: coneOf([], []) };
  // (A colour is read anew each time: by what it says.)
  const of = ofAll.map((v) => (Array.isArray(v) && typeof v[0] === "number" ? `${v}` : v));
  const now = () => [
    ...[caps, night, origin.x, origin.y, origin.w, origin.h, ...of],
    ...[...lights, ...signs, ...lights.map(cones)],
    ...lit.map((e) => e.box),
  ];
  const known = now();
  if (last?.of.length === known.length && known.every((v, i) => v === last?.of[i]))
    return last.made;
  const casters = castersOf(lit, ...of);
  const held = holdBack(tools, casters, [...lights, ...signs], view, origin, tools.adds * night);
  const backs = [...held.backs.values()];
  const still = lights.filter((l) => !cones(l));
  const made = {
    casters: night ? casters : [],
    cone: coneOf(held.cuts, backs),
    ...(hazy &&
      held.cuts.length && { mask: tools.maskInTurn(backs.map(tools.maskRect), held.cuts) }),
    ...(night ? innerCuts(tools, casters, still, view, origin, held) : { cuts: [], faces: [] }),
  };
  // (The caps may be new ones by now.)
  last = { of: now(), made };
  return made;
}

/**
 * The same for the light that goes with the cursor or with the screen. Cutting that
 * out of the layers would paint them anew at each move (70 ms where that is done
 * without a graphics card, and 5 ms this way). So these shadows lie over the layers
 * instead, each a box-shadow in a window of its own, and only they are painted.
 *
 * How dark: under the layer is the card, c, with its shadow s on it already, and the
 * layer adds a over both. What is wanted is that all of it is in the shadow,
 * (c + a)(1 − s), and what is there is c(1 − s) + a. A night adds about as much
 * light to a dark card as the card shows, a = c, so what is missing is
 *   1 − 2(1 − s) / (2 − s) = s / (2 − s).
 */
export function createInnerPatches(
  tools: Tools,
  before: Element,
  page: () => {
    /** `near`: the light at its edges, a list of shadows (css-near.ts). */
    lit: readonly { el: HTMLElement; box: LampBox | null; near?: string }[];
    /** What stays while the page scrolls, and what else lies over lit elements. */
    bars: readonly HTMLElement[];
    lyingOver: readonly ViewRect[];
  },
  /** Draws it all anew, with the next frame. */
  again: () => void,
) {
  // Colours that change without anything else that is looked at: by a class, or at the
  // end of a transition. What the words there bear is worked out anew then.
  const recolour = (ats: Iterable<Node | EventTarget | null>) => {
    const { lit } = page();
    for (const at of ats)
      if (at instanceof Element && lit.some(({ el }) => at.contains(el) || el.contains(at))) {
        caps = new WeakMap();
        again();
        return;
      }
  };
  const watch = new MutationObserver((all) => recolour(new Set(all.map((r) => r.target))));
  const onEnd = (e: TransitionEvent) => {
    if (/color$/.test(e.propertyName)) recolour([e.target]);
  };
  watch.observe(document.documentElement, { subtree: true, attributeFilter: ["class"] });
  document.addEventListener("transitionend", onEnd, { passive: true });
  const px = (v: number) => Math.round(v * 10) / 10;
  const all = document.createElement("div");
  const glows = document.createElement("div");
  // (In there with the halos, so that it goes with them.)
  const none = document.createElement("style");
  none.textContent = `[${OVER}] { --penumbra-light: 0 0 #0000 !important; --penumbra-glow: #0000 !important; }`;
  let glowing = "";
  let lifted = new Set<Element>();
  let left = 0;
  // All of this is over the page, so what lies over its elements is cut out: a menu,
  // and a header, which moves over them as the page scrolls. Document px.
  const radii = [0, 0, 0, 0];
  const covering = () => {
    const { bars, lyingOver } = page();
    const over = bars.filter(isSeen).map((bar) => {
      const { left: x, top: y, width: w, height: h } = bar.getBoundingClientRect();
      return { x: x + window.scrollX, y: y + window.scrollY, w, h, radii };
    });
    return [...over, ...lyingOver.map((r) => ({ ...r, radii }))];
  };
  const cutHalos = () => {
    const path = apart(covering())
      .map((r) => `M${px(r.x - left)} ${px(r.y)}h${px(r.w)}v${px(r.h)}h${px(-r.w)}z`)
      .join("");
    const css = path && `path(evenodd, "M-100000 -100000H100000V1000000H-100000z${path}")`;
    if (cut === css) return;
    glows.style.clipPath = dodge.style.clipPath = rims.style.clipPath = cut = css;
  };
  // A backlight is under its card, and so under the faces of those beside it: over
  // these its halo paled what is written there. (What is emissive lights those as its
  // neighbours: css-near.ts.)
  const under = document.createElement("div");
  const rims = document.createElement("div");
  /**
   * And by night over those that are no higher than its light, which it does light: a
   * layer that brightens what is there by a factor, words and all, as the shader does
   * (its k is a factor). `color-dodge` makes B / (1 − C) of B: where the room is k₀
   * bright and the halo makes it k₁, C = 1 − k₀ / k₁.
   */
  const dodge = document.createElement("div");
  /** The lit faces near `lamps`: their outlines, and which of those lights are at their sides (`by`). */
  const facesNear = (lamps: readonly Behind[]) => {
    const own = lamps.map((b) => b.el);
    // (What such a one is on is lit by it.)
    const cards = new Map(
      page()
        .lit.filter(
          ({ el, box }) =>
            box &&
            !box.turn &&
            box.receiverZ < box.z &&
            !el.dataset.depthShape &&
            !own.some((o) => el.contains(o)),
        )
        .map(({ el, box }) => [el as Element, box as LampBox]),
    );
    const isIn = (el: Element | null): boolean => !!el && (cards.has(el) || isIn(el.parentElement));
    return [...cards].flatMap(([el, box]) => {
      if (isIn(el.parentElement)) return []; // (in that card's outline)
      const [l, t, r, b] = [
        Math.max(box.cx - box.halfW, box.clip?.[0] ?? -1e6),
        Math.max(box.cy - box.halfH, box.clip?.[1] ?? -1e6),
        Math.min(box.cx + box.halfW, box.clip?.[2] ?? 1e6),
        Math.min(box.cy + box.halfH, box.clip?.[3] ?? 1e6),
      ];
      const near = lamps.filter(
        (o) => o.x - FAR < r && o.x + o.w + FAR > l && o.y - FAR < b && o.y + o.h + FAR > t,
      );
      if (!near.length || r <= l || b <= t) return [];
      const whole = r - l > 2 * box.halfW - 0.5 && b - t > 2 * box.halfH - 0.5;
      const c = box.radius ?? 0;
      const path = tools.boxPath({
        ...{ x: l - left, y: t, w: r - l, h: b - t },
        radii: whole ? (box.radii ?? [c, c, c, c]) : radii,
      });
      return [{ path, box, by: near.every((o) => heightOf(o) >= box.z) ? near : [] }];
    });
  };
  /** How high the light under an element is: half of that (BACKLIGHT_HEIGHT in element-light.ts). */
  const heightOf = ({ el, emits }: Behind) =>
    emits ? -1 : (page().lit.find((e) => e.el === el)?.box?.z ?? 0) / 2;
  /** How much light a point has by night (Σ I·E), but for that of what is lit from behind. */
  const lightAt = (lights: readonly Light[], x: number, y: number): number =>
    lights.reduce((sum, l) => {
      if (l.type === "ambient") return sum + 1.2 * l.strength; // (NIGHT_SKY)
      if (l.type === "directional") return l.sets ? sum : sum + l.intensity;
      return sum + l.intensity * tools.landing(l, x, y, null, null);
    }, 0);
  /**
   * The light at an element's edges by night: of what glows beside it, and a cloth's own.
   * Light is added after the night has dimmed the face, and as a `box-shadow` it is under
   * that. So what the night takes of it, t = 1 − room, is over it once more.
   */
  const edgesOf = (lights: readonly Light[], night: number): string[] =>
    page().lit.flatMap(({ box, near }) => {
      const list = near?.split(/,(?![^(]*\))/).filter((one) => /^\s*inset/.test(one));
      if (!box || !list?.length) return [];
      const taken =
        DEEP * Math.min(night, 1) * Math.exp(-tools.gain * lightAt(lights, box.cx, box.cy));
      // (Over the 1 − t of a light L that is there: x of 1 − (1 − (1 − t) L) (1 − x) = L.)
      const share = step(taken / (1 - (1 - taken) * 0.7));
      if (share < 0.05) return [];
      const [w, h, x, y] = [2 * box.halfW, 2 * box.halfH, box.cx - box.halfW, box.cy - box.halfH];
      const [l, t, r, b] = box.clip ?? [];
      const clip =
        l === undefined || t === undefined || r === undefined || b === undefined
          ? ""
          : ` clip-path: inset(${px(t - y)}px ${px(x + w - r)}px ${px(y + h - b)}px ${px(l - x)}px);`;
      const c = box.radius ?? 0;
      return [
        `position: absolute; left: ${px(x - left)}px; top: ${px(y)}px; width: ${px(w)}px; height: ${px(h)}px; border-radius: ${(box.radii ?? [c]).map((v) => `${px(v)}px`).join(" ")}; box-shadow: ${list.join(",")}; opacity: ${share};${box.turn ? ` transform: rotate(${Math.round(box.turn * 1e4) / 1e4}rad);` : ""}${clip}`,
      ];
    });
  let rimmed = "";
  /** The layers' stacking level. */
  let level = 0;
  const fill = (el: HTMLElement, all: readonly string[]) => {
    while (el.children.length > all.length) el.lastChild?.remove();
    while (el.children.length < all.length) el.append(document.createElement("div"));
    all.forEach((css, i) => {
      (el.children[i] as HTMLElement).style.cssText = css;
    });
  };
  /** What brightens such a face, as the room is where the light comes over its edge. */
  const dodgeOn = (
    { path, box, by }: ReturnType<typeof facesNear>[number],
    lights: readonly Light[],
    night: number,
  ) => {
    const deep = Math.min(night, 1) * DEEP;
    const css = by.map(({ x, y, w, h, radius, colors, amount }) => {
      const [px0, py0] = [
        Math.min(Math.max(x + w / 2, box.cx - box.halfW), box.cx + box.halfW),
        Math.min(Math.max(y + h / 2, box.cy - box.halfH), box.cy + box.halfH),
      ];
      const e = lightAt(lights, px0, py0);
      const room = (more: number) => 1 - deep * Math.exp(-tools.gain * (e + more));
      const [first = "", second = first] = colors;
      const list = [first, ...(second === first ? [] : [second])].flatMap((color, i, all) => {
        const c = parseColor(color);
        if (!c) return [];
        const side = all.length > 1 ? 2 * i - 1 : 0;
        const over = (much: number) =>
          c.map((v) => Math.round(255 * (1 - room(0) / room(much * v)))).join(" ");
        const at = (share: number) => Math.round(Math.min(share * amount, 1) * 100) / 100;
        return [
          `${10 * side}px 0 26px ${side ? 9 : 16}px rgb(${over(1.3)} / ${at(0.9)})`,
          `${26 * side}px 0 84px ${side ? 10 : 26}px rgb(${over(1)} / ${at(0.85)})`,
        ];
      });
      return `position: absolute; left: ${px(x - left)}px; top: ${px(y)}px; width: ${px(w)}px; height: ${px(h)}px; border-radius: ${px(radius)}px; box-shadow: ${list.join(", ")};`;
    });
    return { path, css: css.join("|") };
  };
  let cut = "";
  const onScroll = () => {
    if (glows.isConnected) cutHalos();
    else window.removeEventListener("scroll", onScroll); // (the scene is gone)
  };
  /**
   * Whether the halo of one of these is on the face of something before it in the page:
   * a `box-shadow` is over all of that, and in a list each card was tinted by the light
   * under the next one. (What comes after it lies over it.)
   */
  const crowded = (backlit: readonly Behind[]): boolean => {
    const { lit: elements } = page();
    const near = FAR / 2;
    return backlit.some((b) =>
      elements.some(
        ({ el, box }) =>
          box &&
          box.z > box.receiverZ &&
          Math.abs(b.x + b.w / 2 - box.cx) < b.w / 2 + box.halfW + near &&
          Math.abs(b.y + b.h / 2 - box.cy) < b.h / 2 + box.halfH + near &&
          (el.compareDocumentPosition(b.el) &
            (Node.DOCUMENT_POSITION_FOLLOWING | Node.DOCUMENT_POSITION_CONTAINED_BY)) ===
            Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    );
  };
  const showHalos = (on: boolean) => {
    if (on === !!glows.parentNode) return;
    if (on) before.after(glows, dodge, rims);
    else {
      glows.remove();
      dodge.remove();
      rims.remove();
    }
    if (on) window.addEventListener("scroll", onScroll, { passive: true });
    else window.removeEventListener("scroll", onScroll);
  };
  const shown: { el: HTMLElement; css: string; shadow: string }[] = [];
  return {
    /** Draws the light at the elements' edges by night, once that is known (`near`). */
    rims(lights: readonly Light[], night: number): void {
      const edges = night > 0 ? edgesOf(lights, night) : [];
      const now = edges.join("|");
      if (now === rimmed) return;
      rimmed = now;
      showHalos(!!glowing || !!now);
      cut = "?"; // (whatever it was: all three are cut anew)
      rims.style.cssText = `position: absolute; left: 0; top: 0; z-index: ${level}; pointer-events: none;`;
      fill(rims, edges);
      cutHalos();
    },
    destroy(): void {
      this.rims([], 0);
      watch.disconnect();
      document.removeEventListener("transitionend", onEnd);
      this.halos([], [], 0, 0, false, 0, { left: 0, z: 0 });
    },
    /**
     * The light round what has a backlight, over the night's layer: under it the
     * element's own halo was as dark as the page, when it should show the most.
     * As far and as bright as with WebGPU, where it falls off as if it were
     * BEHIND_LOW px up (night.wgsl), to nothing at BACKLIGHT_REACH and a little.
     * And round what is emissive: that lights the page around it (bounce.wgsl), which
     * shows the most by night.
     * `shaded`: there is shade beside a spotlight or a beam by day. Light is added after
     * that, so what the elements' own halos have by day is here as well then, and they
     * have none (OVER). The same where one would be over what is before it (crowded).
     * `dark`: how dark the page is. A light one is as bright as the room there, which
     * is 1 − e^(−G·E·c) in each channel: near a strong pink light it is nearly white.
     */
    halos(
      backlit: readonly Behind[],
      emissive: readonly (ViewRect & { el: Element; color: readonly number[] })[],
      /** How strong the light of those is (SceneOptions.bounce). */
      glow: number,
      night: number,
      shaded: boolean,
      dark: number,
      at: { left: number; z: number },
      lights: readonly Light[] = [],
    ): void {
      const { lit: elements, bars } = page();
      level = at.z;
      left = at.left;
      const over = shaded || (night < 1 && crowded(backlit));
      // (One in a header stays with it: its own halo has to do.)
      const emits = emissive.flatMap((r) => {
        if (stays(r.el) || elements.find((e) => e.el === r.el)?.box?.turn) return [];
        return [
          {
            ...r,
            radius: r.radius ?? 0,
            colors: [`rgb(${r.color.map((v) => Math.round(v * 255)).join(" ")})`],
            amount: Math.min(glow, 1),
            emits: true,
          },
        ];
      });
      const behind: Behind[] = [...(night > 0 || over ? backlit : []), ...emits].filter(
        ({ el }) => !bars.some((bar) => bar.contains(el)),
      );
      const strength = Math.min(night, 1) * (1 - 0.72 * dark);
      // (None in a component's shadow root, where that rule doesn't reach.)
      const lifts = (el: Element) => over && el.getRootNode() === document;
      const lit = (color: string, e: number) => {
        const c = dark < 0.5 && parseColor(color);
        return c
          ? `rgb(${c.map((v) => Math.round(255 * (1 - Math.exp(-2 * e * v)))).join(" ")})`
          : color;
      };
      const boxes = behind.map(({ el, radius, colors, amount, halo, emits, ...all }) => {
        // What its list shows of it. (The light goes on beyond the list's edge, as with WebGPU.)
        const clip = elements.find((e) => e.el === el)?.box?.clip;
        const [x, y] = [Math.max(all.x, clip?.[0] ?? -1e6), Math.max(all.y, clip?.[1] ?? -1e6)];
        const w = Math.min(all.x + all.w, clip?.[2] ?? 1e6) - x;
        const h = Math.min(all.y + all.h, clip?.[3] ?? 1e6) - y;
        if (w < 1 || h < 1) return "";
        const day = lifts(el) ? 1 - Math.min(night, 1) : 0;
        const [first = "", second = first] = colors;
        const two = first !== second;
        const light = (
          dx: number,
          blur: number,
          grow: number,
          color: string,
          share: number,
          of = strength,
        ) => {
          const much = Math.round(Math.min(share * amount * of, 1) * 100);
          return much > 0
            ? [`${dx}px 0 ${blur}px ${grow}px color-mix(in srgb, ${color} ${much}%, transparent)`]
            : [];
        };
        // (Two colours keep to a side each: moved there, and less wide by about as much.)
        const list = [[-1, first] as const, ...(two ? [[1, second] as const] : [])].flatMap(
          ([side, color]) => [
            ...(emits
              ? light(0, 140, 25, lit(color, 1.3), 0.8)
              : two
                ? [
                    ...light(10 * side, 26, 9, lit(color, 1.3), 0.9),
                    ...light(26 * side, 84, 10, lit(color, 1), 0.8),
                  ]
                : [
                    ...light(0, 26, 16, lit(color, 1.3), 0.9),
                    ...light(0, 84, 26, lit(color, 1), 0.85),
                  ]),
            ...(emits
              ? [...light(0, 28, 5, color, 1, day), ...light(0, 100, 50, color, 0.4, day)]
              : []),
          ],
        );
        if (day && halo) list.push(halo);
        if (day && halo && shaded) {
          // It fills the shade there, too: a veil of the ground's own colour, which changes
          // nothing where there is none. (Dark pages are never in so much of it.)
          const reach = 60 + (w + h) / 4 + radius; // (BACKLIGHT_REACH in element-light.ts)
          const share = fills(0.5 * amount, lights) * (1 - dark);
          list.push(
            ...light(
              0,
              2 * FILL_SOFT * reach,
              FILL_OUT * reach - radius,
              groundOf(el.parentElement),
              share,
              day,
            ),
          );
        }
        return `position: absolute; left: ${px(x - at.left)}px; top: ${px(y)}px; width: ${px(w)}px; height: ${px(h)}px; border-radius: ${px(radius)}px; box-shadow: ${list.join(", ")}; --penumbra-lit: ${px(amount * day * 10) / 10};`;
      });
      const faces = behind.length ? facesNear(behind) : [];
      const cards = faces.length
        ? `path(evenodd, "M-100000 -100000H100000V1000000H-100000z${faces.map((f) => f.path).join("")}")`
        : "";
      // (On a dark page such light is added, and held back on words: not here.)
      const dodges = night > 0 && dark < 0.5 ? faces.map((f) => dodgeOn(f, lights, night)) : [];
      const next = boxes.length
        ? `${at.z}|${boxes.join("|")}|${cards}|${dodges.map((d) => d.css).join("|")}`
        : "";
      if (next && next === glowing) cutHalos();
      if (next === glowing) return;
      glowing = next;
      showHalos(!!next || !!rimmed);
      const moved = new Set(behind.map((b) => b.el).filter(lifts));
      for (const el of lifted) if (!moved.has(el)) el.removeAttribute(OVER);
      for (const el of moved) el.setAttribute(OVER, "");
      lifted = moved;
      if (!next) return;
      cut = "?"; // (whatever it was: all three are cut anew)
      glows.style.cssText = `position: absolute; left: 0; top: 0; z-index: ${at.z}; pointer-events: none;`;
      fill(under, boxes);
      under.style.clipPath = cards;
      dodge.style.cssText = `position: absolute; left: 0; top: 0; z-index: ${at.z}; pointer-events: none; mix-blend-mode: color-dodge;`;
      const lower = dodges.filter((d) => d.css);
      fill(
        dodge,
        lower.map((d) => `position: absolute; left: 0; top: 0; clip-path: path("${d.path}");`),
      );
      lower.forEach((d, i) => {
        fill(dodge.children[i] as HTMLElement, d.css.split("|"));
      });
      glows.append(under, none);
      cutHalos();
    },
    paint(
      casters: readonly Caster[],
      lights: readonly Light[],
      follows: (l: Light) => boolean,
      pointer: readonly [number, number] | null,
      view: LampView,
      /** Where the page's left edge is in what holds the layers, px, and their level. */
      at: { left: number; z: number },
    ): void {
      let n = 0;
      const moving = lights.filter(follows);
      const lying = moving.length && casters.length ? covering() : [];
      for (const { box, on } of moving.length ? casters : []) {
        if (n >= tools.most) break;
        const cutIn = box.z < box.receiverZ;
        if (box.turn || box.opacity <= 0 || box.z === box.receiverZ || !(cutIn || on)) continue;
        const [x, y, w, h] = [box.cx - box.halfW, box.cy - box.halfH, 2 * box.halfW, 2 * box.halfH];
        // Where it may fall: on its card, or in the hole; not on what stands beside it.
        const windows = [cutIn ? ([x, y, x + w, y + h] as const) : on, box.clip];
        let [l, t, r, b] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e6, 1e6];
        for (const c of windows)
          if (c)
            [l, t, r, b] = [
              Math.max(l, c[0]),
              Math.max(t, c[1]),
              Math.min(r, c[2]),
              Math.min(b, c[3]),
            ];
        if (!(r > l && b > t)) continue;
        const layers: string[] = [];
        for (const light of moving) {
          const s = tools.nightShadow(0, light, box, lights, pointer, view);
          const foot = s > 0.05 ? tools.footOf(light, box, pointer, view) : null;
          const cast =
            foot &&
            pointShadow(
              foot,
              { ...box, radius: 0 },
              Math.max(box.z, box.receiverZ),
              Math.min(box.z, box.receiverZ),
            );
          if (!cast) continue;
          const spread = Math.max(Math.min(cast.halfW - box.halfW, cast.halfH - box.halfH), 0);
          layers.push(
            `${cutIn ? "inset " : ""}${px(cast.cx - box.cx)}px ${px(cast.cy - box.cy)}px ${px(cast.sigma * tools.sigmas)}px ${px(cutIn ? -spread : spread)}px rgb(0 0 0 / ${Math.round((s / (2 - s)) * 100) / 100})`,
          );
        }
        if (!layers.length) continue;
        const others = cutIn
          ? []
          : casters.filter(
              (o) =>
                o.face &&
                o.box !== box &&
                o.box.z > o.box.receiverZ &&
                o.box.cx - o.box.halfW < r &&
                o.box.cx + o.box.halfW > l &&
                o.box.cy - o.box.halfH < b &&
                o.box.cy + o.box.halfH > t,
            );
        // (And not on a menu that is open over them. None over another: they would close.)
        const holes = apart([
          ...others.map(({ box: o }) => ({
            ...{ x: o.cx - o.halfW, y: o.cy - o.halfH, w: 2 * o.halfW, h: 2 * o.halfH },
            radii,
          })),
          ...lying,
        ])
          .filter((o) => o.x < r && o.x + o.w > l && o.y < b && o.y + o.h > t)
          .map((o) => `M${px(o.x - l)} ${px(o.y - t)}h${px(o.w)}v${px(o.h)}h${px(-o.w)}z`)
          .join("");
        const css =
          `position: absolute; left: ${px(l - at.left)}px; top: ${px(t)}px; width: ${px(r - l)}px; height: ${px(b - t)}px; overflow: hidden;` +
          (holes && ` clip-path: path(evenodd, "M0 0h${px(r - l)}v${px(b - t)}H0z${holes}");`);
        const corners = (box.radii ?? [box.radius ?? 0]).map((v) => `${px(v)}px`).join(" ");
        const own = `position: absolute; left: ${px(x - l)}px; top: ${px(y - t)}px; width: ${px(w)}px; height: ${px(h)}px; border-radius: ${corners}; box-shadow: `;
        let patch = shown[n];
        if (!patch) {
          patch = { el: document.createElement("div"), css: "", shadow: "" };
          patch.el.append(document.createElement("div"));
          shown.push(patch);
        }
        if (!patch.el.parentNode) all.append(patch.el);
        if (patch.css !== css) patch.el.style.cssText = patch.css = css;
        const shadow = own + layers.join(", ");
        if (patch.shadow !== shadow)
          (patch.el.firstChild as HTMLElement).style.cssText = patch.shadow = shadow;
        n++;
      }
      for (const { el } of shown.slice(n)) el.remove();
      if (!n) all.remove();
      else if (!all.parentNode) {
        all.style.cssText = `position: absolute; left: 0; top: 0; z-index: ${at.z}; pointer-events: none;`;
        before.before(all);
      }
    },
  };
}
