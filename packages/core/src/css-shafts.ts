/**
 * The dark shafts behind what stands in hazy light, without WebGPU: loaded with the
 * haze (css-glare.ts).
 *
 * As in shaders/haze.wgsl: a point's air is as bright as the share of the way to the lamp
 * that is clear, what is near the point counting for more: e^(−2t), t from 0 at the
 * point to 1 at the lamp (or 700 px towards it). The shader marches along that way in 16
 * steps. Here a box is on it from t₀ to t₁, and between those the weights add up to
 *
 *   ∫ e^(−2t) dt from t₀ to t₁, of all of it  =  (e^(−2t₀) − e^(−2t₁)) / (1 − e^(−2)),
 *
 * so each box takes one step. It blocks as much as it rises over the surface the point
 * is on, all of the light from 40 px up.
 *
 * Air changes slowly from px to px, so a point every 12 px does: a small picture, which
 * the browser stretches, as the mask of that lamp's air.
 */
import type { LampBox } from "./css-renderer.ts";

/** SHAFT_HEIGHT, SHAFT_LENGTH and SHAFT_FADE in haze.wgsl. */
const HEIGHT = 40;
const LENGTH = 700;
const FADE = 2;
/** Px from one point of the picture to the next, and how many points there may be. */
const CELL = 12;
const MOST = 30_000;

/** Of the way from a point to the lamp, what lies between t₀ and t₁: 0..1. */
export const shareOf = (t0: number, t1: number) =>
  (Math.exp(-FADE * t0) - Math.exp(-FADE * t1)) / (1 - Math.exp(-FADE));

/** Where the way from (px, py) by (dx, dy) is in a box round (0, 0), as shares of it; null if nowhere. */
export function passes(
  px: number,
  py: number,
  dx: number,
  dy: number,
  halfW: number,
  halfH: number,
): readonly [number, number] | null {
  let [t0, t1] = [0, 1];
  for (const [p, d, half] of [
    [px, dx, halfW],
    [py, dy, halfH],
  ] as const) {
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(p) >= half) return null;
      continue;
    }
    const [a, b] = [(-half - p) / d, (half - p) / d];
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  return t1 > t0 ? [t0, t1] : null;
}

/** Whether a point is on a box, and not in one of its round corners. */
function within(b: LampBox, x: number, y: number): boolean {
  const r = b.radius ?? 0;
  const past = [Math.abs(x - b.cx) - b.halfW + r, Math.abs(y - b.cy) - b.halfH + r];
  return !(r > 0) || Math.hypot(...past.map((v) => Math.max(v, 0))) <= r;
}

export interface Shafts {
  cols: number;
  rows: number;
  /** How much of the air's light is left at each point, 0..1, row by row. */
  clear: Float32Array;
}

/** What `boxes` leave of the air of a lamp at (lx, ly), over `area`; null if that is all of it. */
export function shaftsOf(
  lx: number,
  ly: number,
  boxes: readonly LampBox[],
  area: { x: number; y: number; w: number; h: number },
  /** For a lamp that is long: what of it lights a point. */
  nearest?: (x: number, y: number) => { lx: number; ly: number } | null,
  least = CELL,
): Shafts | null {
  const cell = Math.max(least, Math.sqrt((area.w * area.h) / MOST));
  const [cols, rows] = [Math.ceil(area.w / cell), Math.ceil(area.h / cell)];
  const [stepX, stepY] = [area.w / cols, area.h / rows];
  const inside = (b: LampBox) =>
    b.z >= 1 &&
    b.opacity > 0 &&
    b.cx + b.halfW > area.x - LENGTH &&
    b.cx - b.halfW < area.x + area.w + LENGTH &&
    b.cy + b.halfH > area.y - LENGTH &&
    b.cy - b.halfH < area.y + area.h + LENGTH;
  const standing = boxes.filter(inside);
  if (!standing.length) return null;
  // How high the surface at each point is: that of the highest box there.
  const top = new Float32Array(cols * rows);
  const index = (v: number, step: number, most: number) =>
    Math.min(Math.max(Math.round(v / step), 0), most);
  for (const b of standing) {
    if (b.turn) continue;
    const [i0, i1] = [
      index(b.cx - b.halfW - area.x, stepX, cols),
      index(b.cx + b.halfW - area.x, stepX, cols),
    ];
    const [j0, j1] = [
      index(b.cy - b.halfH - area.y, stepY, rows),
      index(b.cy + b.halfH - area.y, stepY, rows),
    ];
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++)
        if (within(b, area.x + (i + 0.5) * stepX, area.y + (j + 0.5) * stepY))
          top[j * cols + i] = Math.max(top[j * cols + i] ?? 0, b.z);
  }
  const clear = new Float32Array(cols * rows).fill(1);
  let some = false;
  for (const b of standing) {
    const [cos, sin] = [Math.cos(b.turn ?? 0), Math.sin(b.turn ?? 0)];
    // Behind it, seen from the lamp, and no further than LENGTH: only those points.
    const near = [b.cx - b.halfW, b.cx + b.halfW, b.cy - b.halfH, b.cy + b.halfH] as const;
    // (Round corners take some of a box: a circle blocks as a square of its area does.)
    const less = 0.11 * (b.radius ?? 0);
    const [halfW, halfH] = [b.halfW - less, b.halfH - less];
    const wide = b.turn ? Math.hypot(b.halfW, b.halfH) : 0;
    const from = (low: number, lamp: number) =>
      !nearest && lamp < low - wide ? low - wide : low - wide - LENGTH;
    const to = (high: number, lamp: number) =>
      !nearest && lamp > high + wide ? high + wide : high + wide + LENGTH;
    const i0 = index(from(near[0], lx) - area.x, stepX, cols);
    const i1 = index(to(near[1], lx) - area.x, stepX, cols);
    const j0 = index(from(near[2], ly) - area.y, stepY, rows);
    const j1 = index(to(near[3], ly) - area.y, stepY, rows);
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const at = j * cols + i;
        const rise = b.z - (top[at] ?? 0);
        if (rise <= 0) continue;
        const [x, y] = [area.x + (i + 0.5) * stepX, area.y + (j + 0.5) * stepY];
        const foot = nearest?.(x, y) ?? { lx, ly };
        let [dx, dy] = [foot.lx - x, foot.ly - y];
        const far = Math.hypot(dx, dy);
        if (far > LENGTH) {
          dx *= LENGTH / far;
          dy *= LENGTH / far;
        }
        const [ox, oy] = [x - b.cx, y - b.cy];
        const way = b.turn
          ? passes(
              ox * cos + oy * sin,
              oy * cos - ox * sin,
              dx * cos + dy * sin,
              dy * cos - dx * sin,
              halfW,
              halfH,
            )
          : passes(ox, oy, dx, dy, halfW, halfH);
        if (!way) continue;
        const block = b.opacity * Math.min(rise / HEIGHT, 1) * shareOf(way[0], way[1]);
        clear[at] = Math.max((clear[at] ?? 1) - block, 0);
        some = true;
      }
  }
  return some ? { cols, rows, clear } : null;
}

/** That as a picture for a mask; "" where there is no canvas. */
export function shaftImage({ cols, rows, clear }: Shafts): string {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [cols, rows];
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(cols, rows);
  clear.forEach((v, i) => {
    image.data[4 * i + 3] = Math.round(255 * v);
  });
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
