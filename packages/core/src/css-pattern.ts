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
 */
import type { LampBox, ViewRect } from "./css-renderer.ts";
import { type Light, shadowStep } from "./light.ts";
import { parseColor } from "./material.ts";
import { PATTERN_SIZE, patternDistance } from "./pack-extras.ts";
import { pointShadow } from "./shadow.ts";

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
/**
 * goboNoise, where the leaves are thick: it repeats with the tile, as its grid is 3
 * to 8 cells (0.375 of one to a cell, and 0.37 on the GPU). Which gap is where differs
 * all the same: the hash is of a sine in half as many digits there.
 */
const BOUGH = 3;
const boughs = (x: number, y: number) => {
  const [u, v] = [(x * BOUGH) / REPEAT.leaves, (y * BOUGH) / REPEAT.leaves];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const on = (n: number) => (((n % BOUGH) + BOUGH) % BOUGH) + 11;
  const at = (a: number, b: number) =>
    fract(Math.sin(on(i + a) * 127.1 + on(j + b) * 311.7) * 43758.5453);
  const [s, t] = [smoothstep(0, 1, u - i), smoothstep(0, 1, v - j)];
  return mix(mix(at(0, 0), at(1, 0), s), mix(at(0, 1), at(1, 1), s), t);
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
    // (Where they hang when they don't sway: 0.2 of a cell up.)
    const down = y + 0.2;
    const [cx, cy] = [Math.floor(x), Math.floor(down)];
    const bough = boughs(x, y);
    const soft = Math.min(0.06 + f, 0.3);
    let shade = 1;
    for (let k = 0; k < 9; k++) {
      const [ox, oy] = [cx + (k % 3) - 1, cy + Math.floor(k / 3) - 1];
      const h = hash(ox, oy);
      const [jx, jy] = [fract(h * 17.3), fract(h * 61.7)];
      const r = Math.min((0.16 + 0.34 * jx * jx + 0.05 * Math.sin(h * 40)) * (0.65 + bough), 0.6);
      const d = Math.hypot(
        x - ox - 0.5 - (jy - 0.5) * 0.5 - (h - 0.5) * 0.3,
        down - oy - 0.5 - (jx - 0.5) * 0.5 + (h - 0.5) * 0.3,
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
const DOTS = { window: 48, blinds: 48, leaves: 24, water: 24 } as const;

const tiles = new Map<string, string>();
/**
 * A tile of what is kept back, in black, as a picture. `bright`: by night, G·E of the
 * light: half open, a bright one gives the room more than half of what it can.
 */
function tile(shape: Shape, blur: number, bright = 0): string {
  const f = Math.round(blur * 50) / 50 + 0.01;
  const b = Math.round(bright * 4) / 4;
  const key = `${shape} ${f} ${b}`;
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
}
const MOST_LEVELS = 5;
/** How much higher than what it is on something has to be, to catch the pattern elsewhere. */
const LEAST_RISE = 3;

/**
 * What stands on the page by height, the lowest first, each to be laid over the one
 * before; and at last what lies over it all without being lit, as the page is.
 */
export function levelsOf(
  boxes: readonly LampBox[],
  over: readonly ViewRect[],
  area: Area,
  path: (bar: { x: number; y: number; w: number; h: number; radii: readonly number[] }) => string,
): { page: readonly LampBox[]; levels: Level[] } {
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
  const seen = boxes.flatMap((b) => {
    if (b.turn || b.z - b.receiverZ < LEAST_RISE) return [];
    const r = b.radius ?? 0;
    const d = outline(
      b.cx - b.halfW - area.x,
      b.cy - b.halfH - area.y,
      2 * b.halfW,
      2 * b.halfH,
      b.radii ?? [r, r, r, r],
      b.clip?.map((v, i) => v - (i % 2 ? area.y : area.x)),
    );
    return d ? [{ z: b.z, path: d }] : [];
  });
  // (On a page of many heights, some alike are one.)
  const top = Math.max(...seen.map((s) => s.z), 0);
  const many = new Set(seen.map((s) => Math.round(s.z))).size > MOST_LEVELS;
  const step = many ? top / MOST_LEVELS : 1;
  const levels = new Map<number, string>();
  for (const { z, path: d } of seen) {
    const at = Math.max(Math.round(z / step), 1);
    levels.set(at, (levels.get(at) ?? "") + d);
  }
  // (On the highest level that isn't over what it rests on.)
  const heights = [0, ...levels.keys()].sort((a, b) => a - b);
  const on = (b: LampBox) =>
    Math.max(...heights.filter((h) => h * step <= Math.max(b.receiverZ, 0) + step / 2));
  const casts = boxes.filter((b) => b.z !== b.receiverZ && b.opacity > 0);
  const out: Level[] = [...levels]
    .sort(([a], [b]) => a - b)
    .map(([at, path]) => ({ z: at * step, path, casts: casts.filter((b) => on(b) === at) }));
  const cover = over
    .map((r) => {
      const all = r.radius ?? 0;
      return outline(r.x, r.y, r.w, r.h, r.radii ?? [all, all, all, all], r.clip);
    })
    .join("");
  if (out.length && cover) out.push({ z: 0, path: cover, casts: [] });
  return { page: casts.filter((b) => on(b) === 0), levels: out };
}

/** A box in a layer, and what is in it. */
interface Part {
  css: string;
  inside?: Part[];
}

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

/** The shadows of `casts` by one light, in black: what they keep of it (lampShadow, by day). */
function shadowsOf(light: Light, casts: readonly LampBox[], area: Area, footOf: Gate["footOf"]) {
  const px = (v: number) => `${Math.round(v * 10) / 10}px`;
  return casts.flatMap((b): Part[] => {
    const foot = footOf(light, b);
    const hole = b.z < b.receiverZ;
    const [low, high] = hole ? [b.z, b.receiverZ] : [b.receiverZ, b.z];
    const cast = foot && pointShadow(foot, { ...b, radius: 0 }, high, low);
    if (!cast) return [];
    const spread = Math.max(Math.min(cast.halfW - b.halfW, cast.halfH - b.halfH), 0);
    const radii = (b.radii ?? [b.radius ?? 0]).map(px).join(" ");
    const [l, t, r, d] = b.clip ?? [];
    const [x, y] = [b.cx - b.halfW, b.cy - b.halfH];
    // (Only where its list shows it.)
    const cut =
      l === undefined || t === undefined || r === undefined || d === undefined
        ? ""
        : `clip-path:inset(${px(t - y)} ${px(x + 2 * b.halfW - r)} ${px(y + 2 * b.halfH - d)} ${px(l - x)});`;
    const css =
      `position:absolute;left:${px(x - area.x)};top:${px(y - area.y)};width:${px(2 * b.halfW)};height:${px(2 * b.halfH)};border-radius:${radii};${cut}` +
      `${b.turn ? `transform:rotate(${Math.round(b.turn * 1e4) / 1e4}rad);` : ""}` +
      `box-shadow:${hole ? "inset " : ""}${px(cast.cx - b.cx)} ${px(cast.cy - b.cy)} ${px(2 * cast.sigma)} ${px(hole ? -spread : spread)} rgb(0 0 0 / ${hole ? 1 : Math.round(b.opacity * 100) / 100})`;
    return [{ css }];
  });
}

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
  /** Whether it casts its shadows in its layer, and from where. */
  casts(light: Light): boolean;
  footOf(
    light: Light,
    box: LampBox,
  ): { lx: number; ly: number; height: number; size: number } | null;
  mask(light: Light): string;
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
    throws: (light: Light, view: Parameters<typeof sheetOf>[1]) => !!sheetOf(light, view),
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
      gate?: Gate,
      { page: onPage, levels }: ReturnType<typeof levelsOf> = { page: [], levels: [] },
    ) {
      const next = lights.flatMap((light) => {
        const sheet = sheetOf(light, view);
        const casts = !!gate?.casts(light);
        if (light.type === "ambient" || !(sheet || casts)) return [];
        const shape = light.pattern?.shape ?? "blinds";
        const cell = Math.max(light.pattern?.size ?? PATTERN_SIZE[shape], 2);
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
        const full = s * (0.75 + 0.25 * s);
        const day = Math.min(full, mix(1, 1 - DARK_KEEPS, page));
        // (As the night falls the room is k = room − (1 − n)(1 − k_day), nightShade: taken
        // off here by a share of the room, so by as much more as that is darker.)
        const dark = gate
          ? Math.min((mix(day, full, night) * (1 - night)) / gate.floor, 1)
          : mix(day, mix(0.85, 0.61, page), clamp(night));
        const [r, g, b] = (parseColor(light.shadowColor) ?? [0, 0, 0]).map((v) =>
          Math.round(v * 255),
        );
        // The tile is the mask of the sheet, which is in `color`: the shadow's. Over it
        // what is higher, each on `ground`, which hides what is under it.
        const sheets = (color: string, ground: string, bright?: number) => {
          const at = (z: number, on: readonly LampBox[]) => {
            const shadows =
              gate && casts && bright !== undefined ? shadowsOf(light, on, area, gate.footOf) : [];
            if (!sheet) return shadows;
            const own = sheetOf(light, view, z) ?? sheet;
            const css = sheetCss(own.at, side, shape === "blinds" ? 64 : side, area);
            const image = tile(shape, own.blur / cell, bright);
            const tiled = `${css.replace("background-size", "mask-size")}mask-image:url("${image}");background:${color}`;
            return [{ css: tiled }, ...shadows];
          };
          return [
            ...at(0, onPage),
            ...levels.map(({ z, path, casts }) => ({
              css: `position:absolute;inset:0;clip-path:path("${path}");background:${ground}`,
              inside: at(z, casts),
            })),
          ];
        };
        const out: { host: HTMLElement; outer: string; parts: Part[] }[] = [];
        if (sheet && dark > 0.005)
          out.push({
            host: box,
            outer: `${place}z-index:${zIndex};opacity:${Math.round(dark * 100) / 100};${pool ? `mask${pool.startsWith("url(") ? "" : "-image"}:${pool};` : ""}${levels.length ? "mix-blend-mode:multiply;" : ""}`,
            parts: sheets(`rgb(${r} ${g} ${b})`, "#fff"),
          });
        if (gate) {
          const screened = "mix-blend-mode:screen;background:";
          const bright =
            gate.gain * light.intensity * (light.type === "directional" ? 1 : HALF_WAY);
          const lit = gate.room(light);
          const closed = sheets("#000", `${lit},#000`, bright);
          out.push({
            host: gate.night,
            outer: `position:absolute;inset:0;${screened}${lit};`,
            parts: closed,
          });
          const added = gate.added(light);
          // (Its strength is an opacity: as a night falls, that is all that changes.)
          if (added > 0.002)
            out.push({
              host: box,
              outer: `${place}z-index:${zIndex + 1};opacity:${Math.round(added * 1000) / 1000};${screened}${lit};${gate.mask(light)}`,
              parts: closed,
            });
        }
        return out;
      });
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
