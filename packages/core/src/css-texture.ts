/**
 * Textures (data-texture) without WebGPU: loaded by the CSS fallback with a
 * page's first. The relief is that of shaders/texture.wgsl, written again
 * here (so it is also the reference for its tests), lit once for the
 * direction of the light at its element, and drawn as a small tile behind
 * the element's content: black and white, in the strength of the shade.
 *
 * Behind the content, so nothing on it changes, not even its text. The tile
 * repeats without a seam since its random numbers do (`wrap`).
 */
import type { AreaLight, Light, PointLight, SpotLight, TubeLight } from "./light.ts";
import { falloff, shadowStep, spotReach } from "./light.ts";
import { type Material, parseColor } from "./material.ts";
import { METAL_FACE, TEXTURES, textureCode } from "./texture-names.ts";

type Pair = readonly [number, number];

/** px a thread, pebble or dent takes, and the sizes' factors (texture.wgsl). */
const CELL = [5, 10, 26, 9, 16];
const SIZE = [1, 0.6, 1.8];
/** Cells to a tile's side: even, for the weave; whole for plaster's finer grain too. */
const CELLS = [20, 14, 8, 10, 10];
/** How much of a slope's light is shown (LEAN in shadows.wgsl). */
const LEAN = 0.5;

const fract = (v: number) => v - Math.floor(v);
const wrap = (v: number, n: number) => ((v % n) + n) % n;
/** The random pairs of an n × n grid that repeats, worked out once (a sine is most of a dot's cost). */
const tables = new Map<number, Pair[]>();
const noise = (x: number, y: number, n: number): Pair => {
  let table = tables.get(n);
  if (!table) {
    table = Array.from({ length: n * n }, (_, i): Pair => {
      const [a, b] = [i % n, Math.floor(i / n)];
      return [
        fract(Math.sin(a * 127.1 + b * 311.7) * 43758.5453),
        fract(Math.sin(a * 269.5 + b * 183.3) * 43758.5453),
      ];
    });
    tables.set(n, table);
  }
  return table[wrap(y, n) * n + wrap(x, n)] as Pair;
};

/** From the middle of the irregular cell (x, y) is in, in cells (grainCell). */
function fromCell(x: number, y: number, n: number): Pair {
  let [sx, sy, sw] = [0, 0, 1e-6];
  for (let i = 0; i < 9; i++) {
    const cx = Math.floor(x) + (i % 3) - 1;
    const cy = Math.floor(y) + Math.floor(i / 3) - 1;
    const [jx, jy] = noise(cx, cy, n);
    const dx = x - cx - 0.15 - 0.7 * jx;
    const dy = y - cy - 0.15 - 0.7 * jy;
    const w = Math.exp(-16 * (dx * dx + dy * dy));
    sx += dx * w;
    sy += dy * w;
    sw += w;
  }
  return [sx / sw, sy / sw];
}

/** The slope of a smooth random relief (grainSlope). */
function slope(x: number, y: number, n: number): Pair {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const s = (f: number) => f * f * (3 - 2 * f);
  const d = (f: number) => 6 * f * (1 - f);
  const [a] = noise(ix, iy, n);
  const [b] = noise(ix + 1, iy, n);
  const [c] = noise(ix, iy + 1, n);
  const [e] = noise(ix + 1, iy + 1, n);
  const twist = a - b - c + e;
  return [d(fx) * (b - a + twist * s(fy)), d(fy) * (c - a + twist * s(fx))];
}

/** How far the surface leans at (x, y), in cells, right and down, as sines; repeats every `n` cells. */
export function grain(kind: number, x: number, y: number, n: number): Pair {
  const k = (v: Pair, by: number): Pair => [v[0] * by, v[1] * by];
  if (kind === 0) {
    const over = wrap(Math.floor(x) + Math.floor(y), 2) === 0;
    const by = 0.32 * (0.6 + 0.8 * noise(Math.floor(x), Math.floor(y), n)[0]);
    return over ? [by * (2 * fract(x) - 1), 0] : [0, by * (2 * fract(y) - 1)];
  }
  if (kind === 1) return k(fromCell(x, y, n), 0.42);
  if (kind === 2) return k(fromCell(x, y, n), -0.36);
  if (kind === 3) return [0.4 * Math.sin(2 * Math.PI * x), 0];
  // (3.7 times as fine on the GPU; 4 here, to repeat with the rest.)
  const [bx, by] = slope(x, y, n);
  const [fx, fy] = slope(x * 4 + 17, y * 4 + 17, n * 4);
  return [-0.16 * bx - 0.12 * fx, -0.16 * by - 0.12 * fy];
}

/** What a slope gets of a light more, or less, than a level top (leanLight): −1..1. */
export function leanLight([x, y]: Pair, [lx, ly, lz]: readonly number[]): number {
  const up = Math.sqrt(Math.max(1 - x * x - y * y, 0));
  return LEAN * (x * (lx ?? 0) + y * (ly ?? 0) + up * (lz ?? 0) - (lz ?? 0));
}

/** A surface a lamp shows in: its material, and the colour a metal reflects in. */
export interface Shine {
  of: Pick<Material, "sheen" | "shininess" | "anisotropy">;
  colour?: string;
}

/** A light whose colour moves by itself: what paints it (css-live.ts). */
type Moving = Light & { live?: { shade(a: number): string } | undefined };

/** Where across a sheen its brightness is given, as shares of its radius. */
const SHEEN_STOPS = [0, 0.15, 0.3, 0.45, 0.6, 0.8, 1];
/** Less of one than this isn't seen, and isn't drawn. */
const SHEEN_LEAST = 0.02;
/** Nor more, so that words on it stay readable; but a sharp glint (GLINT_SHININESS) is small. */
const SHEEN_MOST = 0.3;
const GLINT_SHININESS = 40;

/**
 * The soft bright patch each lamp leaves on a glossy surface (roadmap 94.1), as
 * gradients behind its content, in the px of its box.
 *
 * As in shadows.wgsl (Blinn–Phong): seen from straight above, a level surface
 * d px to the side of a lamp h px over it reflects it by n·h, the height of the
 * vector half-way between the lamp and the eye, which is √((1 + h/√(d² + h²)) / 2).
 * To the power of the shininess, times the sheen. So it is brightest right under
 * the lamp, and one next to a card brightens the card's near side.
 *
 * A tube and a panel are seen as long as they are: d is the way to their nearest
 * point. Level or upright, that is a capsule, drawn in three pieces next to each
 * other: half a round patch at either end, and one that is the same all along
 * between them. One at a slant is taken for its point nearest to the card.
 */
export function sheenOf(
  { of, colour }: Shine,
  box: NonNullable<Textured["box"]>,
  z: number,
  lights: readonly Light[],
): string[] {
  const { cx, cy, halfW = 0, halfH = 0 } = box;
  // Brushed metal's grooves run along x and spread the light that way.
  const wide = 1 / (1 - Math.min(of.anisotropy ?? 0, 0.8));
  return lights.flatMap((l) => {
    // (Not the cursor's: every card would be styled anew at every move.)
    if (l.type !== "point" && l.type !== "spot" && l.type !== "area" && l.type !== "tube")
      return [];
    const h = l.height - z;
    if (h <= 0) return [];
    const peak = of.sheen * l.intensity * (l.type === "spot" ? spotReach(l, cx, cy, z) : 1);
    const at = (d: number) =>
      Math.min(
        peak * ((1 + h / Math.hypot(d, h)) / 2) ** (of.shininess / 2) * falloff(d, l.radius),
        of.shininess < GLINT_SHININESS ? SHEEN_MOST : 1,
      );
    const { x, y, halfX, halfY, thick } = capsule(l, cx, cy);
    const near = Math.hypot(
      Math.max(Math.abs(x - cx) - halfW - halfX - thick, 0) / wide,
      Math.max(Math.abs(y - cy) - halfH - halfY - thick, 0),
    );
    if (at(near) < SHEEN_LEAST) return [];
    // As far as there is any of it, found by halves.
    let [lo, hi] = [0, 20 * h];
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid) > SHEEN_LEAST / 10) lo = mid;
      else hi = mid;
    }
    // Metal gives the light back in its own colour.
    const own = colour ? parseColor(colour) : null;
    const rgb = (parseColor(l.color) ?? [1, 1, 1]).map((v, i) =>
      Math.round(255 * v * (own ? (1 + (own[i] ?? 1)) / 2 : 1)),
    );
    const moves = (l as Moving).live;
    const full = thick + hi;
    const stops = SHEEN_STOPS.map((t) => {
      const a = Math.round(at(t * hi) * 500) / 500;
      return [
        moves ? moves.shade(a) : `rgb(${rgb.join(" ")} / ${a})`,
        (thick + t * hi) / full,
      ] as const;
    });
    const px = (v: number) => `${Math.round(v)}px`;
    const round = (px0: number, py0: number) =>
      `radial-gradient(${px(full * wide)} ${px(full)} at ${px(px0)} ${px(py0)}, ${stops
        .map(([c, t]) => `${c} ${Math.round(1000 * t) / 10}%`)
        .join(", ")})`;
    // The middle of the light, in the box's own px.
    const [mx, my] = [x - cx + halfW, y - cy + halfH];
    const half = halfX || halfY;
    if (!half) return [round(mx, my)];
    const [m, across, w] = halfX ? [mx, my, 2 * halfW] : [my, mx, 2 * halfH];
    // Where the pieces meet, in whole px within the box, so that no seam shows.
    const [from, to] = [m - half, m + half].map((v) => Math.round(Math.min(Math.max(v, 0), w)));
    const reach = halfX ? full : full * wide;
    const sides = [...stops].reverse().map(([c, t]) => [c, across - t * reach] as const);
    const others = stops.map(([c, t]) => [c, across + t * reach] as const);
    const piece = (start = 0, end = 0, image = (_: number) => "") => {
      if (end <= start) return [];
      const [at, size] = [px(start), px(end - start)];
      const where = halfX ? `${at} 0 / ${size} 100%` : `0 ${at} / 100% ${size}`;
      return [`${image(start)} ${where} no-repeat`];
    };
    const cap = (end: number) => (start: number) =>
      halfX ? round(end - start, my) : round(mx, end - start);
    return [
      ...piece(0, from, cap(m - half)),
      ...piece(
        from,
        to,
        () =>
          `linear-gradient(${halfX ? "180deg" : "90deg"}, ${[...sides, ...others]
            .map(([c, v]) => `${c} ${px(v)}`)
            .join(", ")})`,
      ),
      ...piece(to, w, cap(m + half)),
    ];
  });
}

/**
 * A light as a line with a thickness, from its middle: level (halfX) or upright
 * (halfY), or neither for a point, which one at a slant is taken for.
 */
function capsule(l: PointLight | SpotLight | AreaLight | TubeLight, cx: number, cy: number) {
  const at = { x: 0, y: 0, halfX: 0, halfY: 0, thick: 0 };
  let along: Pair;
  if (l.type === "tube") {
    Object.assign(at, { x: (l.x1 + l.x2) / 2, y: (l.y1 + l.y2) / 2 });
    along = [(l.x2 - l.x1) / 2, (l.y2 - l.y1) / 2];
  } else {
    Object.assign(at, { x: l.x, y: l.y });
    if (l.type !== "area") return at;
    const [long, short] = [Math.max(l.width, l.depth), Math.min(l.width, l.depth)];
    const turn = ((l.angle + (l.width < l.depth ? 90 : 0)) * Math.PI) / 180;
    at.thick = short / 2;
    along = [(Math.cos(turn) * (long - short)) / 2, (Math.sin(turn) * (long - short)) / 2];
  }
  const [ax, ay] = along.map(Math.abs) as [number, number];
  if (ay <= 0.1 * ax) at.halfX = ax;
  else if (ax <= 0.1 * ay) at.halfY = ay;
  else {
    const t = ((cx - at.x) * along[0] + (cy - at.y) * along[1]) / (ax * ax + ay * ay);
    const near = Math.min(Math.max(t, -1), 1);
    at.x += along[0] * near;
    at.y += along[1] * near;
  }
  return at;
}

interface Textured {
  el: HTMLElement;
  box: { cx: number; cy: number; halfW?: number; halfH?: number } | null;
  texture: string;
  /** Its material, if a lamp shows in it (sheenOf). */
  shine?: Shine | null;
  /** How high it is. */
  z?: number;
}

/** The unit vector to the light that shows most on an element, and how bright it is; null: only sky. */
export function lightOn(lights: readonly Light[], box: Textured["box"]): number[] | null {
  let best: number[] | null = null;
  let most = 0;
  for (const l of lights) {
    let to: number[];
    if (l.type === "directional") {
      const [sx, sy] = shadowStep(l); // away from it, per px of height
      const len = Math.hypot(sx, sy, 1);
      to = [-sx / len, -sy / len, 1 / len];
    } else if ("x" in l && box) {
      const d = [l.x - box.cx, l.y - box.cy, l.height];
      const len = Math.hypot(...d);
      to = d.map((v) => v / len);
    } else continue;
    const shows = l.strength * Math.min(l.intensity, 1.5);
    if (shows <= most) continue;
    most = shows;
    best = [...to, Math.min(l.intensity, 1.5)];
  }
  return best;
}

/** BOW in shadows.wgsl: how far metal leans out at the middle of each side. */
const BOW = 0.18;
/** A metal's rim (MATERIALS), and RIM_SHADE of it. */
const METAL_LIGHT = 0.8;
const METAL_SHADE = 0.8 * 0.35;

/**
 * A metal's face, light on the side of the light and dark on the other, as a
 * gradient (roadmap 92.5). With the normal leaning out evenly, BOW · (x / half
 * the width, y / half the height), a light from (lx, ly) gives BOW · (lx x/w +
 * ly y/h) more: the same along straight lines, and most and least at two
 * corners, which is where a CSS gradient of that angle starts and ends.
 */
export function metalFace(
  [lx = 0, ly = 0, , bright = 1]: readonly number[],
  { halfW = 1, halfH = 1 }: { halfW?: number; halfH?: number },
): string {
  const most = BOW * (Math.abs(lx) + Math.abs(ly));
  // The gradient runs away from the light. (Its angles go clockwise from up.)
  const to = (Math.atan2(-lx / halfW, ly / halfH) * 180) / Math.PI;
  // (In steps, so that like ones share a rule.)
  const angle = (Math.round(to / 5) * 5 + 360) % 360;
  const share = (v: number) => Math.round(v * 200) / 200;
  const light = share(most * METAL_LIGHT * bright * 0.6); // (white, not the metal's own hue)
  const shade = share(most * METAL_SHADE * Math.min(1.25 * bright, 1));
  return `linear-gradient(${angle}deg, rgb(255 255 255 / ${light}), rgb(255 255 255 / 0) 50%, rgb(0 0 0 / 0) 50%, rgb(0 0 0 / ${shade}))`;
}

/** Dots to a cell, at most: a dent of 26 px needs no more of them than a pebble. */
const DOTS = 18;
/** A tile's slopes, two numbers a dot: the same whatever the light, so they are kept. */
const reliefs = new Map<string, Float32Array>();
export function relief(kind: number, cells: number, dots: number): Float32Array {
  const key = `${kind},${dots}`;
  let all = reliefs.get(key);
  if (!all) {
    all = new Float32Array(2 * dots * dots);
    for (let i = 0; i < dots * dots; i++) {
      const at = grain(
        kind,
        ((i % dots) + 0.5) * (cells / dots),
        (Math.floor(i / dots) + 0.5) * (cells / dots),
        cells,
      );
      all.set(at, 2 * i);
    }
    reliefs.set(key, all);
  }
  return all;
}

const tiles = new Map<string, string>();
/** The tile as the rest of a `background`, one for each texture and direction (in steps, so they are shared). */
function tile(code: number, light: readonly number[]): string {
  const [x = 0, y = 0, z = 1, bright = 1] = light;
  const turn = Math.round(Math.atan2(y, x) / (Math.PI / 12)); // 15°
  const up = Math.min(Math.max(Math.round(Math.asin(z) / (Math.PI / 24)), 1), 12); // 7.5°
  const gain = Math.round(bright * 5) / 5;
  const key = [code, turn, up, gain].join();
  const known = tiles.get(key);
  if (known !== undefined) return known;
  const kind = (code - 1) % TEXTURES.length;
  const px = (CELL[kind] ?? 10) * (SIZE[Math.floor((code - 1) / TEXTURES.length)] ?? 1);
  const cells = CELLS[kind] ?? 10;
  const side = Math.round(px * cells);
  const dots = Math.min(side * (window.devicePixelRatio > 1 ? 2 : 1), cells * DOTS);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = dots;
  const ctx = canvas.getContext?.("2d");
  let made = "";
  if (ctx) {
    const [a, e] = [(turn * Math.PI) / 12, (up * Math.PI) / 24];
    const to = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
    const slopes = relief(kind, cells, dots);
    const image = ctx.createImageData(dots, dots);
    for (let i = 0; i < dots * dots; i++) {
      const more = leanLight([slopes[2 * i] ?? 0, slopes[2 * i + 1] ?? 0], to);
      const level = more > 0 ? 255 : 0;
      // (The shade as in shadows.wgsl: in full from an intensity of 0.8.)
      const share = Math.min(Math.abs(more) * (more > 0 ? gain : Math.min(1.25 * gain, 1)), 1);
      image.data.set([level, level, level, Math.round(255 * share)], 4 * i);
    }
    ctx.putImageData(image, 0, 0);
    made = `url("${canvas.toDataURL()}") 0 0 / ${side}px ${side}px`;
  }
  if (tiles.size >= 24) tiles.clear(); // a lamp that is dragged about
  tiles.set(key, made);
  return made;
}

const MARK = "data-penumbra-grain";

export function createCssTextures() {
  const style = document.createElement("style");
  // Elements with a picture or a gradient of their own keep it, and no grain.
  const own = new WeakSet<HTMLElement>();
  let marked = new Set<HTMLElement>();
  let playing: typeof import("./css-live.ts") | undefined;
  return {
    /** Draws every element's texture for the lights as they are. */
    paint(
      all: readonly Textured[],
      lights: readonly Light[],
      floor?: string,
      live?: typeof import("./css-live.ts"),
    ) {
      const rules = new Map<string, number>();
      const now = new Set<HTMLElement>();
      // The page's own (SceneOptions.floor) goes where its colour is: on
      // <html> and <body>, each if it has one, else on the body, whose
      // background the browser then paints over the whole page. A lamp is
      // taken to be seen from the page's middle. (Asked for only if there is one:
      // it lays the page out, at each frame of a scroll.)
      const html = document.documentElement;
      const coloured = (el: HTMLElement) =>
        !/, 0\)|transparent/.test(getComputedStyle(el).backgroundColor);
      const grounds = floor ? [html, document.body].filter(coloured) : [];
      const middle = floor ? { cx: html.scrollWidth / 2, cy: html.scrollHeight / 2 } : null;
      const page: Textured[] = floor
        ? (grounds.length ? grounds : [document.body]).map((el) => ({
            el,
            box: middle,
            texture: floor,
          }))
        : [];
      for (const { el, box, texture, shine, z = 0 } of [...page, ...all]) {
        const code = textureCode(texture);
        const metal = texture === METAL_FACE;
        if (!(code || metal || shine) || own.has(el)) continue;
        if (!marked.has(el) && getComputedStyle(el).backgroundImage !== "none") {
          own.add(el);
          continue;
        }
        const light = lightOn(lights, box);
        const face = light && (metal ? metalFace(light, box ?? {}) : code ? tile(code, light) : "");
        const sheen = shine && box ? sheenOf(shine, box, z, lights) : [];
        // The sheens on top. (`|` between: a gradient has commas of its own.)
        const image = [...sheen, ...(face ? [face] : [])].join("|");
        if (!image) continue;
        if (!rules.has(image)) rules.set(image, rules.size);
        const id = String(rules.get(image));
        if (el.getAttribute(MARK) !== id) el.setAttribute(MARK, id);
        now.add(el);
        live?.playLive(el, sheen.join(), true, "shine");
      }
      for (const el of marked)
        if (!now.has(el)) {
          el.removeAttribute(MARK);
          live?.playLive(el, "", true, "shine");
        }
      playing = live;
      marked = now;
      // In the fallback's layer, where !important goes over a `background`
      // of the page's that names a colour alone and so clears the image.
      const text = [...rules]
        .map(([image, id]) => {
          const layers = image
            .split("|")
            .map((layer) => layer.split(/(?<=\)) (?=\d+(?:px)? \d+(?:px)? \/)/));
          const url = layers.map(([picture]) => picture).join(", ");
          // (A round sheen and a metal's face cover it once: all the defaults.)
          const [at, size] = [0, 1].map((k) =>
            layers
              .map(
                ([, rest]) =>
                  rest?.split(" / ")[k]?.replace(" no-repeat", "") ?? (k ? "auto" : "0 0"),
              )
              .join(", "),
          );
          const again = layers.map(([, rest]) => (rest?.includes("no-") ? "no-repeat" : "repeat"));
          return `[${MARK}="${id}"] { background-image: ${url} !important; background-position: ${at} !important; background-size: ${size} !important; background-repeat: ${again.join(", ")} !important; }`;
        })
        .join("\n");
      const wrote =
        text && `@layer penumbra {\n@media screen and (forced-colors: none) {\n${text}\n}\n}`;
      if (style.textContent !== wrote) style.textContent = wrote;
      if (!style.isConnected) document.head.append(style);
    },
    destroy() {
      for (const el of marked) {
        el.removeAttribute(MARK);
        playing?.playLive(el, "", true, "shine");
      }
      style.remove();
    },
  };
}
