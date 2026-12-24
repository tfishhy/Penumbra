// A layer in parts, where a list that scrolls cuts holes in it. Loaded with css-covers.ts.

import type { ViewRect, Window4 } from "./css-renderer.ts";

const a3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Those of `rects` that show in a part of a layer, in px from its corner. What
 * cuts them is left out where the part's own edges do that.
 */
export function holesIn(rects: readonly ViewRect[], part: Window4): ViewRect[] {
  const [l, t, r, b] = part;
  // (A part's edges are on whole pixels, a list's may be beside them: partsBy.)
  const by = (v: number, ...edges: number[]) => edges.find((e) => Math.abs(v - e) < 1) ?? v;
  return rects.flatMap((h) => {
    const c = h.clip ?? part;
    const [x0, y0, x1, y1] = [by(c[0], l, r), by(c[1], t, b), by(c[2], r, l), by(c[3], b, t)];
    // (Soft or turned, it reaches further than its box.)
    const far = 3 * (h.blur ?? 0) + (h.turn ? (h.w + h.h) / 2 : 0);
    if (
      Math.max(h.x - far, x0, l) >= Math.min(h.x + h.w + far, x1, r) ||
      Math.max(h.y - far, y0, t) >= Math.min(h.y + h.h + far, y1, b)
    )
      return [];
    const whole = x0 <= l && y0 <= t && x1 >= r && y1 >= b;
    const clip = whole ? undefined : ([x0 - l, y0 - t, x1 - l, y1 - t] as const);
    // (The same one where nothing is: its picture is kept, maskRect.)
    return [l || t || clip || h.clip ? { ...h, x: h.x - l, y: h.y - t, clip } : h];
  });
}

/**
 * A layer of w × h px in five parts: what the list that cuts most of `holes`
 * shows of it, and the four sides around that. Each time a list scrolls, the
 * browser paints each element whose mask has changed, all of it, and that takes
 * as long as it is large. In parts that is the list's. There its edges are
 * the part's, so no hole is cut to a picture of its own, which would be one more
 * to load at each step. None if no list cuts more than one.
 */
export function partsBy(holes: readonly ViewRect[], w: number, h: number, ratio = 1): Window4[] {
  const lists = new Map<string, number>();
  let list: Window4 | undefined;
  let most = 1;
  for (const { clip } of holes) {
    if (!clip) continue;
    const n = (lists.get(`${clip}`) ?? 0) + 1;
    lists.set(`${clip}`, n);
    if (n > most) [most, list] = [n, clip];
  }
  if (!list) return [];
  // (On whole pixels of the screen, as the browser cuts the list.)
  const at = (v: number, most: number) =>
    a3(Math.round(Math.min(Math.max(v, 0), most) * ratio) / ratio);
  const [l, t, r, b] = [at(list[0], w), at(list[1], h), at(list[2], w), at(list[3], h)];
  if (r <= l || b <= t || (r - l) * (b - t) >= w * h) return [];
  return [
    [l, t, r, b],
    [0, 0, w, t],
    [0, t, l, b],
    [r, t, w, b],
    [0, b, w, h],
  ];
}
