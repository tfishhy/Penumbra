// The shadows on what is lit, by night and without WebGPU: of a button on its card, of
// the walls of a field. Loaded with css-covers.ts.

import { apart, type Bar, isSeen } from "./css-bars.ts";
import type { Behind } from "./css-glow.ts";
import type {
  footOf,
  LampBox,
  LampView,
  landing,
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
}

/** Which of the lit elements may cast one that a night's light would lie over. */
export function castersOf(
  lit: readonly { el: HTMLElement; box: LampBox | null }[],
): readonly Caster[] {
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
    return [{ box, on, face }];
  });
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
  const faces = boxes.flatMap(({ box, on, face }) => {
    if (!on || !face || box.turn || box.z <= box.receiverZ) return [];
    const [w, h] = [2 * box.halfW, 2 * box.halfH];
    const [x, y] = [box.cx - box.halfW - origin.x, box.cy - box.halfH - origin.y];
    const crossed = out.some(
      (c) =>
        Math.hypot(c.x + (c.less?.x ?? 0) - x, c.y + (c.less?.y ?? 0) - y) > 1 && // (not its own)
        c.x < x + w &&
        c.x + c.w > x &&
        c.y < y + h &&
        c.y + c.h > y,
    );
    const clip = box.clip?.map((v, i) => v - (i % 2 ? origin.y : origin.x));
    return crossed
      ? [
          {
            x,
            y,
            w,
            h,
            radius: box.radius ?? 0,
            radii: box.radii,
            clip: clip as Window4 | undefined,
          },
        ]
      : [];
  });
  return { cuts: out, faces };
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
    lit: readonly { el: HTMLElement; box: LampBox | null }[];
    /** What stays while the page scrolls, and what else lies over lit elements. */
    bars: readonly HTMLElement[];
    lyingOver: readonly ViewRect[];
  },
) {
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
    if (cut !== css) glows.style.clipPath = cut = css;
  };
  // A backlight is under its card, and so under the faces of those beside it: over
  // these its halo paled what is written there. (What is emissive lights those as its
  // neighbours: css-near.ts.)
  const under = document.createElement("div");
  const facesNear = (lamps: readonly Behind[]): string => {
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
    const path = [...cards].flatMap(([el, box]) => {
      if (isIn(el.parentElement)) return []; // (in that card's outline)
      const [l, t, r, b] = [
        Math.max(box.cx - box.halfW, box.clip?.[0] ?? -1e6),
        Math.max(box.cy - box.halfH, box.clip?.[1] ?? -1e6),
        Math.min(box.cx + box.halfW, box.clip?.[2] ?? 1e6),
        Math.min(box.cy + box.halfH, box.clip?.[3] ?? 1e6),
      ];
      const near = lamps.some(
        (o) => o.x - FAR < r && o.x + o.w + FAR > l && o.y - FAR < b && o.y + o.h + FAR > t,
      );
      if (!near || r <= l || b <= t) return [];
      const whole = r - l > 2 * box.halfW - 0.5 && b - t > 2 * box.halfH - 0.5;
      const c = box.radius ?? 0;
      return [
        tools.boxPath({
          ...{ x: l - left, y: t, w: r - l, h: b - t },
          radii: whole ? (box.radii ?? [c, c, c, c]) : radii,
        }),
      ];
    });
    return path.length
      ? `path(evenodd, "M-100000 -100000H100000V1000000H-100000z${path.join("")}")`
      : "";
  };
  let cut = "";
  const onScroll = () => {
    if (glows.isConnected) cutHalos();
    else window.removeEventListener("scroll", onScroll); // (the scene is gone)
  };
  const showHalos = (on: boolean) => {
    if (on === !!glows.parentNode) return;
    if (on) before.after(glows);
    else glows.remove();
    if (on) window.addEventListener("scroll", onScroll, { passive: true });
    else window.removeEventListener("scroll", onScroll);
  };
  const shown: { el: HTMLElement; css: string; shadow: string }[] = [];
  return {
    /**
     * The light round what has a backlight, over the night's layer: under it the
     * element's own halo was as dark as the page, when it should show the most.
     * As far and as bright as with WebGPU, where it falls off as if it were
     * BEHIND_LOW px up (night.wgsl), to nothing at BACKLIGHT_REACH and a little.
     * And round what is emissive: that lights the page around it (bounce.wgsl), which
     * shows the most by night.
     * `shaded`: there is shade beside a spotlight or a beam by day. Light is added after
     * that, so what the elements' own halos have by day is here as well then, and they
     * have none (OVER).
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
      const behind: Behind[] = [...backlit, ...emits].filter(
        ({ el }) => !bars.some((bar) => bar.contains(el)),
      );
      const strength = Math.min(night, 1) * (1 - 0.72 * dark);
      // (None in a component's shadow root, where that rule doesn't reach.)
      const lifts = (el: Element) => shaded && el.getRootNode() === document;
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
        if (day && halo) {
          list.push(halo);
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
      const fill = (el: HTMLElement, all: readonly string[]) => {
        while (el.children.length > all.length) el.lastChild?.remove();
        while (el.children.length < all.length) el.append(document.createElement("div"));
        all.forEach((css, i) => {
          (el.children[i] as HTMLElement).style.cssText = css;
        });
      };
      left = at.left;
      const cards = behind.length ? facesNear(behind) : "";
      const next = boxes.length ? `${at.z}|${boxes.join("|")}|${cards}` : "";
      if (next && next === glowing) cutHalos();
      if (next === glowing) return;
      glowing = next;
      showHalos(!!next);
      const over = new Set(behind.map((b) => b.el).filter(lifts));
      for (const el of lifted) if (!over.has(el)) el.removeAttribute(OVER);
      for (const el of over) el.setAttribute(OVER, "");
      lifted = over;
      if (!next) return;
      cut = "";
      glows.style.cssText = `position: absolute; left: 0; top: 0; z-index: ${at.z}; pointer-events: none;`;
      fill(under, boxes);
      under.style.clipPath = cards;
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
