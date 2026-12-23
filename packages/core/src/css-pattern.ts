/**
 * Light through blinds, a window, leaves or off water (a light's `pattern`)
 * without WebGPU: loaded by the CSS fallback with the first light that has one.
 *
 * What the pattern keeps back is a shadow over the page: a small tile of it,
 * repeated on a sheet that is laid where the light throws it. The shapes are
 * those of shaders/gobo.wgsl, written again here, so this is also the reference
 * for its tests. Two things are left out: cards catch the pattern where the page
 * under them does (the engine shifts it by their height), and nothing moves.
 */
import { type Light, shadowStep } from "./light.ts";
import { parseColor } from "./material.ts";
import { PATTERN_SIZE, patternDistance } from "./pack-extras.ts";

type Shape = keyof typeof PATTERN_SIZE;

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
  leaves: 8,
  water: 2 * Math.PI,
};
/** GOBO_BAR, GOBO_GAP and GOBO_LEAF_MEAN in gobo.wgsl. */
const BAR = 0.035;
const GAP = 0.22;
const MEAN: Record<Shape, number> = {
  window: (1 - 2 * BAR) ** 2,
  blinds: 2 * GAP,
  leaves: 0.28,
  water: 0.66,
};

/** The hash of a leaf gap's cell; the cells repeat with the tile. */
const hash = (x: number, y: number) => {
  const n = REPEAT.leaves;
  const [a, b] = [((x % n) + n) % n, ((y % n) + n) % n];
  return fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
};
/** goboBand: open within h of 0, seen through a blur of f. */
const band = (e: number, h: number, f: number) => clamp((h - e) / (2 * f) + 0.5);

/** What a shadow leaves of a black page at least (SHADOW_FLOOR in shadow-pass.ts). */
const DARK_KEEPS = 0.7;

/** How much light passes at (x, y), in cells, blurred by `f` cells: goboAt. */
export function openAt(shape: Shape, x: number, y: number, f: number): number {
  let open = 1;
  if (shape === "window") {
    const bar = (v: number) => 1 - band(Math.abs(fract(v + 0.5) - 0.5), BAR, f);
    open = bar(x) * bar(y);
  } else if (shape === "blinds") {
    open = band(Math.abs(fract(y) - 0.5), GAP, f);
  } else if (shape === "leaves") {
    const [cx, cy] = [Math.floor(x), Math.floor(y)];
    const soft = Math.min(0.06 + f, 0.3);
    let shade = 1;
    for (let k = 0; k < 9; k++) {
      const [ox, oy] = [cx + (k % 3) - 1, cy + Math.floor(k / 3) - 1];
      const h = hash(ox, oy);
      const [jx, jy] = [fract(h * 17.3), fract(h * 61.7)];
      // (Where the boughs are thick: smooth noise there, a hash here.)
      const bough = fract(h * 7.7);
      const r = Math.min((0.16 + 0.34 * jx * jx) * (0.65 + bough), 0.6);
      const d = Math.hypot(
        x - ox - 0.5 - (jy - 0.5) * 0.5 - (h - 0.5) * 0.3,
        y - oy - 0.5 - (jx - 0.5) * 0.5 + (h - 0.5) * 0.3,
      );
      shade *= 1 - (0.55 + 0.45 * jy) * (1 - smoothstep(r - soft, r + soft, d));
    }
    open = 1 - shade;
  } else {
    // (Whole numbers of waves to a tile: 3.1, 2.3, 2.9 and 1.9 on the GPU.)
    const a = Math.sin(3 * x + Math.sin(2 * y) * 1.4);
    const b = Math.sin(3 * y + Math.sin(2 * x) * 1.4);
    open = 0.6 + 0.4 * (1 - smoothstep(0, 0.16 + 3 * f, Math.abs(a * b)));
  }
  return mix(open, MEAN[shape], smoothstep(0.25, 0.8, f));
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
 */
export function sheetOf(
  light: Light,
  view: { left: number; top: number; width: number; height: number },
): { at: Matrix; blur: number } | null {
  if (light.type === "ambient" || !light.pattern) return null;
  const d = patternDistance(light);
  const turn = ((light.pattern.angle ?? 0) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  if (light.type === "directional") {
    const [x, y] = shadowStep(light);
    return { at: [cos, sin, -sin, cos, x * d, y * d], blur: light.softness * d };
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
  const k = d / Math.max(light.height, 1);
  if (k >= 1) return null;
  const by = 1 / (1 - k);
  const [sx, sy] = [lx === null ? 1 : by, ly === null ? 1 : by];
  return {
    at: [sx * cos, sy * sin, -sx * sin, sy * cos, -(lx ?? 0) * k * sx, -(ly ?? 0) * k * sy],
    blur: Math.max(light.size, 1) * k,
  };
}

/** px of a tile to draw for a cell: soft shapes need few. */
const DOTS = { window: 48, blinds: 48, leaves: 24, water: 24 } as const;

const tiles = new Map<string, string>();
/** A tile of what is kept back, in black, as a picture. */
function tile(shape: Shape, blur: number): string {
  const f = Math.round(blur * 50) / 50 + 0.01;
  const key = `${shape} ${f}`;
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
      );
      image.data[4 * i + 3] = Math.round(255 * (1 - open));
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

const MARK = "data-penumbra-pattern";

/** `box`: where the fallback's layers go. */
export function createCssPatterns(box: HTMLElement) {
  const drawn: { outer: HTMLElement; sheet: HTMLElement; css: string }[] = [];
  const style = document.createElement("style");
  // (Under the night, and out of the way of print and forced colours.)
  style.textContent = `[${MARK}] { overflow: hidden; pointer-events: none; }
@media print, (forced-colors: active) { [${MARK}] { display: none; } }`;
  return {
    /**
     * Lays every light's pattern over `area`, whose CSS is `place`. `poolOf`:
     * where a lamp's light lands in it, as a mask; none for a sun. `page`: how
     * dark the page is, 0..1: light text there stays light in the pattern's gaps.
     */
    paint(
      lights: readonly Light[],
      area: Area,
      place: string,
      view: { left: number; top: number; width: number; height: number },
      night: number,
      zIndex: number,
      poolOf: (light: Light) => string | undefined,
      page = 0,
    ) {
      const next = lights.flatMap((light) => {
        const sheet = sheetOf(light, view);
        if (!sheet || light.type === "ambient" || !light.pattern) return [];
        const { shape } = light.pattern;
        const cell = Math.max(light.pattern.size ?? PATTERN_SIZE[shape], 2);
        const image = tile(shape, sheet.blur / cell);
        if (!image) return [];
        const side = cell * REPEAT[shape];
        // By day a lamp without a radius reaches everywhere, and so does this.
        const pool =
          light.type === "directional" || (light.radius === 0 && night < 0.5)
            ? undefined
            : poolOf(light);
        // A shadow, as dark as the light's others are; at night its closed
        // parts are as dark as the room.
        // (By day the other lights fill a weak one's shadow more than a strong
        // one's: fitted to what the engine draws at 0.3, 0.55 and 0.9.)
        const s = clamp(light.strength);
        // (On a dark page no shadow takes more than 1 − DARK_KEEPS by day; by night
        // fitted to what the engine draws at night 0.7.)
        const day = Math.min(s * (0.75 + 0.25 * s), mix(1, 1 - DARK_KEEPS, page));
        const dark = mix(day, mix(0.85, 0.61, page), clamp(night));
        const [r, g, b] = (parseColor(light.shadowColor) ?? [0, 0, 0]).map((v) =>
          Math.round(v * 255),
        );
        // The tile is the mask of the sheet, which has the shadow's colour.
        return [
          {
            outer: `${place}z-index:${zIndex};opacity:${Math.round(dark * 100) / 100};${pool ? `mask-image:${pool};` : ""}`,
            sheet: `${sheetCss(sheet.at, side, shape === "blinds" ? 64 : side, area).replace(
              "background-size",
              "mask-size",
            )}mask-image:url("${image}");background:rgb(${r} ${g} ${b});`,
          },
        ];
      });
      while (drawn.length > next.length) drawn.pop()?.outer.remove();
      if (next.length && !style.isConnected) document.head.append(style);
      next.forEach((css, i) => {
        let d = drawn[i];
        if (!d) {
          const outer = document.createElement("div");
          outer.setAttribute(MARK, "");
          const sheet = document.createElement("div");
          outer.append(sheet);
          box.append(outer);
          d = { outer, sheet, css: "" };
          drawn.push(d);
        }
        const text = css.outer + css.sheet;
        if (d.css === text) return;
        d.css = text;
        d.outer.style.cssText = css.outer;
        d.sheet.style.cssText = css.sheet;
      });
    },
    destroy() {
      for (const { outer } of drawn) outer.remove();
      style.remove();
    },
  };
}
