// What stays while the page scrolls (a header, a sidebar, a dialog), over lit
// elements and without WebGPU. The lamps' layers are cut out round what is lit and
// scroll with the page, so those cut-outs ran across it. Loaded with css-covers.ts.
//
// To cut them anew at each step of a scroll would repaint the layers each time, and
// a step late. Nor can CSS show a part of something that scrolls through a window
// that doesn't. But the other way round it can: a mask that scrolls cuts what is
// fixed inside of it too. So each layer with cut-outs gets a patch over it, which
// is cut to those and has in it
//
//   - the layer once more, whole: what is missing in the cut-outs;
//   - over that a fixed sheet, white, with a window for each bar.
//
// The patch multiplies what is under it, so where it is white it changes nothing:
// it shows in the cut-outs, and of those only under a bar. (A layer that adds light
// on a dark page is screened over it, and the sheet is black.) As the page scrolls
// nothing is painted anew, and the browser moves it all between two frames.
//
// It mixes each px of a patch with the page, though: over the whole screen that
// tripled what a scrolled frame costs where no graphics card helps. So a patch is
// clipped to a band around the bars, which follows them in steps, and there is one
// for those at the top of the screen and one for those at its bottom.

import { insideOf } from "./scroll-box.ts";

/** How far the sheet reaches past the screen, px: a phone's toolbar slides away. */
const PAST = 96;

/** How far the band reaches past the bars, and how near they may come to its edge, px. */
const BAND = 96;
const NEAR = 24;

/** A layer with cut-outs, and what is needed to fill them. */
export interface Cut {
  /** Its element: the patch goes over it, before the next layer. */
  of: HTMLElement;
  /** Its rules without the cut-outs. */
  whole: string;
  /** A mask of the cut-outs. */
  mask: string;
  /** Whether it adds light, on a dark page. */
  adds: boolean;
}

/** Whether an element is there to see. (Safari before 17.4 can't say.) */
export const isSeen = (el: Element) =>
  el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;

/** A bar on the screen, px, its corners from the top left, clockwise. */
export interface Bar {
  x: number;
  y: number;
  w: number;
  h: number;
  radii: readonly number[];
}
/** The outline of a box with such corners, for an SVG or a `clip-path`. */
export type BoxPath = (b: Bar) => string;

/** What is left of a box without another, in up to four. */
const without = (a: Bar, b: Bar): Bar[] => {
  const [l, t] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const [r, d] = [Math.min(a.x + a.w, b.x + b.w), Math.min(a.y + a.h, b.y + b.h)];
  if (l >= r || t >= d) return [a];
  const part = (x: number, y: number, right: number, bottom: number): Bar[] =>
    right > x && bottom > y ? [{ x, y, w: right - x, h: bottom - y, radii: [0, 0, 0, 0] }] : [];
  return [
    ...part(a.x, a.y, a.x + a.w, t),
    ...part(a.x, d, a.x + a.w, a.y + a.h),
    ...part(a.x, t, l, d),
    ...part(r, t, a.x + a.w, d),
  ];
};

/** Each without what those before it have. */
export function apart(bars: readonly Bar[]): Bar[] {
  const out: Bar[] = [];
  for (const bar of bars)
    out.push(...out.reduce((left, b) => left.flatMap((a) => without(a, b)), [bar]));
  return out;
}

/**
 * The sheet's shape: all of a w × h screen and PAST around it, but for the bars.
 * (Even-odd: where two windows lay over each other there would be none.)
 */
export function sheetPath(bars: readonly Bar[], w: number, h: number, path: BoxPath): string {
  const windows = apart(bars).map((b) => path({ ...b, x: b.x + PAST, y: b.y + PAST }));
  return `path(evenodd, "M0 0h${w + 2 * PAST}v${h + 2 * PAST}h${-w - 2 * PAST}z${windows.join("")}")`;
}

/** Left, top, right and bottom, document px. */
type Band = readonly [number, number, number, number];

/**
 * The bands for these bars: one for those that are near each other. Each stays as
 * it `was` until a bar comes near its edge. They never meet, or what is in both
 * would be patched twice: each reaches 2 BAND past its bars at most.
 */
export function bandsOf(bars: readonly Band[], was: readonly Band[]): Band[] {
  const groups: Band[] = [];
  for (const b of [...bars].sort((a, b) => a[1] - b[1])) {
    const last = groups.at(-1);
    if (last && b[1] - last[3] < 4 * BAND)
      groups[groups.length - 1] = [
        Math.min(last[0], b[0]),
        last[1],
        Math.max(last[2], b[2]),
        Math.max(last[3], b[3]),
      ];
    else groups.push(b);
  }
  return groups.map(
    ([l, t, r, b]) =>
      was.find(
        (w) =>
          l === w[0] &&
          r === w[2] &&
          t - NEAR >= w[1] &&
          b + NEAR <= w[3] &&
          w[3] - w[1] <= b - t + 2 * BAND + 1,
      ) ?? [l, t - BAND, r, b + BAND],
  );
}

/** Where the bars are on the screen, for the layers that keep their shadows off them (css-pattern.ts). */
const BARS = "--penumbra-bars";

/**
 * `cornersIn`: the corners of an element that is `w` × `h` px. `layers`: the element that
 * all of the layers are in.
 */
export function createCssBars(
  path: BoxPath,
  cornersIn: (el: Element, w: number, h: number) => readonly number[],
  layers?: HTMLElement,
) {
  /** Of each layer, one for each band. */
  const patches = new Map<HTMLElement, HTMLElement[]>();
  let bars: { el: HTMLElement; radii: readonly number[]; lists: Element[]; place?: string }[] = [];
  /** The boxes that cut a bar: a column that stays in a table is as long as that. */
  const listsOf = (el: Element) => {
    const out: Element[] = [];
    let { position } = getComputedStyle(el);
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (position === "fixed") break;
      const s = getComputedStyle(a);
      if (s.overflow !== "visible") out.push(a);
      position = s.position;
    }
    return out;
  };
  let shape = "";
  let at = "";
  /** The layers' own box, document px. */
  let area = { x: 0, y: 0, w: 0, h: 0 };
  let bands: Band[] = [];
  /** Where the windows have to be. (No style is read: this is done at each step of a scroll.) */
  const read = () => {
    const { clientWidth, clientHeight } = document.documentElement;
    bars.forEach((bar, i) => {
      // (Where its own shadow is in the layers: css-pattern.ts.)
      const { left, top } = bar.el.getBoundingClientRect();
      const place = isSeen(bar.el) ? `${left}px ${top}px` : "-9999px";
      if (bar.place !== place) layers?.style.setProperty(`${BARS}-${i}`, place);
      bar.place = place;
    });
    const seen = bars.flatMap(({ el, radii, lists }) => {
      if (!isSeen(el)) return [];
      const { left: x, top: y, width: w, height: h } = el.getBoundingClientRect();
      let [l, t, r, b] = [x, y, x + w, y + h];
      for (const list of lists) {
        const c = insideOf(list, list.getBoundingClientRect());
        if (c)
          [l, t, r, b] = [
            Math.max(l, c[0]),
            Math.max(t, c[1]),
            Math.min(r, c[2]),
            Math.min(b, c[3]),
          ];
      }
      // (One that isn't stuck yet, far down the page, would make the band as long.)
      if (r <= l || b <= t || b < -BAND || t > clientHeight + BAND) return [];
      const whole = r - l >= w && b - t >= h;
      return [{ x: l, y: t, w: r - l, h: b - t, radii: whole ? radii : [0, 0, 0, 0] }];
    });
    bands = bandsOf(
      seen.map((b) => [b.x + scrollX, b.y + scrollY, b.x + b.w + scrollX, b.y + b.h + scrollY]),
      bands,
    );
    shape = sheetPath(seen, clientWidth, clientHeight, path);
    const own = seen.length ? `path("${apart(seen).map(path).join("")}")` : "inset(50%)";
    if (own !== at) layers?.style.setProperty(BARS, own);
    at = own;
  };
  const put = () => {
    const px = (v: number) => `${Math.max(Math.floor(v), 0)}px`;
    const { x, y, w, h } = area;
    const clips = bands.map(
      ([l, t, r, b]) => `inset(${px(t - y)} ${px(x + w - r)} ${px(y + h - b)} ${px(l - x)})`,
    );
    for (const all of patches.values()) {
      const [first] = all;
      while (first && all.length < clips.length) {
        const more = first.cloneNode(true) as HTMLElement;
        first.after(more);
        all.push(more);
      }
      while (all.length > Math.max(clips.length, 1)) all.pop()?.remove();
      all.forEach((patch, i) => {
        const clip = clips[i] ?? "inset(50%)"; // (no bar on the screen)
        if (patch.dataset.band !== clip) patch.dataset.band = patch.style.clipPath = clip;
        const sheet = patch.lastElementChild as HTMLElement;
        if (sheet.dataset.shape !== shape) sheet.dataset.shape = sheet.style.clipPath = shape;
      });
    }
  };
  return {
    set(next: readonly HTMLElement[]) {
      bars = next.map((el) => ({
        el,
        radii: cornersIn(el, el.offsetWidth, el.offsetHeight),
        lists: listsOf(el),
      }));
      read();
    },
    /** The windows go where the bars are: a sticky one moves until it is stuck. */
    place() {
      if (!bars.length) return;
      read();
      put();
    },
    /** The patches of a layer. */
    over: (of: HTMLElement) => patches.get(of) ?? [],
    /** The rules of the patches for these layers, `at` the layers' own place, `box`. */
    rules(cuts: readonly Cut[], at: string, zIndex: number, box = area): string {
      area = box;
      const wanted = bars.length ? cuts : [];
      for (const [of, all] of patches)
        if (!wanted.some((c) => c.of === of)) {
          for (const patch of all) patch.remove();
          patches.delete(of);
        }
      const out = wanted.map(({ of, whole, mask, adds }) => {
        const name = of.dataset.penumbraLayer ?? "";
        if (!patches.has(of)) {
          const patch = document.createElement("div");
          patch.dataset.penumbraPatch = name;
          // The layer once more, with its fixed part; and the sheet.
          patch.innerHTML = "<div><div></div></div><div></div>";
          of.after(patch);
          patches.set(of, [patch]);
        }
        const self = `[data-penumbra-patch="${name}"]`;
        const level = name === "night" ? zIndex : zIndex - 1;
        const none = adds ? "#000" : "#fff";
        return [
          `${self} { ${at} pointer-events: none; z-index: ${level}; mix-blend-mode: ${adds ? "screen" : "multiply"}; background: ${none};${mask} }`,
          whole.replace(/\[data-penumbra-(layer="\w+"|tint)\]/g, `${self} > :first-child`),
          `${self} > :last-child { position: fixed; inset: ${-PAST}px; z-index: 2147483647; background: ${none}; }`,
        ].join("\n");
      });
      put(); // (as it was measured: here is no time to read)
      return out.join("\n");
    },
  };
}
