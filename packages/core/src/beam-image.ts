// Beams without WebGPU: the light a beam lands on the page, as an image for
// a CSS background or mask. CSS gradients can't fade a wedge's edges more
// the further they run, or follow an outline, so the light is worked out on
// a coarse grid with the same function the shader is checked against
// (beamField) and the browser smooths it back up. The image is of the shape
// alone: moving the light only moves the picture.
import { BEAM_KIND, BEAM_SOFT, beamField, beamShape } from "./beam.ts";

export { beamPoint, beamReach } from "./beam.ts";

import { aimOf, type BeamLight, falloff, type SpotLight, spotReach } from "./light.ts";
import { lampPool } from "./shadow.ts";

/** At most this many cells along the longer side, and no finer than MIN_CELL px. */
const CELLS = 256;
const MIN_CELL = 3;
/** How far a beam with no end is drawn, CSS px. */
const NO_END = 2400;

export interface BeamGrid {
  /** The grid's box, CSS px from the light's position. */
  x: number;
  y: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  /** How much light lands in each cell, 0..1, row by row. */
  values: Float32Array;
}

/** A beam's light on a grid around it. */
export function beamGrid(light: BeamLight): BeamGrid {
  const { kind, half, length, tan, reach, feather } = beamShape(light);
  const above = kind >= BEAM_KIND.ring;
  // Its box in its own frame: from a0 to a1 along the light, w to each side.
  const round = above ? half : kind === BEAM_KIND.half ? length : reach || NO_END;
  const soft = 2 + BEAM_SOFT * feather * round;
  const a0 = above ? -length / 2 - soft : -2;
  const a1 = kind === BEAM_KIND.wedge ? round : (above ? length / 2 : length) + soft;
  let w = (half + soft) * (1 + (a1 * tan) / half);
  if (kind === BEAM_KIND.wedge) w = Math.min(half + a1 * tan + soft, half + a1);
  const t = (light.angle * Math.PI) / 180;
  const [sin, cos] = [Math.sin(t), Math.cos(t)];
  // Along the light is (sin, −cos) on the page, to its right (−cos, −sin).
  const xs: number[] = [];
  const ys: number[] = [];
  for (const a of [a0, a1])
    for (const b of [-w, w]) {
      xs.push(a * sin - b * cos);
      ys.push(-a * cos - b * sin);
    }
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - x, Math.max(...ys) - y];
  const cell = Math.max(Math.max(width, height) / CELLS, MIN_CELL);
  const cols = Math.max(Math.ceil(width / cell), 1);
  const rows = Math.max(Math.ceil(height / cell), 1);
  const values = new Float32Array(cols * rows);
  const at = beamField(light, 0.8 * cell);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const px = x + ((i + 0.5) * width) / cols;
      const py = y + ((j + 0.5) * height) / rows;
      values[j * cols + i] = at(px * sin - py * cos, -px * cos - py * sin);
    }
  return { x, y, width, height, cols, rows, values };
}

const NOTHING = "linear-gradient(transparent, transparent)";
/** Remembers the last few results by key. */
function remember<T>(cache: Map<string, T>, key: string, make: () => T): T {
  let value = cache.get(key);
  if (value === undefined) {
    if (cache.size >= 24) cache.clear();
    value = make();
    cache.set(key, value);
  }
  return value;
}
const grids = new Map<string, BeamGrid>();
const images = new Map<string, string>();

/**
 * The beam as a layer for the `background` or `mask` shorthand, its light at
 * (x, y) of the element: `paint` gives the colour, as "rgb(r g b / a)", for
 * each share of the light. One colour; only its alpha may change.
 */
export function beamImage(
  light: BeamLight,
  x: number,
  y: number,
  paint: (e: number) => string,
): string {
  const { shape, outline, length, thickness, corner, angle, opening, spread, radius, feather } =
    light;
  const key = JSON.stringify([
    [shape, outline, length, thickness, corner],
    [angle, opening, spread, radius, feather],
  ]);
  return imageOf(key, () => beamGrid(light), x, y, paint);
}

/** Cells for a spotlight at rest, and for one that moves (it follows the pointer). */
const SPOT_CELLS = 220;
const SPOT_CELLS_MOVING = 52;
/** A spotlight that was drawn elsewhere this long ago moves, ms. */
const STILL = 300;
/** By where its lamp hangs, which it does while it turns. */
const lastAt = new Map<string, { key: string; time: number; moves: boolean }>();
let rest = 0;
/** Called once a spotlight that moved has come to rest, to draw it finely. */
let onRest: () => void = () => {};
export const whenStill = (then: () => void) => {
  onRest = then;
};

/**
 * The cone of a spotlight on a grid around where it falls, by the function the
 * shader is checked against (spotReach). A cone that comes in at an angle lands
 * as an ellipse, long on the far side. With `falls` it is what of its light
 * lands: less the further it had to come.
 */
export function spotGrid(light: SpotLight, falls: boolean, cells = SPOT_CELLS): BeamGrid {
  const aim = aimOf(light);
  const h = Math.max(light.height, 1);
  const [dx, dy] = [aim.x - light.x, aim.y - light.y];
  const out = Math.hypot(dx, dy);
  const [ux, uy] = out > 0 ? [dx / out, dy / out] : [1, 0];
  // Along the way it leans, its two edges are at tan(tilt ∓ cone) heights from
  // the point under it. (Not to the horizon: it is faint long before.)
  const cone = (Math.min(light.cone, 80) * Math.PI) / 180;
  const tilt = Math.atan2(out, h);
  const most = light.radius > 0 ? light.radius : NO_END;
  const edge = (a: number) => Math.min(h * Math.tan(Math.min(a, 1.4)), most);
  const [near, far] = [Math.max(edge(tilt - cone), -most), edge(tilt + cone)];
  // Across, it is at most as wide as at its far end.
  const wide = Math.min(Math.tan(cone) * Math.hypot(h, far), most);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const a of [near, far])
    for (const b of [-wide, wide]) {
      xs.push(a * ux - b * uy);
      ys.push(a * uy + b * ux);
    }
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - x, Math.max(...ys) - y];
  const cell = Math.max(Math.max(width, height) / cells, MIN_CELL);
  const cols = Math.max(Math.ceil(width / cell), 1);
  const rows = Math.max(Math.ceil(height / cell), 1);
  const values = new Float32Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    const px = x + (((i % cols) + 0.5) * width) / cols;
    const py = y + ((Math.floor(i / cols) + 0.5) * height) / rows;
    values[i] =
      spotReach(light, light.x + px, light.y + py) *
      falloff(Math.hypot(px, py), light.radius) *
      (falls ? lampPool(Math.hypot(px, py), light.height) : 1);
  }
  return { x, y, width, height, cols, rows, values };
}

/** A spotlight's light, or its cone alone, as beamImage; its lamp at (x, y). */
export function spotImage(
  light: SpotLight,
  falls: boolean,
  x: number,
  y: number,
  paint: (e: number) => string,
): string {
  const aim = aimOf(light);
  const { height, cone, feather, radius } = light;
  const shape = JSON.stringify([
    [Math.round(aim.x - light.x), Math.round(aim.y - light.y)],
    [height, cone, feather, radius],
  ]);
  const owner = `${light.x} ${light.y} ${height}`;
  const now = performance.now();
  let last = lastAt.get(owner);
  if (!last || last.key !== shape) {
    if (lastAt.size > 40) lastAt.clear();
    last = { key: shape, time: now, moves: !!last && now - last.time < STILL };
    lastAt.set(owner, last);
  } else if (now - last.time >= STILL) last.moves = false;
  const cells = last.moves ? SPOT_CELLS_MOVING : SPOT_CELLS;
  if (last.moves) {
    clearTimeout(rest);
    rest = window.setTimeout(() => onRest(), STILL + 50);
  }
  return imageOf(
    `spot ${shape} ${falls} ${cells}`,
    () => spotGrid(light, falls, cells),
    x,
    y,
    paint,
  );
}

/** A grid as a layer, remembered by what it is of. */
function imageOf(
  key: string,
  make: () => BeamGrid,
  x: number,
  y: number,
  paint: (e: number) => string,
): string {
  const grid = remember(grids, key, make);
  const url = remember(images, `${key}${paint(0.5)}${paint(1)}`, () => draw(grid, paint));
  if (!url) return NOTHING;
  const px = (v: number) => `${Math.round(v * 100) / 100}px`;
  return `url("${url}") ${px(x + grid.x)} ${px(y + grid.y)} / ${px(grid.width)} ${px(grid.height)} no-repeat`;
}

function draw({ cols, rows, values }: BeamGrid, paint: (e: number) => string): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return "";
  const parse = (e: number) => (paint(e).match(/[\d.]+/g) ?? []).map(Number);
  const [r = 0, g = 0, b = 0] = parse(1);
  const alpha = Array.from({ length: 65 }, (_, i) => (parse(i / 64)[3] ?? 1) * 255);
  const image = ctx.createImageData(cols, rows);
  values.forEach((v, i) => {
    const at = v * 64;
    const low = Math.floor(at);
    const a = (alpha[low] ?? 0) + ((alpha[low + 1] ?? 0) - (alpha[low] ?? 0)) * (at - low);
    // A step of the 8-bit alpha shows as a band in a faint, wide light: the
    // rounding is spread over neighbouring cells instead (as dither() does).
    const [cx, cy] = [i % cols, Math.floor(i / cols)];
    const noise = (52.9829189 * ((cx * 0.06711056 + cy * 0.00583715) % 1)) % 1;
    image.data.set([r, g, b, v >= 1 ? (alpha[64] ?? 0) : Math.floor(a + noise)], 4 * i);
  });
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
