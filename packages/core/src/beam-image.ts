// Beams without WebGPU: the light a beam lands on the page, as an image for
// a CSS background or mask. CSS gradients can't fade a wedge's edges more
// the further they run, or follow an outline, so the light is worked out on
// a coarse grid with the same function the shader is checked against
// (beamField) and the browser smooths it back up. The image is of the shape
// alone: moving the light only moves the picture.
import { BEAM_KIND, BEAM_SOFT, beamField, beamReach, beamShape } from "./beam.ts";

export { beamPoint, beamReach } from "./beam.ts";

import type { LampView, PoolShape } from "./css-renderer.ts";
import {
  aimOf,
  type BeamLight,
  falloff,
  type Light,
  type LightShape,
  type SpotLight,
  spotReach,
} from "./light.ts";
import { tubeShape } from "./long-lights.ts";
import { lampPool, lightPoint } from "./shadow.ts";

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
/** Eight lights, each in the night, the tint and the pool, and as it was a moment ago. */
const KEPT = 64;
/** Remembers the last few results by key. */
function remember<T>(cache: Map<string, T>, key: string, make: () => T): T {
  let value = cache.get(key);
  if (value === undefined) {
    value = make();
  } else cache.delete(key);
  // (The oldest goes, not all of them: with more lights than fit, each paint would
  // draw every one anew. What is used again counts as new.)
  cache.set(key, value);
  if (cache.size > KEPT) cache.delete(cache.keys().next().value as string);
  return value;
}
const grids = new Map<string, BeamGrid>();
const images = new Map<string, string>();

/**
 * The beam as a layer for the `background` or `mask` shorthand, its light at
 * (x, y) of the element: `paint` gives the colour, as "rgb(r g b / a)", for
 * each share of the light.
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

/**
 * The light of a tube or a panel on a grid around it: each point has it from the
 * point of the shape that is nearest (lightPoint), as in the shader. A gradient can
 * only be an ellipse, brightest in its middle: a long tube lit the page there, and
 * hardly at its ends. `night` as for any lamp's pool (poolShapes in css-renderer.ts).
 */
export function longGrid(
  { along: [ax, ay], halfWidth }: LightShape,
  { height, radius }: { height: number; radius: number },
  night: number,
  /** Of a tube in two colours: the share of its first (−1) or its second (1). */
  half = 0,
): BeamGrid {
  const shape = { c: [0, 0], along: [ax, ay], halfWidth } as const;
  const len = Math.hypot(ax, ay) || 1;
  const reach = radius > 0 ? radius : 4 * Math.max(height, 1);
  const w = Math.abs(ax) + (halfWidth * Math.abs(ay)) / len + reach;
  const h = Math.abs(ay) + (halfWidth * Math.abs(ax)) / len + reach;
  const cell = Math.max((2 * Math.max(w, h)) / CELLS, MIN_CELL);
  const cols = Math.max(Math.ceil((2 * w) / cell), 1);
  const rows = Math.max(Math.ceil((2 * h) / cell), 1);
  const values = new Float32Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    const x = (((i % cols) + 0.5) / cols) * 2 * w - w;
    const y = ((Math.floor(i / cols) + 0.5) / rows) * 2 * h - h;
    const [qx, qy] = lightPoint(shape, [x, y]);
    const d = Math.hypot(x - qx, y - qy);
    const pool = lampPool(d, height);
    // From one end to the other, as the colours run into each other.
    const along = Math.min(Math.max((x * ax + y * ay) / (len * len), -1), 1);
    const t = (1 + half * along) / 2;
    const share = half ? t * t * (3 - 2 * t) : 1;
    values[i] =
      share *
      (radius > 0
        ? falloff(d, radius) * (1 - night * (1 - pool))
        : // (It has no end: from three quarters of the way on it fades out.)
          pool * Math.min(Math.max(4 - (4 * d) / reach, 0), 1));
  }
  return { x: -w, y: -h, width: 2 * w, height: 2 * h, cols, rows, values };
}

/**
 * A tube's or a panel's light, as beamImage, in a layer whose corner is at `view`.
 * `of`: the tube in two colours that it is a half of. Each half is the light of all of
 * the tube, less and less towards the other end: added, they are one tube's.
 */
export function longImage(
  light: { height: number; radius: number },
  own: LightShape,
  of: Light | undefined,
  night: number,
  view: { scrollX: number; scrollY: number },
  paint: (e: number) => string,
): string {
  const whole = of?.type === "tube" ? tubeShape(of) : null;
  const shape = whole ?? own;
  const [dx, dy] = [own.c[0] - shape.c[0], own.c[1] - shape.c[1]];
  const half = whole ? Math.sign(dx * shape.along[0] + dy * shape.along[1]) : 0;
  // (In steps: a night that falls, or a light that comes on, would draw it anew at each
  // frame. A step is two of 255 at most.)
  const n = Math.round(night * 16) / 16;
  const key = `long ${[...shape.along, shape.halfWidth].map(Math.round)} ${light.height} ${light.radius} ${n} ${half}`;
  const step = (e: number) =>
    (paint(e).match(/[\d.]+/g) ?? []).map((v, i) => Math.round(Number(v) * (i < 3 ? 0.25 : 64)));
  return imageOf(
    key,
    () => longGrid(shape, light, n, half),
    shape.c[0] - view.scrollX,
    shape.c[1] - view.scrollY,
    paint,
    `${step(0.5)} ${step(1)}`,
  );
}

/** A grid as a layer, remembered by what it is of. */
function imageOf(
  key: string,
  make: () => BeamGrid,
  x: number,
  y: number,
  paint: (e: number) => string,
  colours = `${paint(0.5)}${paint(1)}`,
): string {
  const grid = remember(grids, key, make);
  const url = remember(images, `${key}|${colours}`, () => draw(grid, paint));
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
  const paints = Array.from({ length: 65 }, (_, i) =>
    (paint(i / 64).match(/[\d.]+/g) ?? []).map(Number),
  );
  const alpha = paints.map((p) => (p[3] ?? 1) * 255);
  const image = ctx.createImageData(cols, rows);
  values.forEach((v, i) => {
    const at = v * 64;
    const low = Math.floor(at);
    const a = (alpha[low] ?? 0) + ((alpha[low + 1] ?? 0) - (alpha[low] ?? 0)) * (at - low);
    // A step of the 8-bit alpha shows as a band in a faint, wide light: the
    // rounding is spread over neighbouring cells instead (as dither() does).
    const [cx, cy] = [i % cols, Math.floor(i / cols)];
    const noise = (52.9829189 * ((cx * 0.06711056 + cy * 0.00583715) % 1)) % 1;
    const [r = 0, g = 0, b = 0] = paints[Math.min(low + 1, 64)] ?? [];
    image.data.set([r, g, b, v >= 1 ? (alpha[64] ?? 0) : Math.floor(a + noise)], 4 * i);
  });
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** What shadeLayer needs of css-renderer.ts, handed over: importing it back would cut that chunk in two. */
interface ShadeTools {
  poolShapes(lights: readonly Light[], view: LampView, pointer: null): PoolShape[];
  cutPools(pools: readonly string[]): string;
}
const thousandths = (v: number) => Math.round(v * 1000) / 1000;

/** What a shadow leaves of a black page at least (SHADOW_FLOOR in shadow-pass.ts). */
const DARK_KEEPS = 0.7;

const weigh = (strength: number) => 1 / (1 - Math.min(Math.max(strength, 0), 0.95)) - 1;

/**
 * How much of the page's light the cones of several spotlights and beams leave out at a
 * point: Σ w (1 − E) / (1 + Σ w), as the shader has it, each light's w by how far it
 * reaches (combineShadows in shadow.ts). A cut for each cone can only multiply: where one
 * of three shone there was no shade at all, though the other two are missing there.
 */
export function missingAt(lights: readonly Light[], x: number, y: number): number {
  let [lost, all] = [0, 1];
  for (const l of lights) {
    if (l.type === "ambient" || l.type === "cursor") continue;
    const reach =
      "x" in l && l.type !== "beam" ? falloff(Math.hypot(x - l.x, y - l.y), l.radius) : 1;
    const w = weigh(l.strength * reach);
    all += w;
    if (l.type === "spot") lost += w * (1 - spotReach(l, x, y));
    else if (l.type === "beam") lost += w * (1 - beamReach(l, x, y));
  }
  return lost / all;
}

/** Points of the picture of that, and of one that changes from frame to frame. */
const SHADE_CELLS = 30_000;
const SHADE_CELLS_MOVING = 6_000;
let shadeOf = { key: "", time: -Infinity, moves: false };

/** That as a picture over all of the layers. `most`: no darker than this. */
function shadePicture(lights: readonly Light[], view: LampView, most: number, rgb: string): string {
  const m = view.margin ?? 0;
  const [w, h] = [view.width + 2 * m, view.height + 2 * m];
  const shape = JSON.stringify([
    lights.filter((l) => l.type !== "ambient" && l.type !== "cursor"),
    [view.scrollX, view.scrollY, w, h],
  ]);
  const now = performance.now();
  if (shape !== shadeOf.key) shadeOf = { key: shape, time: now, moves: now - shadeOf.time < STILL };
  else if (now - shadeOf.time >= STILL) shadeOf.moves = false;
  if (shadeOf.moves) {
    clearTimeout(rest);
    rest = window.setTimeout(() => onRest(), STILL + 50);
  }
  const cells = shadeOf.moves ? SHADE_CELLS_MOVING : SHADE_CELLS;
  const url = remember(images, `shade ${shape} ${cells} ${most} ${rgb}`, () => {
    const cell = Math.sqrt((w * h) / cells);
    const [cols, rows] = [Math.ceil(w / cell), Math.ceil(h / cell)];
    const values = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        values[j * cols + i] = missingAt(
          lights,
          view.scrollX + ((i + 0.5) * w) / cols,
          view.scrollY + ((j + 0.5) * h) / rows,
        );
    return draw(
      { x: 0, y: 0, width: w, height: h, cols, rows, values },
      (v) => `rgb(${rgb} / ${thousandths(Math.min(v, most))})`,
    );
  });
  return url ? `url("${url}") 0 0 / ${w}px ${h}px no-repeat` : "none";
}

/**
 * The shade beside a spotlight or a beam on a dark page, where poolLayer only
 * adds light: as on a light one, but no darker than any shadow gets there, for
 * the sake of light text. Night has a dark of its own. Empty without one.
 *
 * With several of them, on any page: `missingAt`. `room`: how bright it is out there by
 * night (see poolLayer), `rgb` the colour of a shadow.
 */
export function shadeLayer(
  { poolShapes, cutPools }: ShadeTools,
  lights: readonly Light[],
  night: number,
  view: LampView,
  dark: number,
  room = 1,
  rgb = "0 0 0",
  /** What shines itself, as layers of the mask: none of the shade is on that. */
  bright: readonly string[] = [],
): string {
  const day = 1 - Math.min(Math.max(night, 0), 1);
  if (!(day > 0)) return "";
  const cones = lights.filter((l) => l.type === "spot" || l.type === "beam");
  if (cones.length > 1) {
    const most = 1 - Math.min(dark, 1) * DARK_KEEPS;
    const picture = shadePicture(lights, view, most, dark < 0.5 ? rgb : "0 0 0");
    return `[data-penumbra-layer="shade"] { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; opacity: ${thousandths(Math.min(day / room, 1))}; background: ${picture};${cutPools(bright)} }`;
  }
  if (!(dark > 0)) return "";
  const cuts = poolShapes(lights, view, null).flatMap((p) => p.cut ?? []);
  if (!cuts.length) return "";
  const weight = (l: Light) => (l.type === "ambient" ? 0 : weigh(l.strength));
  const all = 1 + lights.reduce((sum, l) => sum + weight(l), 0);
  const share = cuts.reduce((sum, c) => sum + weight(c.light), 0) / all;
  const a = thousandths(Math.min(share, 1 - DARK_KEEPS) * day * Math.min(dark, 1));
  const lit = cuts.map((c) => c.make((e) => `rgb(0 0 0 / ${thousandths(e)})`));
  return `[data-penumbra-layer="shade"] { position: fixed; inset: 0; pointer-events: none; z-index: 2147483646; background: rgb(0 0 0 / ${a});${cutPools([...bright, ...lit])} }`;
}
