// Beams without WebGPU: the light a beam lands on the page, as an image for
// a CSS background or mask. CSS gradients can't fade a wedge's edges more
// the further they run, or follow an outline, so the light is worked out on
// a coarse grid with the same function the shader is checked against
// (beamField) and the browser smooths it back up. The image is of the shape
// alone: moving the light only moves the picture.
import { BEAM_KIND, BEAM_SOFT, beamField, beamShape } from "./beam.ts";

export { beamPoint, beamReach } from "./beam.ts";

import type { BeamLight } from "./light.ts";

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
  const grid = remember(grids, key, () => beamGrid(light));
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
