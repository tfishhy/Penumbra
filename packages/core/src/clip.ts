// What a clipping ancestor (`overflow`) leaves of an element: the box that is
// seen of it, and the corners of that. Loaded with a page's first lit element
// that has one.
import { cornersOf, radiusIn } from "./corners.ts";
import { type Fade, fadeOf } from "./mask-fade.ts";
import { insideOf, scaleOf } from "./scroll-box.ts";
import type { Slab } from "./slab.ts";

type Box = { left: number; top: number; right: number; bottom: number };
// A box as its sides, in the order left, top, right, bottom: then corner i of
// `border-radius` (from the top left, clockwise) is between sides i and i + 1.
type Sides = [number, number, number, number];
const sidesOf = (b: Box): Sides => [b.left, b.top, b.right, b.bottom];

/** How much of a corner's arc is gone, for each px that is cut off beside it. */
const ARC = 1.7;
/** The corners that are left of an element's own. */
export type Corners = (own: number[]) => number[];

/** What is needed of a lit element (dom-sync.ts has the rest). */
interface Clipped {
  el: Element;
  clippers: readonly Element[];
  /** Set by raise in popups.ts, for its slab. */
  nr?: number | undefined;
  within?: number | undefined;
}

/** How far a list that isn't lit goes on past the sides that cut nothing, px. */
const PAST = 400;

export interface Clips {
  /**
   * What the clippers of `e` show of its box `r`, and its corners; null for nothing.
   * `whole`: all of it, if any (what is turned, or a shape, can't be cut to a box).
   */
  cut(e: Clipped, r: Box, whole: boolean): [DOMRect, Corners] | [] | null;
  /**
   * The slabs of `all`, with one before them for each box that cuts some: those
   * are to be seen only in there (Slab.within), and those that were cut to a box
   * say what they are in whole (Slab.whole). A list that isn't lit ends so only on the
   * sides that cut something, and goes on past the others: a row of faces that
   * is scrolled sideways has its shadows below it, the last one's too.
   * Level with the page and clear, such a slab is no surface itself.
   */
  framed(all: readonly Clipped[], slabs: (Slab | null)[], x: number, y: number): (Slab | null)[];
  /** They are measured again: at the start of each read. */
  forget(): void;
}

export function createClips(): Clips {
  /**
   * What a clipping ancestor shows (its padding box, inside its borders and
   * scrollbars): its sides in viewport px, and its corners' radii in there.
   */
  const clips = new Map<Element, [sides: Sides, radii: number[]]>();
  /** Those of them whose ends fade (mask-fade.ts), and the box of each. */
  const fades = new Map<Element, [Fade, DOMRect]>();
  const clipOf = (c: Element) => {
    let clip = clips.get(c);
    if (!clip) {
      const box = c.getBoundingClientRect();
      const [k] = scaleOf(c, box);
      const style = getComputedStyle(c);
      const fade = fadeOf(style);
      if (fade) fades.set(c, [fade, box]);
      clip = [
        insideOf(c, box) ?? sidesOf(box),
        cornersOf(style).map((css) => (radiusIn(css, c.clientWidth) - c.clientLeft) * k),
      ];
      clips.set(c, clip);
    }
    return clip;
  };
  /** The sides of `own` that `clippers` leave. */
  const seenOf = (clippers: readonly Element[], own: Sides) => {
    const seen = [...own] as Sides;
    for (const c of clippers)
      clipOf(c)[0].forEach((v, i) => {
        seen[i] = Math[i < 2 ? "max" : "min"](seen[i] as number, v);
      });
    return seen;
  };
  /** Those that are cut: their sides, what is seen of them, and the corners they have. */
  const parts = new WeakMap<Element, { own: Sides; seen: Sides; radii?: number[] }>();
  /**
   * The corners of `seen`, of a box with these radii: less round where it is cut
   * beside them, and as round as a clipper's where that cuts it.
   */
  const cornersIn = (
    clippers: readonly Element[],
    own: Sides,
    seen: Sides,
    radii: readonly number[],
  ) => {
    const beside = (off: readonly number[], i: number) =>
      ARC * ((off[i] as number) + (off[(i + 1) % 4] as number));
    // A corner is less round where some of it is cut off. (A circle that
    // lacks a little at its bottom has no straight sides there yet.)
    const gone = seen.map((v, i) => Math.abs(v - own[i as 0]));
    const left4 = radii.map((v, i) => Math.max(v - beside(gone, i), 0));
    // And where a rounded corner of what the element is in cuts it, as round
    // as that. Off that corner, along a side, less of its arc is left.
    for (const c of clippers) {
      const [clip, round] = clipOf(c);
      const off = seen.map((v, i) => Math.abs(v - clip[i as 0]));
      round.forEach((v, i) => {
        left4[i] = Math.max(left4[i] as number, v - beside(off, i));
      });
    }
    return left4;
  };
  return {
    forget() {
      clips.clear();
      fades.clear();
    },
    framed(all, slabs, x, y) {
      const boxes = new Map<string, Slab>();
      const made = all.map(({ el, clippers, nr, within }, i) => {
        const slab = slabs[i] && { ...slabs[i], nr, within };
        for (const c of slab && fades.size ? clippers : []) {
          const [fade, b] = fades.get(c) ?? [];
          if (!slab || !fade || !b) continue;
          // (Its middle, on the screen.)
          const cx = slab.x + slab.width / 2 - (slab.fixed ? 0 : x);
          const cy = slab.y + slab.height / 2 - (slab.fixed ? 0 : y);
          slab.opacity = (slab.opacity ?? 1) * fade(cx - b.left, cy - b.top, b.width, b.height);
        }
        const part = parts.get(el);
        const [box] = clippers;
        if (!slab || !part || !box) return slab ?? null;
        const { own, seen, radii } = part;
        const cuts = seen.map((v, side) => Math.abs(v - own[side as 0]) > 0.5);
        const room = sidesOf(box.getBoundingClientRect());
        const list = seenOf(clippers, room);
        const [left, top, right, bottom] = list.map((v, side) =>
          cuts[side] || slab.within ? v : side < 2 ? v - PAST : v + PAST,
        ) as Sides;
        const key = [left, top, right, bottom, slab.fixed].join();
        let frame = boxes.get(key);
        if (!frame) {
          frame = {
            x: left + (slab.fixed ? 0 : x),
            y: top + (slab.fixed ? 0 : y),
            width: right - left,
            height: bottom - top,
            radius: 0,
            radii: cornersIn(clippers, room, list, [0, 0, 0, 0]).map((v, k) =>
              slab.within || (cuts[k] && cuts[(k + 1) % 4]) ? v : 0,
            ) as unknown as NonNullable<Slab["radii"]>,
            z: 0,
            opacity: 0,
            fixed: slab.fixed ?? false,
            // (Those that are lit count up from 1: raise in popups.ts.)
            nr: 31 - (boxes.size % 31),
          };
          boxes.set(key, frame);
        }
        const framed: Slab = { ...slab, within: frame.nr };
        if (radii)
          framed.whole = {
            x: slab.x + own[0] - seen[0],
            y: slab.y + own[1] - seen[1],
            width: own[2] - own[0],
            height: own[3] - own[1],
            radii: radii as unknown as NonNullable<Slab["radii"]>,
          };
        return framed;
      });
      return [...boxes.values(), ...made];
    },
    cut({ el, clippers }, r, whole) {
      const own = sidesOf(r);
      const seen = seenOf(clippers, own);
      const [left, top, right, bottom] = seen;
      parts.delete(el);
      if (right - left < 0.5 || bottom - top < 0.5) return null;
      const part: { own: Sides; seen: Sides; radii?: number[] } = { own, seen };
      if (seen.some((v, i) => Math.abs(v - own[i as 0]) > 0.5)) parts.set(el, part);
      if (whole) return [];
      return [
        new DOMRect(left, top, right - left, bottom - top),
        (radii) => {
          part.radii = radii;
          return cornersIn(clippers, own, seen, radii);
        },
      ];
    },
  };
}
