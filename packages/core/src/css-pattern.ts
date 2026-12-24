/**
 * Light through blinds, a window, leaves or off water (a light's `pattern`)
 * without WebGPU: loaded by the CSS fallback with the first light that has one.
 *
 * What the pattern keeps back is a shadow over the page: a small tile of it,
 * repeated on a sheet that is laid where the light throws it. The shapes are
 * those of shaders/gobo.wgsl, written again here, so this is also the reference
 * for its tests. Nothing moves here.
 *
 * A card catches the pattern at its own height: the sheet is nearer to it, so it is
 * sharper there and moved less far, and a stripe breaks at the card's edge. For each
 * height there is a sheet of its own, cut to the outlines of what is that high and
 * laid over those below it.
 *
 * By night what the pattern keeps back is the light's share of the room, no more:
 * each point has E·open of it (vc in nightLight, shaders/night.wgsl), and a shade
 * over the page took from the other lights and the walls too, in the day's colour.
 * So the light has a part of the night's layer to itself (`Gate`), of what it gives
 * the room, and the closed parts lie on that in black: screened, black adds nothing.
 * How closed a point is, is counted on the room's own curve there, 1 − e^(−G·E·open).
 *
 * Spotlights and beams have such a layer by night with or without a pattern, for the
 * shadows they cast: a shadow is where that light is missing, black in its layer, and
 * so nothing at all where the cone doesn't reach. As a box-shadow it was as dark all
 * round a card that is half in the light, and darker than the night on the other half.
 * By day the same, for the same reason: beside the cone is the shade already (poolLayer),
 * and what is in it has no second shadow. There the layer is the cone's shape as a mask.
 */
import type { LampBox, ViewRect } from "./css-renderer.ts";
import { type Light, type LightPattern, shadowStep } from "./light.ts";
import { parseColor } from "./material.ts";
import {
  cellOf,
  type Hole,
  holeOf,
  type PatternShape,
  patternDistance,
  shapeOf,
} from "./pack-extras.ts";
import { pointShadow } from "./shadow.ts";

type Shape = PatternShape;

const fract = (v: number) => v - Math.floor(v);
const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** After how many cells each repeats. Water: a turn of its waves. */
export const REPEAT: Record<Shape, number> = {
  window: 1,
  blinds: 1,
  leaves: 16,
  water: 2 * Math.PI,
  outline: 1,
};
/** GOBO_BAR, GOBO_GAP and GOBO_LEAF_MEAN in gobo.wgsl. */
const BAR = 0.035;
const GAP = 0.22;
const LEAVES = 0.28;
const WATER = 0.66;

/** goboHash: the same number in both, as it is made of whole ones. */
const SEED = 181;
const hash = (x: number, y: number, n: number): number => {
  const on = (v: number) => ((v % n) + n) % n;
  let h = on(x) + on(y) * n + SEED;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 8) / 2 ** 24;
};
/** goboNoise, where the leaves are thick: so many points to a tile. */
const BOUGHS = 6;
const boughs = (x: number, y: number) => {
  const [u, v] = [(x * BOUGHS) / REPEAT.leaves, (y * BOUGHS) / REPEAT.leaves];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = (a: number, b: number) => hash(i + a, j + b, BOUGHS);
  const [s, t] = [smoothstep(0, 1, u - i), smoothstep(0, 1, v - j)];
  return mix(mix(at(0, 0), at(1, 0), s), mix(at(0, 1), at(1, 1), s), t);
};
/** goboBand: how much of a blur ±f around e is within h of 0. */
const band = (e: number, h: number, f: number) =>
  (clamp(e + h, -f, f) - clamp(e - h, -f, f)) / (2 * f);

/** What a shadow leaves of a black page at least (SHADOW_FLOOR in shadow-pass.ts). */
const DARK_KEEPS = 0.7;

/** goboHole: how far (x, y) is from a hole's outline, in cells, less than 0 inside. */
function fromHole(points: Hole["points"], x: number, y: number): number {
  let d = Number.POSITIVE_INFINITY;
  let inside = false;
  let [jx, jy] = points.at(-1) ?? [0, 0];
  for (const [ix, iy] of points) {
    const [ex, ey] = [jx - ix, jy - iy];
    const [wx, wy] = [x - ix, y - iy];
    const t = clamp((wx * ex + wy * ey) / Math.max(ex * ex + ey * ey, 1e-9));
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    if (iy > y !== jy > y && wx < (ex * wy) / ey) inside = !inside;
    [jx, jy] = [ix, iy];
  }
  return inside ? -Math.sqrt(d) : Math.sqrt(d);
}

/**
 * How much light passes at (x, y), in cells, blurred by `f` cells: goboAt. `share`: how
 * much of a window or a blind is open, if that is said; `hole`: a pattern's own.
 */
export function openAt(
  shape: Shape,
  x: number,
  y: number,
  f: number,
  share = 0,
  hole: Hole | null = null,
): number {
  let open = 1;
  let mean = 1;
  if (shape === "outline") {
    if (!hole) return 1;
    const [ax, ay] = [fract(x) - 0.5, fract(y) - 0.5];
    const lets = (dx: number, dy: number) =>
      clamp(0.5 - fromHole(hole.points, ax - dx, ay - dy) / (2 * f));
    open = lets(0, 0);
    if (Math.abs(ax) > 0.5 - f) open += lets(Math.sign(ax), 0);
    if (Math.abs(ay) > 0.5 - f) open += lets(0, Math.sign(ay));
    open = Math.min(open, 1);
    return mix(open, hole.area, smoothstep(0.12, 0.5, f));
  }
  if (shape === "window") {
    const half = share > 0 ? 0.5 - 0.5 * Math.sqrt(share) : BAR;
    const bar = (v: number) => 1 - band(Math.abs(fract(v + 0.5) - 0.5), half, f);
    open = bar(x) * bar(y);
    mean = (1 - 2 * half) ** 2;
  } else if (shape === "blinds") {
    const half = share > 0 ? share / 2 : GAP;
    const e = Math.abs(fract(y) - 0.5);
    open = band(e, half, f) + band(1 - e, half, f);
    mean = 2 * half;
  } else if (shape === "leaves") {
    // (Where they hang when they don't sway: 0.2 of a cell up.)
    const down = y + 0.2;
    const [cx, cy] = [Math.floor(x), Math.floor(down)];
    const bough = boughs(x, y);
    const soft = Math.min(0.06 + f, 0.3);
    let shade = 1;
    for (let k = 0; k < 9; k++) {
      const [ox, oy] = [cx + (k % 3) - 1, cy + Math.floor(k / 3) - 1];
      const h = hash(ox, oy, REPEAT.leaves);
      const [jx, jy] = [fract(h * 17.3), fract(h * 61.7)];
      const r = Math.min((0.16 + 0.34 * jx * jx + 0.05 * Math.sin(h * 40)) * (0.65 + bough), 0.6);
      const d = Math.hypot(
        x - ox - 0.5 - (jy - 0.5) * 0.5 - (h - 0.5) * 0.3,
        down - oy - 0.5 - (jx - 0.5) * 0.5 + (h - 0.5) * 0.3,
      );
      shade *= 1 - (0.55 + 0.45 * jy) * (1 - smoothstep(r - soft, r + soft, d));
    }
    open = 1 - shade;
    mean = LEAVES;
  } else {
    // (Whole numbers of waves to a tile.)
    const a = Math.sin(3 * x + Math.sin(2 * y) * 1.4);
    const b = Math.sin(3 * y + Math.sin(2 * x) * 1.4);
    open = 0.6 + 0.4 * (1 - smoothstep(0, 0.16 + 3 * f, Math.abs(a * b)));
    mean = WATER;
  }
  return mix(open, mean, smoothstep(0.25, 0.8, f));
}

/** A matrix as CSS has it: x' = a x + c y + e, y' = b x + d y + f. */
type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/**
 * How a light lays its pattern's sheet on the page: from px on the sheet to px
 * of the document, and the blur there, in px of the sheet.
 *
 * A point p of the page sees the light through the sheet at q (goboAt): under a
 * sun q = p − step · d, moved along by its height d. Under a lamp at l, h up,
 * q = p + (l − p) · k with k = d / h, so p = (q − l k) / (1 − k): larger by
 * 1 / (1 − k), about the point under the lamp. A bar along the screen's side
 * is as far from every point along it: it enlarges one way only.
 * Null: the sheet hangs above the lamp, and shades nothing.
 *
 * `z`: of what is so high, the same with d and h less that. The blur stays that of
 * six tenths of d at least, as in goboAt.
 */
export function sheetOf(
  light: Light,
  view: { left: number; top: number; width: number; height: number },
  z = 0,
): { at: Matrix; blur: number } | null {
  if (light.type === "ambient" || !light.pattern) return null;
  if (light.pattern.outline && !holeOf(light.pattern)) return null; // (it has no area)
  const hangs = patternDistance(light);
  const d = Math.max(hangs - z, 0);
  const far = Math.max(d, 0.6 * hangs);
  const turn = ((light.pattern.angle ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  if (light.type === "directional") {
    const [x, y] = shadowStep(light);
    return { at: [cos, sin, -sin, cos, x * d, y * d], blur: light.softness * far };
  }
  let lx: number | null = null;
  let ly: number | null = null;
  if (light.type === "overhead") ly = view.top - light.offset;
  else if (light.type === "edge") {
    if (light.side === "left") lx = view.left - light.offset;
    else if (light.side === "right") lx = view.left + view.width + light.offset;
    else if (light.side === "top") ly = view.top - light.offset;
    else ly = view.top + view.height + light.offset;
  } else if ("x" in light && light.type !== "beam") [lx, ly] = [light.x, light.y];
  else return null; // a tube, a beam, the cursor: not here
  if (light.height <= hangs) return null;
  const up = Math.max(light.height - z, 1);
  const k = d / up;
  const by = 1 / (1 - k);
  const [sx, sy] = [lx === null ? 1 : by, ly === null ? 1 : by];
  return {
    at: [sx * cos, sy * sin, -sx * sin, sy * cos, -(lx ?? 0) * k * sx, -(ly ?? 0) * k * sy],
    blur: (Math.max(light.size, 1) * far) / up,
  };
}

/** px of a tile to draw for a cell: soft shapes need few. */
const DOTS = { window: 48, blinds: 48, leaves: 16, water: 24, outline: 72 } as const;

const tiles = new Map<string, string>();
/**
 * A tile of what is kept back, in black, as a picture. `bright`: by night, G·E of the
 * light: half open, a bright one gives the room more than half of what it can.
 */
function tile(pattern: LightPattern, blur: number, bright = 0): string {
  const shape = shapeOf(pattern);
  const [share, hole] = [clamp(pattern.open ?? 0), holeOf(pattern)];
  const f = Math.round(blur * 50) / 50 + 0.01;
  const b = Math.round(bright * 4) / 4;
  const key = `${shape} ${f} ${b} ${share} ${pattern.outline ?? ""}`;
  let made = tiles.get(key);
  if (made !== undefined) return made;
  const cells = REPEAT[shape];
  const h = Math.round(DOTS[shape] * cells);
  const w = shape === "blinds" ? 1 : h;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext?.("2d");
  made = "";
  if (ctx) {
    const image = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const open = openAt(
        shape,
        (((i % w) + 0.5) / w) * cells,
        ((Math.floor(i / w) + 0.5) / h) * cells,
        f,
        share,
        hole,
      );
      const lets = b > 0 ? (1 - Math.exp(-b * open)) / (1 - Math.exp(-b)) : open;
      image.data[4 * i + 3] = Math.round(255 * (1 - lets));
    }
    ctx.putImageData(image, 0, 0);
    made = canvas.toDataURL();
  }
  if (tiles.size > 40) tiles.clear();
  tiles.set(key, made);
  return made;
}

/** The layers' box in the document, px. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The sheet of one light over `area`: the CSS of its element, which starts at
 * the area's corner and is a whole number of tiles from the sheet's own.
 */
export function sheetCss(at: Matrix, side: number, across: number, area: Area): string {
  const [a, b, c, d, e, f] = at;
  const det = a * d - b * c;
  // The area's corners on the sheet.
  const corners = [
    [area.x, area.y],
    [area.x + area.w, area.y],
    [area.x, area.y + area.h],
    [area.x + area.w, area.y + area.h],
  ].map(([x = 0, y = 0]) => [(d * (x - e) - c * (y - f)) / det, (a * (y - f) - b * (x - e)) / det]);
  const xs = corners.map(([x = 0]) => x);
  const ys = corners.map(([, y = 0]) => y);
  const left = Math.floor(Math.min(...xs) / across) * across;
  const top = Math.floor(Math.min(...ys) / side) * side;
  const px = (v: number) => `${Math.round(v * 100) / 100}px`;
  const m = [a, b, c, d].map((v) => Math.round(v * 1e5) / 1e5);
  return (
    `position:absolute;left:0;top:0;transform-origin:0 0;` +
    `width:${px(Math.max(...xs) - left)};height:${px(Math.max(...ys) - top)};` +
    `transform:matrix(${m.join()},${Math.round((e - area.x) * 100) / 100},${Math.round((f - area.y) * 100) / 100}) translate(${px(left)},${px(top)});` +
    `background-size:${px(across)} ${px(side)};`
  );
}

/** Where in a lamp's pool its curve is taken, for all of it: E there. */
const HALF_WAY = 0.5;

/** What is so high, as an outline in the area's px. */
export interface Level {
  z: number;
  path: string;
  /** What stands on it, and casts its shadow there. */
  casts: readonly LampBox[];
  /** What is so high and cut to an outline by CSS: a box each, cut as it is. */
  cuts?: readonly { css: string; x: number; y: number }[];
}
const MOST_LEVELS = 5;
/** How much higher than what it is on something has to be, to catch the pattern elsewhere. */
const LEAST_RISE = 3;

/** The outline of a box that is turned, in px of the area. */
export function turnedPath(b: LampBox, area: { x: number; y: number }): string {
  const [cos, sin] = [Math.cos(b.turn ?? 0), Math.sin(b.turn ?? 0)];
  const [w, h] = [b.halfW, b.halfH];
  const r = Math.min(b.radius ?? 0, w, h);
  const at = (x: number, y: number) =>
    [b.cx - area.x + x * cos - y * sin, b.cy - area.y + x * sin + y * cos]
      .map((v) => Math.round(v * 10) / 10)
      .join(" ");
  // (A round corner is an arc of a circle, however it is turned.)
  const arc = `A${r} ${r} 0 0 1 `;
  return (
    `M${at(r - w, -h)}L${at(w - r, -h)}${arc}${at(w, r - h)}L${at(w, h - r)}${arc}${at(w - r, h)}` +
    `L${at(r - w, h)}${arc}${at(-w, h - r)}L${at(-w, r - h)}${arc}${at(r - w, -h)}z`
  );
}

/**
 * What stands on the page by height, the lowest first, each to be laid over the one
 * before; and at last what lies over it all without being lit, as the page is.
 */
export function levelsOf(
  boxes: readonly LampBox[],
  over: readonly ViewRect[],
  area: Area,
  path: (bar: { x: number; y: number; w: number; h: number; radii: readonly number[] }) => string,
): { page: readonly LampBox[]; levels: Level[]; bars?: readonly LampBox[] } {
  const outline = (
    x: number,
    y: number,
    w: number,
    h: number,
    radii: readonly number[],
    clip?: readonly number[],
  ) => {
    const [l = x, t = y, r = x + w, b = y + h] = clip ?? [];
    const [x0, y0] = [Math.max(x, l, 0), Math.max(y, t, 0)];
    const [x1, y1] = [Math.min(x + w, r, area.w), Math.min(y + h, b, area.h)];
    if (x1 - x0 < 1 || y1 - y0 < 1) return "";
    const whole = x1 - x0 > w - 0.5 && y1 - y0 > h - 0.5;
    return path({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, radii: whole ? radii : [0, 0, 0, 0] });
  };
  const seen = boxes.flatMap((b): { z: number; path: string; cut?: string; box: LampBox }[] => {
    // (The shadows are kept off a header by the sheet that stays with it: BARS.)
    if (b.z - b.receiverZ < LEAST_RISE || b.bar !== undefined || (b.shows ?? 1) < 0.5) return [];
    if (b.cut) return b.clip ? [] : [{ z: b.z, path: "", cut: b.cut, box: b }];
    // (One that is turned, and cut by its list: neither its box nor its outline is what shows.)
    if (b.turn) {
      const far = Math.hypot(b.halfW, b.halfH);
      const [l = -Infinity, t = -Infinity, right = Infinity, low = Infinity] = b.clip ?? [];
      const whole = b.cx - far >= l && b.cy - far >= t && b.cx + far <= right && b.cy + far <= low;
      return whole ? [{ z: b.z, path: turnedPath(b, area), box: b }] : [];
    }
    const r = b.radius ?? 0;
    const d = outline(
      b.cx - b.halfW - area.x,
      b.cy - b.halfH - area.y,
      2 * b.halfW,
      2 * b.halfH,
      b.radii ?? [r, r, r, r],
      b.clip?.map((v, i) => v - (i % 2 ? area.y : area.x)),
    );
    return d ? [{ z: b.z, path: d, box: b }] : [];
  });
  // (On a page of many heights, some alike are one.)
  const top = Math.max(...seen.map((s) => s.z), 0);
  const many = new Set(seen.map((s) => Math.round(s.z))).size > MOST_LEVELS;
  const step = many ? top / MOST_LEVELS : 1;
  const levels = new Map<number, string>();
  const cutAt = new Map<number, { css: string; x: number; y: number }[]>();
  const levelOf = (z: number) => Math.max(Math.round(z / step), 1);
  for (const { z, path: d, cut, box: b } of seen) {
    const at = levelOf(z);
    levels.set(at, (levels.get(at) ?? "") + d);
    if (!cut) continue;
    const [x, y] = [b.cx - b.halfW - area.x, b.cy - b.halfH - area.y].map(
      (v) => Math.round(v * 10) / 10,
    ) as [number, number];
    const css = `position:absolute;left:${x}px;top:${y}px;width:${2 * b.halfW}px;height:${2 * b.halfH}px;${cut};background:#fff`;
    cutAt.set(at, [...(cutAt.get(at) ?? []), { css, x, y }]);
  }
  // (On the highest level that isn't over what it rests on.)
  const heights = [0, ...levels.keys()].sort((a, b) => a - b);
  const on = (b: LampBox) =>
    Math.max(...heights.filter((h) => h * step <= Math.max(b.receiverZ, 0) + step / 2));
  const all = boxes.filter((b) => b.z !== b.receiverZ && b.opacity > 0);
  const casts = all.filter((b) => b.bar === undefined);
  // What stands on a card casts on what is under that, too: a shadow that leaves the card
  // goes on there, further off (`shadowsOf` drops those that don't).
  const down: OnCard[] = casts.flatMap((b) => {
    const on = b.receiverZ > 0 && b.z > b.receiverZ && !b.turn && groundOf(b, boxes);
    return on ? [{ ...b, on }] : [];
  });
  const below = (at: number) =>
    down.filter((b) => on(b) > at).map((b) => ({ ...b, receiverZ: at * step }));
  // And what stands over a card without being in it (a tooltip) casts on that.
  const above = (at: number): OnCard[] => {
    const those = boxes.length > MOST_PAIRS ? [] : seen.filter((s) => levelOf(s.z) === at);
    return those.length
      ? casts.flatMap((b) =>
          on(b) < at && b.z > at * step + LEAST_RISE && those.some((s) => near(b, s.box, OVER_BY))
            ? [{ ...b, receiverZ: at * step }]
            : [],
        )
      : [];
  };
  const out: Level[] = [...levels]
    .sort(([a], [b]) => a - b)
    .map(([at, path]) => ({
      z: at * step,
      path,
      casts: [...below(at), ...above(at), ...casts.filter((b) => on(b) === at)],
      cuts: cutAt.get(at) ?? [],
    }));
  const cover = over
    .map((r) => {
      const all = r.radius ?? 0;
      return outline(r.x, r.y, r.w, r.h, r.radii ?? [all, all, all, all], r.clip);
    })
    .join("");
  if (out.length && cover) out.push({ z: 0, path: cover, casts: [] });
  return {
    page: [...below(0), ...casts.filter((b) => on(b) === 0)],
    levels: out,
    // (Over all of the sheets, once: in one that is cut to the cards it was painted anew
    // at each step of a scroll, and that took half as long again.)
    bars: all.filter((b) => b.bar !== undefined),
  };
}

/** With more boxes than this a page's aren't looked at in pairs, for the sake of time. */
const MOST_PAIRS = 200;
/** How far over the edge of a higher thing its shadow may fall on a lower one beside it, px. */
const OVER_BY = 40;
/** Whether two boxes lie over each other, or are no further apart than that. */
const near = (a: Pick<LampBox, "cx" | "cy" | "halfW" | "halfH">, b: LampBox, by = 0) =>
  Math.abs(a.cx - b.cx) < a.halfW + b.halfW + by && Math.abs(a.cy - b.cy) < a.halfH + b.halfH + by;
/** Whether a box is in another. */
const isIn = (a: LampBox, b: LampBox) =>
  Math.abs(a.cx - b.cx) <= b.halfW - a.halfW + 0.5 &&
  Math.abs(a.cy - b.cy) <= b.halfH - a.halfH + 0.5;

/** Something that stands on a card, `on`. */
type OnCard = LampBox & { on?: LampBox };

/** The card that a box stands on: the smallest one there that is as high as what it rests on. */
function groundOf(b: LampBox, boxes: readonly LampBox[]): LampBox | undefined {
  let best: LampBox | undefined;
  for (const o of boxes)
    if (
      o !== b &&
      Math.abs(o.z - b.receiverZ) < 0.5 &&
      Math.abs(b.cx - o.cx) < o.halfW &&
      Math.abs(b.cy - o.cy) < o.halfH &&
      !(best && best.halfW * best.halfH <= o.halfW * o.halfH)
    )
      best = o;
  return best;
}
/** Whether a shadow reaches past a card, by more than its faint edge. */
const leaves = (
  s: { cx: number; cy: number; halfW: number; halfH: number; sigma: number },
  on: LampBox,
) =>
  Math.abs(s.cx - on.cx) + s.halfW + s.sigma > on.halfW + 0.5 ||
  Math.abs(s.cy - on.cy) + s.halfH + s.sigma > on.halfH + 0.5;

/**
 * Marks what casts a shadow past the edge of the card it stands on, by one of these lamps,
 * and that card with it (LampBox.leaves). As a `box-shadow` each lay over the other: a
 * lamp is only missing once. And what would cast on something beside it that is as high: a
 * `box-shadow` falls on all that comes before it in the page.
 */
export function markLeaving(
  boxes: readonly LampBox[],
  lamps: readonly Light[],
  footOf: Casting["footOf"],
): void {
  for (const b of boxes) b.leaves = false;
  const pairs = boxes.length <= MOST_PAIRS;
  for (const b of lamps.length ? boxes : []) {
    if (!(b.receiverZ >= 0 && b.z > b.receiverZ && b.opacity > 0) || b.turn) continue;
    const card = b.receiverZ > 0 ? groundOf(b, boxes) : undefined;
    if (!pairs && !card) continue;
    const past = lamps.some((l) => {
      const foot = footOf(l, b);
      const cast = foot && pointShadow(foot, { ...b, radius: 0 }, b.z, b.receiverZ);
      if (!cast) return false;
      if (card && !card.turn && leaves(cast, card)) return true;
      return (
        pairs &&
        boxes.some(
          (o) =>
            o !== b &&
            o.z > b.receiverZ + LEAST_RISE &&
            near(cast, o) &&
            !(o.z > b.z && isIn(o, b)),
        )
      );
    });
    if (!past) continue;
    b.leaves = true;
    let on = card;
    for (let i = 0; on && i < 8; i++) {
      on.leaves = true;
      on = on.receiverZ > 0 ? groundOf(on, boxes) : undefined;
    }
  }
}

/** A box in a layer, and what is in it. */
interface Part {
  css: string;
  inside?: Part[];
}

/** The place of a part of the layers whose corner is at (left, top) in what they are in. */
const inPage = (c: Area, left: number, top: number) =>
  `position:absolute;left:${Math.round((left + c.x) * 10) / 10}px;top:${Math.round((top + c.y) * 10) / 10}px;width:${c.w}px;height:${c.h}px;`;
/** `parts`, which are in px of all of the layers, in that part. */
const whole = (crop: Area | undefined, css: string, parts: Part[]): Part[] =>
  crop || css
    ? [
        {
          css: `position:absolute;left:${-(crop?.x ?? 0)}px;top:${-(crop?.y ?? 0)}px;right:0;bottom:0;${css}`,
          inside: parts,
        },
      ]
    : parts;

/**
 * A level's own sheets over those below it, with what falls on it `inside`: its boxes in
 * one, and one for each cut-out. (A path of nothing would be no cut at all.)
 */
const sheetsOf = ({ path, cuts = [] }: Level, inside: Part[]): Part[] => [
  ...(path
    ? [{ css: `position:absolute;inset:0;clip-path:path("${path}");background:#fff`, inside }]
    : []),
  ...cuts.map(({ css, x, y }) => ({
    css,
    inside: inside.length
      ? [{ css: `position:absolute;left:${-x}px;top:${-y}px;width:9999px;height:9999px`, inside }]
      : [],
  })),
];

/** Makes `el` hold `parts`. (Only what is new is written: one card that moves is one shadow.) */
function fill(el: Element, parts: readonly Part[]) {
  while (el.children.length > parts.length) el.lastChild?.remove();
  parts.forEach(({ css, inside = [] }, i) => {
    const box = (el.children[i] ?? el.appendChild(document.createElement("div"))) as Drawn;
    if (box.was !== css) box.style.cssText = box.was = css;
    fill(box, inside);
  });
}
type Drawn = HTMLElement & { was?: string };

/**
 * The shadows of `casts` by one light: what they keep of it. `ink`: the light's shadow
 * colour, for a day; black by night. Coloured glass is multiplied with the page in its
 * own colour by day, as in the shaders: white where it keeps nothing back.
 */
function shadowsOf(
  light: Light,
  casts: readonly OnCard[],
  area: Area,
  footOf: Casting["footOf"],
  ink?: readonly number[],
  /** How dark each is, of what all of them are. */
  share: (b: LampBox) => number = () => 1,
) {
  const px = (v: number) => `${Math.round(v * 10) / 10}px`;
  return casts.flatMap((b): Part[] => {
    const hole = b.z < b.receiverZ;
    const [low, high] = hole ? [b.z, b.receiverZ] : [b.receiverZ, b.z];
    const foot = footOf(light, b);
    const cast =
      light.type === "directional"
        ? {
            ...b,
            cx: b.cx + shadowStep(light)[0] * (high - low),
            cy: b.cy + shadowStep(light)[1] * (high - low),
            sigma: Math.max((high - low) * light.softness, 0.5),
          }
        : foot && pointShadow(foot, { ...b, radius: 0 }, high, low);
    if (!cast || (b.on && !leaves(cast, b.on))) return [];
    const spread = Math.max(Math.min(cast.halfW - b.halfW, cast.halfH - b.halfH), 0);
    // (The browser turns the shadow of a turned box with it, and light doesn't turn.)
    const [cos, sin] = [Math.cos(b.turn ?? 0), Math.sin(b.turn ?? 0)];
    const [dx, dy] = [cast.cx - b.cx, cast.cy - b.cy];
    const radii = (b.radii ?? [b.radius ?? 0]).map(px).join(" ");
    const [l, t, r, d] = b.clip ?? [];
    const [x, y] = [b.cx - b.halfW, b.cy - b.halfH];
    // (Only where its list shows it.)
    const cut =
      l === undefined || t === undefined || r === undefined || d === undefined
        ? ""
        : `clip-path:inset(${px(t - y)} ${px(x + 2 * b.halfW - r)} ${px(y + 2 * b.halfH - d)} ${px(l - x)});`;
    const css =
      `${b.bar === undefined ? `position:absolute;left:${px(x - area.x)};top:${px(y - area.y)}` : `position:fixed;left:0;top:0;translate:var(${BARS}-${b.bar},-9999px)`};width:${px(2 * b.halfW)};height:${px(2 * b.halfH)};border-radius:${radii};${cut}` +
      `${b.turn ? `transform:rotate(${Math.round(b.turn * 1e4) / 1e4}rad);` : ""}` +
      `box-shadow:${hole ? "inset " : ""}${px(dx * cos + dy * sin)} ${px(dy * cos - dx * sin)} ${px(2 * cast.sigma)} ${px(hole ? -spread : spread)} rgb(${ink ? ink.map((v, i) => Math.round(mix(255, v, (!hole && b.tint?.weight[i]) || 1))).join(" ") : "0 0 0"} / ${hole ? 1 : Math.round(b.opacity * (b.shows ?? 1) * share(b) * 100) / 100})`;
    return [{ css }];
  });
}

/**
 * How much of the page's light a spotlight or a beam is, which the shade beside it takes
 * (poolLayer in css-renderer.ts): its share of the direct light, wherever that ends.
 */
export function besideCone(light: Light, lights: readonly Light[]): number {
  const weight = (l: Light) =>
    l.type === "ambient" ? 0 : 1 / (1 - clamp(l.strength, 0, 0.95)) - 1;
  return weight(light) / lights.reduce((all, l) => all + weight(l), 1);
}

/**
 * How white a cone's layer is where E of its light lands, over what it lacks there. The
 * page beside it is dimmed already, by 1 − s (1 − E), and all that is missing, of what
 * lets `o` through, is s (1 − E·o). So this layer has to take the rest:
 *
 *   (1 − s (1 − E·o)) / (1 − s (1 − E)) = 1 − s · E / (1 − s + s E) · (1 − o),
 *
 * s · (1 − white) (1 − o) off. With E alone there the edge of the cone was a pale ring.
 */
export const coneWhite = (e: number, s: number) => 1 - e / (1 - s + s * e || 1);

/** The part of the layers where a picture of a light is, and that picture from its corner. */
interface Crop extends Area {
  image: string;
}

/**
 * A cone's picture is a part of the layers, which reach past the screen on every side:
 * nothing shows out of it, and the browser mixes each px of a layer with the page at each
 * step of a scroll. Undefined if it isn't one picture.
 */
export function cropTo(image: string | undefined, area: Area): Crop | undefined {
  const [all, url = "", ...at] =
    /^(url\("[^"]*"\)) (-?[\d.]+)px (-?[\d.]+)px \/ ([\d.]+)px ([\d.]+)px no-repeat$/.exec(
      image ?? "",
    ) ?? [];
  if (!all) return undefined;
  const [x = 0, y = 0, w = 0, h = 0] = at.map(Number);
  const [l, t] = [Math.max(Math.ceil(x), 0), Math.max(Math.ceil(y), 0)];
  const [r, b] = [Math.min(Math.floor(x + w), area.w), Math.min(Math.floor(y + h), area.h)];
  if (r <= l || b <= t) return undefined;
  const px = (v: number) => `${Math.round(v * 100) / 100}px`;
  const from = `${px(x - l)} ${px(y - t)} / ${px(w)} ${px(h)}`;
  return { x: l, y: t, w: r - l, h: b - t, image: `${url} ${from} no-repeat` };
}
const CUT = "clip-path:inset(0);";
const NO_HEIGHTS: ReturnType<typeof levelsOf> = { page: [], levels: [] };
/** The outlines of what stays, on the screen (css-bars.ts). */
const BARS = "--penumbra-bars";

/**
 * What a light doesn't reach, in white, towards its radius (falloff in light.ts). Over the
 * shadows in a layer that is multiplied with the page, white of 1 − E leaves E of them: as
 * a mask of E would, but a masked layer that changes takes the browser half as long again.
 */
const REACH = `radial-gradient(closest-side,${Array.from({ length: 11 }, (_, i) => {
  const t = 1 - (i / 10) ** 2;
  return `rgb(255 255 255 / ${Math.round((1 - t * t) * 1000) / 1000})`;
}).join()})`;

const MARK = "data-penumbra-pattern";

/** By night: what a light gives through its pattern, as backgrounds (gatedLight in css-room.ts). */
export interface Gate {
  /** The night's layer, and what of the light is screened over its dark. */
  night: HTMLElement;
  room(light: Light): string;
  /** How bright the room is where the light doesn't reach. */
  floor: number;
  /** NIGHT_GAIN of the shaders. */
  gain: number;
  /** How much of the same is added to a dark page (0 on a light one), and the mask of that. */
  added(light: Light): number;
  mask(light: Light): string;
}

/** Which lights cast their shadows in a layer of their own, and from where. */
export interface Casting {
  /**
   * 1: all of them, by day and by night; 2: only what they have of the day, and only
   * of `box`es so wide that the light isn't about the same all round them; 3: a low sun,
   * whose shadows would reach the next card, on top of that; 4: only a lamp's
   * of `box`es whose shadows would lie over each other (markLeaving).
   */
  casts(light: Light, box?: LampBox): number;
  /** How dark its full shadow is among the others that shine everywhere. */
  shade(light: Light): number;
  /** The same of one box's by now, if by day it is `day`. */
  dark(light: Light, box: LampBox, day: number): number;
  /** How bright the room is by now in its light: 1 by day. */
  room(light: Light): number;
  /** Whether something stays while the page scrolls (css-bars.ts): it has none of the shadows on it. */
  bars: boolean;
  /** Where the layers' box begins on the page, px. */
  left: number;
  footOf(
    light: Light,
    box: LampBox,
  ): { lx: number; ly: number; height: number; size: number } | null;
}

/** `box`: where the fallback's layers go. */
export function createCssPatterns(box: HTMLElement) {
  const drawn: { outer: HTMLElement; css: string; host: HTMLElement }[] = [];
  const style = document.createElement("style");
  // (Under the night, and out of the way of print and forced colours.)
  style.textContent = `[${MARK}] { overflow: hidden; pointer-events: none; }
@media print, (forced-colors: active) { [${MARK}] { display: none; } }`;
  return {
    /** Whether a light's pattern falls on the page. */
    levelsOf,
    markLeaving,
    coneWhite,
    throws: (light: Light, view = { left: 0, top: 0, width: 0, height: 0 }) =>
      !!sheetOf(light, view),
    /**
     * Lays every light's pattern over `area`, whose CSS is `place`. `poolOf`:
     * where a lamp's light lands in it, as a mask, or with a `cone` that takes so much off
     * the page beside it (`white`), in white where it doesn't (coneWhite);
     * none for a sun. `page`: how
     * dark the page is, 0..1: light text there stays light in the pattern's gaps.
     */
    paint(
      lights: readonly Light[],
      area: Area,
      place: string,
      view: { left: number; top: number; width: number; height: number },
      night: number,
      zIndex: number,
      poolOf: (light: Light, white: number | false) => string | undefined,
      page = 0,
      gate?: Gate,
      /** What is on the page by height; asked for only if a light needs it. */
      heights: () => ReturnType<typeof levelsOf> = () => ({ page: [], levels: [] }),
      casting?: Casting,
    ) {
      let read: ReturnType<typeof levelsOf> | undefined;
      // What stays while the page scrolls is over the shadows on it: in a sheet that stays
      // too, white where it is (css-bars.ts keeps that up).
      const window: Part[] = casting?.bars
        ? [{ css: `position:fixed;inset:0;background:#fff;clip-path:var(${BARS},inset(50%))` }]
        : [];
      const next = lights.flatMap((light) => {
        const kind = casting?.casts(light);
        if ((kind === 3 || kind === 4) && casting) return fromLow(light, casting, page);
        if (kind === 2 && casting) return withinReach(light, casting, night, page);
        const sheet = sheetOf(light, view);
        const casts = !!kind;
        const cone = casts && /spot|beam/.test(light.type);
        if (light.type === "ambient" || !(sheet || casts)) return [];
        read ??= heights();
        // (A header that stays catches the pattern as the page does.)
        const { page: onPage, levels, bars = [] } = casting?.bars && sheet ? NO_HEIGHTS : read;
        const pattern = light.pattern ?? { shape: "blinds" };
        const shape = shapeOf(pattern);
        const cell = cellOf(pattern);
        const side = cell * REPEAT[shape];
        // A shadow, as dark as the light's others are; at night its closed
        // parts are as dark as the room.
        // (By day the other lights fill a weak one's shadow more than a strong
        // one's: fitted to what the engine draws at 0.3, 0.55 and 0.9.)
        const s = clamp(light.strength);
        // (On a dark page no shadow takes more than 1 − DARK_KEEPS by day; by night
        // fitted to what the engine draws at night 0.7.)
        // (In a cone: as dark as the page beside it, which misses the same light.)
        const full = besideCone(light, lights);
        const day = Math.min(full, mix(1, 1 - DARK_KEEPS, page));
        // (As the night falls the room is k = room − (1 − n)(1 − k_day), nightShade: taken
        // off here by a share of the room, so by as much more as that is darker.)
        const dark = gate
          ? Math.min((mix(day, full, night) * (1 - night)) / gate.floor, 1)
          : mix(day, mix(0.85, 0.61, page), clamp(night));
        // By day a lamp without a radius reaches everywhere, and so does this.
        const pool =
          light.type === "directional" || (!cone && light.radius === 0 && night < 0.5)
            ? undefined
            : poolOf(light, cone && Math.round(dark * 20) / 20);
        const ink = (parseColor(light.shadowColor) ?? [0, 0, 0]).map((v) => Math.round(v * 255));
        // The tile is the mask of the sheet, which is in `color`: the shadow's. Over it
        // what is higher, each on white: all of it is multiplied with what is under it, so
        // that hides the shadows on what is lower.
        const sheets = (color: string, bright?: number) => {
          const at = (z: number, on: readonly LampBox[]) => {
            const shadows =
              casting && casts
                ? shadowsOf(light, on, area, casting.footOf, bright === undefined ? ink : undefined)
                : [];
            if (!sheet) return shadows;
            const own = sheetOf(light, view, z) ?? sheet;
            const css = sheetCss(own.at, side, shape === "blinds" ? 64 : side, area);
            const image = tile(pattern, own.blur / cell, bright);
            const tiled = `${css.replace("background-size", "mask-size")}mask-image:url("${image}");background:${color}`;
            return [{ css: tiled }, ...shadows];
          };
          return [
            ...at(0, onPage),
            ...levels.flatMap((l) => sheetsOf(l, at(l.z, l.casts))),
            ...(casting && bars.length
              ? shadowsOf(light, bars, area, casting.footOf, bright === undefined ? ink : undefined)
              : []),
            ...window,
          ];
        };
        const out: { host: HTMLElement; outer: string; parts: Part[] }[] = [];
        // (A cone's is the white of what it doesn't reach, over its shadows: REACH.)
        const crop = cropTo(cone ? pool : undefined, area);
        if ((cone ? crop : sheet) && dark > 0.005) {
          const mask = cone ? undefined : pool;
          out.push({
            host: box,
            outer: `${crop ? inPage(crop, area.x - (casting?.left ?? 0), area.y) : place}z-index:${zIndex};opacity:${Math.round(dark * 100) / 100};${mask ? `mask${mask.startsWith("url(") ? "" : "-image"}:${mask};` : ""}${levels.length || cone ? "mix-blend-mode:multiply;" : ""}${casting?.bars && cone ? CUT : ""}`,
            parts: [
              ...whole(crop, "", sheets(`rgb(${ink.join(" ")})`)),
              ...(crop ? [{ css: `position:absolute;inset:0;background:${crop.image}` }] : []),
            ],
          });
        }
        if (gate) {
          const screened = "mix-blend-mode:screen;background:";
          const bright =
            gate.gain * light.intensity * (light.type === "directional" ? 1 : HALF_WAY);
          const room = gate.room(light);
          const own = cropTo(cone ? room : undefined, area);
          // (On black: white multiplied with nothing would be white. Screened, that adds nothing.)
          const lit = `${own?.image ?? room},#000`;
          const closed = sheets("#000", bright);
          const times = "mix-blend-mode:multiply;";
          out.push({
            host: gate.night,
            // (Cut to its box: that goes for the white that stays with the screen as well, and
            // out of the light's picture there is no black under that.)
            outer: `${own ? inPage(own, 0, 0) : "position:absolute;inset:0;"}${CUT}${screened}${lit};`,
            parts: whole(own, times, closed),
          });
          const added = gate.added(light);
          // (Its strength is an opacity: as a night falls, that is all that changes.)
          if (added > 0.002) {
            const mask = gate.mask(light);
            // (That mask is as large as the area.)
            const its = mask ? undefined : own;
            out.push({
              host: box,
              outer: `${its ? inPage(its, area.x - (casting?.left ?? 0), area.y) : place}z-index:${zIndex + 1};opacity:${Math.round(added * 1000) / 1000};${CUT}${screened}${its?.image ?? room},#000;${mask}`,
              parts: whole(its, times, closed),
            });
          }
        }
        return out;
      });
      /**
       * The day's shadows of a lamp that shines only so far (the cursor): in a layer as large
       * as its light, with that as the mask, so it moves with the pointer without being cut
       * anew. A box-shadow has one darkness: a wide card had a dark ring all round it, far
       * from the light, or too little next to it.
       */
      function withinReach(light: Light, casting: Casting, night: number, page: number) {
        // (Any box will do: a lamp and the cursor light all of them from one point.)
        const foot = casting.footOf(light, { cx: 0, cy: 0 } as LampBox);
        const dark =
          (Math.min(casting.shade(light), mix(1, 1 - DARK_KEEPS, page)) * (1 - night)) /
          casting.room(light);
        if (!foot || light.type === "ambient" || light.type === "directional" || dark < 0.005)
          return [];
        const r = light.radius;
        read ??= heights();
        const { page: onPage, levels, bars = [] } = read;
        const near = (b: LampBox) =>
          casting.casts(light, b) === 2 &&
          Math.hypot(
            Math.max(Math.abs(b.cx - foot.lx) - b.halfW, 0),
            Math.max(Math.abs(b.cy - foot.ly) - b.halfH, 0),
          ) < r;
        const ink = (parseColor(light.shadowColor) ?? [0, 0, 0]).map((v) => Math.round(v * 255));
        const on = (casts: readonly LampBox[]) =>
          shadowsOf(light, casts.filter(near), area, casting.footOf, ink);
        if (![onPage, bars, ...levels.map((l) => l.casts)].some((all) => all.some(near))) return [];
        const [x, y] = [Math.round(foot.lx - r), Math.round(foot.ly - r)];
        return [
          {
            host: box,
            outer:
              `position:absolute;left:${x - Math.round(casting.left)}px;top:${y}px;width:${2 * r}px;height:${2 * r}px;z-index:${zIndex};` +
              `opacity:${Math.round(dark * 100) / 100};mix-blend-mode:multiply;${casting.bars ? CUT : ""}`,
            parts: [
              {
                css: `position:absolute;left:${area.x - x}px;top:${area.y - y}px;width:${area.w}px;height:${area.h}px`,
                inside: [
                  ...on(onPage),
                  ...levels.flatMap((l) => sheetsOf(l, on(l.casts))),
                  ...on(bars),
                  ...window,
                ],
              },
              { css: `position:absolute;inset:0;background:${REACH}` },
            ],
          },
        ];
      }
      /** A low sun's shadows: as dark as a `box-shadow` would be, and each on its own height. */
      function fromLow(light: Light, casting: Casting, page: number) {
        read ??= heights();
        const lamp = light.type !== "directional";
        const day = Math.min(casting.shade(light), mix(1, 1 - DARK_KEEPS, page));
        // (By night each has a darkness of its own: the layer's is the darkest one's.)
        const darks = new Map<LampBox, number>();
        const darkOf = (b: LampBox) => {
          const d = darks.get(b) ?? casting.dark(light, b, day);
          darks.set(b, d);
          return d;
        };
        const all = [read.page, ...read.levels.map((l) => l.casts)]
          .flat()
          .filter((b) => lamp && casting.casts(light, b) === 4);
        const dark = lamp && night > 0 ? Math.max(...all.map(darkOf), 0) : day;
        if (dark < 0.005) return [];
        const ink = (parseColor(light.shadowColor) ?? [0, 0, 0]).map((v) => Math.round(v * 255));
        const on = (casts: readonly LampBox[]) =>
          shadowsOf(
            light,
            casts.filter((b) => !lamp || casting.casts(light, b) === 4),
            area,
            casting.footOf,
            ink,
            lamp && night > 0 ? (b) => darkOf(b) / dark : undefined,
          );
        return [
          {
            host: box,
            outer: `${place}z-index:${zIndex};opacity:${Math.round(dark * 100) / 100};mix-blend-mode:multiply;`,
            parts: [
              ...on(read.page),
              ...read.levels.flatMap((l) => sheetsOf(l, on(l.casts))),
              ...window,
            ],
          },
        ];
      }
      while (drawn.length > next.length) drawn.pop()?.outer.remove();
      if (next.length && !style.isConnected) document.head.append(style);
      next.forEach((css, i) => {
        let d = drawn[i];
        if (!d) {
          const outer = document.createElement("div");
          outer.setAttribute(MARK, "");
          d = { outer, css: "", host: css.host };
          drawn.push(d);
        }
        if (d.host !== css.host || !d.outer.isConnected) css.host.append(d.outer);
        d.host = css.host;
        if (d.css !== css.outer) d.outer.style.cssText = d.css = css.outer;
        fill(d.outer, css.parts);
      });
    },
    destroy() {
      for (const { outer } of drawn) outer.remove();
      style.remove();
    },
  };
}
