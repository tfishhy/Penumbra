// The shadows on what is lit, by night and without WebGPU: of a button on its card, of
// the walls of a field. Loaded with css-covers.ts.

import { apart, isSeen } from "./css-bars.ts";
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
import { pointShadow } from "./shadow.ts";

/** What this needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
interface Tools {
  landing: typeof landing;
  footOf: typeof footOf;
  nightShadow: typeof nightShadow;
  isLamp(l: Light): boolean;
  /** Px of a CSS blur for each px of σ. */
  sigmas: number;
  /** How many there may be. */
  most: number;
}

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
  let glowing = "";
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
     */
    halos(found: readonly Behind[], night: number, at: { left: number; z: number }): void {
      const { lit, bars } = page();
      // (One in a header stays with it: its own halo has to do.)
      const behind = found.filter(({ el }) => !bars.some((bar) => bar.contains(el)));
      const boxes = behind.map(({ el, x, y, w, h, radius, colors, amount }) => {
        // Only where the list it is in shows it.
        const clip = lit.find((e) => e.el === el)?.box?.clip;
        const seen = clip
          ? ` clip-path: inset(${px(clip[1] - y)}px ${px(x + w - clip[2])}px ${px(y + h - clip[3])}px ${px(clip[0] - x)}px);`
          : "";
        const [first = "", second = first] = colors;
        const side = first === second ? 0 : 12;
        const light = (dx: number, blur: number, grow: number, color: string, share: number) =>
          `${dx}px 0 ${blur}px ${grow}px color-mix(in srgb, ${color} ${Math.round(share * amount * Math.min(night, 1) * ((side && 0.75) || 1) * 100)}%, transparent)`;
        const list = [[-side, first] as const, ...(side ? [[side, second] as const] : [])].flatMap(
          ([dx, color]) => [light(dx, 22, 5, color, 0.7), light(dx, 64, 14, color, 0.5)],
        );
        return `position: absolute; left: ${px(x - at.left)}px; top: ${px(y)}px; width: ${px(w)}px; height: ${px(h)}px; border-radius: ${px(radius)}px; box-shadow: ${list.join(", ")};${seen}`;
      });
      const next = night > 0 && boxes.length ? `${at.z}|${boxes.join("|")}` : "";
      left = at.left;
      if (next && next === glowing) cutHalos();
      if (next === glowing) return;
      glowing = next;
      showHalos(!!next);
      if (!next) return;
      cut = "";
      glows.style.cssText = `position: absolute; left: 0; top: 0; z-index: ${at.z}; pointer-events: none;`;
      while (glows.children.length > boxes.length) glows.lastChild?.remove();
      while (glows.children.length < boxes.length) glows.append(document.createElement("div"));
      boxes.forEach((css, i) => {
        (glows.children[i] as HTMLElement).style.cssText = css;
      });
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
