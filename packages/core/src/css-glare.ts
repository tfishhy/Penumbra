/**
 * The light itself, glowing where it hangs (a light's `glare`), without WebGPU:
 * loaded by the CSS fallback with the first light that has one.
 *
 * As in shaders/glare.wgsl there are a small core, which overexposes and so is
 * nearly white, and a wide halo in the light's own colour; how bright each is
 * depends only on how far away the light is. For a lamp that is a circle. For a
 * tube it is a capsule: half a circle at each end, and straight between. Its
 * brightness is the mask of a box that lies along the tube, whose background is
 * the colour, from one end's to the other's. Added to the page by a screen.
 *
 * And a light's `haze`, the air that it lights (shaders/haze.wgsl), with the dark shafts
 * behind what stands in it (css-shafts.ts).
 */
import type { FixedFrame, LampBox, PoolShape } from "./css-renderer.ts";
import { shaftImage, shaftsOf } from "./css-shafts.ts";
import { endOf, type Light } from "./light.ts";
import { parseColor } from "./material.ts";

type Rgb = readonly [number, number, number];

/** GLARE_WHITE and GLARE_HALO in glare.wgsl. */
const WHITE = 1.6;
const HALO = 0.28;
/** Where along the way out the brightness is given, as shares of it. */
const STOPS = [0, 0.02, 0.05, 0.08, 0.12, 0.17, 0.23, 0.3, 0.4, 0.5, 0.62, 0.75, 0.88, 1];

/** How bright the halo is `r` px from the light, and the core: glareAt. */
export function glowAt(r: number, core: number, size: number, falloff: number) {
  const edge = Math.max(1 - (r / (8 * size)) ** 2, 0);
  return {
    halo: (1 + (r / size) ** 2) ** (-falloff / 2) * edge * edge,
    core: Math.exp(-((r / core) ** 2)),
  };
}

/** HAZE_GAIN and SUN_HAZE in haze.wgsl. */
const HAZE_GAIN = 0.6;
const SUN_HAZE = 0.15;
/** How bright the air is over a point where a lamp gives the page `e` of its light by night. */
export const airAt = (haze: number, e: number) => haze * HAZE_GAIN * e ** (2 / 3);

/**
 * As much of a light over what is there: in its full colour, and as opaque as it is
 * bright. (Over it and not added to it: a white page is golden in warm air, as with
 * WebGPU. On a dark one that is the same.)
 */
const inAir = (color: Rgb, air: number) => {
  const peak = Math.max(...color, 1e-3);
  const rgb = color.map((v) => Math.round((v / peak) * 255)).join(" ");
  return `rgb(${rgb} / ${a3(air * peak)})`;
};

/**
 * The air of the lights as backgrounds. `shapes`: their pools by night, which fall off
 * as (1 + d²/h²)^(−3/2); the air does as h² / (h² + d²), so by two thirds of that power.
 * A beam's and a spotlight's cone are in their pools. A beam's air is as bright as what
 * it lights, and brighter with the light (fs_haze).
 */
export function hazeOf(shapes: readonly (PoolShape & { haze: number })[]): string[] {
  return shapes.map((p) =>
    p.make((e) => {
      const air = p.beam ? p.haze * HAZE_GAIN * p.intensity * e : airAt(p.haze, e);
      return inAir(p.color, air);
    }),
  );
}

const n2 = (v: number) => Math.round(v * 100) / 100;
const a3 = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 1000) / 1000;

/**
 * A mask for a box `length` + 2 `reach` wide and 2 `reach` high: `at(r)` for
 * what is r px from the line through its middle, `length` long.
 */
export function capsule(length: number, reach: number, at: (r: number) => number): string {
  const stop = (t: number, from: number, to: number) =>
    `rgb(0 0 0 / ${a3(at(t * reach))}) ${n2(from + (to - from) * t)}px`;
  const out = STOPS.map((t) => stop(t, 0, reach)).join(", ");
  const r = n2(reach);
  if (length < 1) return `radial-gradient(circle ${r}px at center, ${out})`;
  const across = [
    ...[...STOPS].reverse().map((t) => stop(t, reach, 0)),
    ...STOPS.slice(1).map((t) => stop(t, reach, 2 * reach)),
  ].join(", ");
  // (Half a px over each other, or a seam shows between them.)
  return [
    `radial-gradient(circle ${r}px at 100% 50%, ${out}) 0 0 / ${r}px 100% no-repeat`,
    `linear-gradient(${across}) ${r}px 0 / ${n2(length)}px 100% no-repeat`,
    `radial-gradient(circle ${r}px at 0% 50%, ${out}) 100% 0 / ${r}px 100% no-repeat`,
  ].join(", ");
}

export interface Glow {
  /** Its middle, document px (or the pointer's, for the cursor). */
  x: number;
  y: number;
  /** How long it is, and which way it lies, degrees. */
  length: number;
  turn: number;
  from: Rgb;
  to: Rgb;
  /** The properties its colour at each end is in, if that moves (css-live.ts). */
  live?: readonly [from: string, to: string];
  /** Its strength: glare × intensity, at most 1. */
  g: number;
  core: number;
  size: number;
  falloff: number;
}

/** What of the lights glows, and where. */
export function glowsOf(
  lights: readonly Light[],
  pointer: { x: number; y: number } | null,
  live?: Pick<typeof import("./css-live.ts"), "liveColour">,
): Glow[] {
  return lights.flatMap((l) => {
    if (l.type === "ambient" || l.type === "directional" || !((l.glare ?? 0) > 0)) return [];
    let at: [x: number, y: number, length: number, turn: number];
    if (l.type === "tube") {
      const [dx, dy] = [l.x2 - l.x1, l.y2 - l.y1];
      const turn = (Math.atan2(dy, dx) * 180) / Math.PI;
      at = [(l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2, Math.hypot(dx, dy), turn];
    } else if (l.type === "point" || l.type === "spot") at = [l.x, l.y, 0, 0];
    else if (l.type === "cursor" && pointer) at = [pointer.x, pointer.y, 0, 0];
    else return []; // a bar is off the screen, a panel and a beam's opening are not drawn
    const [x, y, length, turn] = at;
    const core = Math.max(l.size / 2, 6);
    const from = parseColor(l.color) ?? [1, 1, 1];
    const raw = `${l.colors} ${l.colorsPeriod ?? 12}`;
    const near = l.colors ? live?.liveColour(raw, 0, true) : null;
    const far = near && l.type === "tube" ? live?.liveColour(raw, 1, true) : near;
    return [
      {
        x,
        y,
        length,
        turn,
        from,
        to: parseColor(endOf(l)) ?? from,
        ...(near && far && { live: [near.name, far.name] as const }),
        g: Math.min((l.glare ?? 0) * Math.min(l.intensity, 1), 1),
        core,
        size: Math.max(l.glareSize ?? 40 + 5 * core, 1),
        falloff: Math.min(Math.max(l.glareFalloff ?? 3, 0.5), 8),
      },
    ];
  });
}

const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(Math.min(v, 1) * 255)).join(" ")})`;
/** Over its brightest channel: how bright it is goes in the mask. */
const full = (c: Rgb, white = 0): Rgb => {
  const lit = c.map((v) => v + white);
  const peak = Math.max(...lit, 1e-3);
  return lit.map((v) => v / peak) as unknown as Rgb;
};

/** One of a light's two boxes. */
function boxCss(glow: Glow, part: "halo" | "core", left: number): string {
  const { x, y, length, turn, from, to, g, core, size, falloff } = glow;
  const peak = glow.live ? 1 : Math.max(...from, ...to);
  const reach = part === "halo" ? 8 * size : 3 * core;
  const white = part === "core" ? WHITE : 0;
  // The core is far over white, and rolls off there (rollOff in shadows.wgsl).
  const at = (r: number) => {
    const v = glowAt(r, core, size, falloff);
    if (part === "halo") return g * HALO * v.halo * peak;
    const lit = g * v.core * (peak + WHITE);
    return lit <= 0.5 ? lit : 1 - 0.5 * Math.exp(1 - 2 * lit);
  };
  // (The core's is as much of its colour over the white as `full` leaves.)
  const [a, b] = glow.live
    ? glow.live.map((name) =>
        white
          ? `color-mix(in srgb, var(${name}) ${n2(100 / (1 + WHITE))}%, white)`
          : `var(${name})`,
      )
    : [css(full(from, white)), css(full(to, white))];
  // From end to end, and level past them.
  const colour =
    a === b ? a : `linear-gradient(90deg, ${a} ${n2(reach)}px, ${b} ${n2(reach + length)}px)`;
  return (
    `position:absolute;pointer-events:none;mix-blend-mode:screen;` +
    `left:${n2(x - length / 2 - reach - left)}px;top:${n2(y - reach)}px;` +
    `width:${n2(length + 2 * reach)}px;height:${n2(2 * reach)}px;` +
    `${turn ? `transform:rotate(${n2(turn)}deg);` : ""}` +
    `background:${colour};mask:${capsule(length, reach, at)};`
  );
}

const MARK = "data-penumbra-glare";
/** While something moves its shafts wait until it has stood still for so long, ms. */
const REST = 120;

/** What stands in the air, and where the lamps are. */
export interface Standing {
  /** The layers' box in the document, px. */
  area: { x: number; y: number; w: number; h: number };
  boxes(): readonly LampBox[];
  /** Where a lamp lights a point from: itself, or of a tube or a panel what is nearest. */
  footOf(light: Light, at: { cx: number; cy: number }): { lx: number; ly: number } | null;
}

/** `box`: where the fallback's layers go; `left`: where that starts, document px. */
export function createCssGlare(box: HTMLElement, left: () => number) {
  const drawn: { el: HTMLElement; css: string }[] = [];
  /** The air, and in it that of the lights that stay with the screen. */
  let air: HTMLElement | null = null;
  let airCss = "";
  // Each lamp's shafts, as a picture, and what they are of.
  let shafts: { key: string; place: string; images: string[] } = { key: "", place: "", images: [] };
  let resting: ReturnType<typeof setTimeout> | undefined;
  /** What it will be of once nothing moves, and what is to be done then. */
  let next = "";
  let then: () => void = () => {};
  /** The shafts of these lamps by now; `later` if something may still be moving. */
  const shaftsBy = (
    lamps: readonly Light[],
    { area, boxes, footOf }: Standing,
    later: (() => void) | undefined,
  ) => {
    const middle = { cx: area.x + area.w / 2, cy: area.y + area.h / 2 };
    const feet = lamps.map((l) => (l.type === "beam" ? null : footOf(l, middle)));
    const all = feet.some(Boolean) ? boxes() : [];
    const place = JSON.stringify(area);
    const key = JSON.stringify([
      lamps.map(({ intensity: _, ...l }: Light & { intensity?: number }) => l),
      area,
      all.map((b) => [b.cx, b.cy, b.halfW, b.halfH, b.z, b.opacity, b.turn ?? 0].map(n2)),
    ]);
    if (key === shafts.key) {
      clearTimeout(resting);
      next = "";
      return shafts.images;
    }
    // (Not over another part of the page: the picture is of its place.)
    if (later && shafts.images.length === lamps.length && place === shafts.place) {
      then = later;
      if (key !== next) {
        clearTimeout(resting);
        resting = setTimeout(() => then(), REST);
      }
      next = key;
      return shafts.images;
    }
    clearTimeout(resting);
    next = "";
    const images = lamps.map((l, i) => {
      const f = feet[i];
      const long = l.type === "tube" || l.type === "area";
      const made =
        f && shaftsOf(f.lx, f.ly, all, area, long ? (cx, cy) => footOf(l, { cx, cy }) : undefined);
      return made ? shaftImage(made) : "";
    });
    shafts = { key, place, images };
    return images;
  };
  const style = document.createElement("style");
  style.textContent = `@media print, (forced-colors: active) { [${MARK}] { display: none; } }`;
  const CLEAR = "pointer-events:none;";
  return {
    /**
     * Draws the air that is lit, over `place`, by night over the night. `suns`: the
     * haze of what is as bright everywhere.
     */
    air(
      page: readonly (PoolShape & { haze: number })[],
      fixed: readonly (PoolShape & { haze: number })[],
      suns: readonly Light[],
      place: string,
      frame: FixedFrame,
      zIndex: number,
      standing: Standing,
      settled = false,
    ) {
      const even = suns.map((l) => {
        const haze = "haze" in l ? (l.haze ?? 0) : 0;
        const c = inAir(parseColor(l.color) ?? [1, 1, 1], haze * HAZE_GAIN * SUN_HAZE);
        return `linear-gradient(${c}, ${c})`;
      });
      // (Worked out at once at first, and then when nothing has moved for a while: some ms.)
      const again = () => this.air(page, fixed, suns, place, frame, zIndex, standing, true);
      const images = shaftsBy(
        page.map((p) => p.light),
        standing,
        settled ? undefined : again,
      );
      // (Each layer over the next is close to their sum, as faint as they are.)
      const airs = hazeOf(page);
      const own = [...airs.filter((_, i) => !images[i]), ...even].join(", ");
      const stays = hazeOf(fixed).join(", ");
      const parts = [
        stays && `position:fixed;inset:${-(frame.view.margin ?? 0)}px;${CLEAR}background:${stays};`,
        // What has shafts has a part to itself, with those as its mask.
        ...airs.map(
          (air, i) =>
            images[i] &&
            `position:absolute;inset:0;${CLEAR}background:${air};mask:url("${images[i]}") 0 0 / 100% 100%;`,
        ),
      ].filter((part) => part !== undefined && part !== "");
      const css =
        own || parts.length ? `${place}z-index:${zIndex};${CLEAR}background:${own || "none"};` : "";
      if (css + parts === airCss) return;
      airCss = css + parts;
      if (!css) {
        air?.remove();
        air = null;
        return;
      }
      if (!style.isConnected) document.head.append(style);
      if (!air) {
        air = document.createElement("div");
        air.setAttribute(MARK, "");
        box.append(air);
      }
      air.style.cssText = css;
      while (air.children.length > parts.length) air.lastChild?.remove();
      parts.forEach((part, i) => {
        const el = (air?.children[i] ?? air?.appendChild(document.createElement("div"))) as
          | HTMLElement
          | undefined;
        if (el) el.style.cssText = part ?? "";
      });
    },
    /** Draws the lights that glow; `pointer` in document px. */
    paint(
      lights: readonly Light[],
      pointer: { x: number; y: number } | null,
      zIndex: number,
      live?: typeof import("./css-live.ts"),
    ) {
      const next = glowsOf(lights, pointer, live).flatMap((glow) =>
        (["halo", "core"] as const).map(
          (part) => `z-index:${zIndex};${boxCss(glow, part, left())}`,
        ),
      );
      while (drawn.length > next.length) drawn.pop()?.el.remove();
      if (next.length && !style.isConnected) document.head.append(style);
      next.forEach((text, i) => {
        let d = drawn[i];
        if (!d) {
          d = { el: document.createElement("div"), css: "" };
          d.el.setAttribute(MARK, "");
          box.append(d.el);
          drawn.push(d);
        }
        if (d.css === text) return;
        d.el.style.cssText = d.css = text;
        live?.playLive(d.el, text);
      });
    },
    destroy() {
      clearTimeout(resting);
      for (const { el } of drawn) el.remove();
      air?.remove();
      style.remove();
    },
  };
}
