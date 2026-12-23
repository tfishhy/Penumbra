// What a clipping ancestor (`overflow`) leaves of an element: the box that is
// seen of it, and the corners of that. Loaded with a page's first lit element
// that has one.
import { zoomOf } from "./anchor.ts";
import { cornersOf, radiusIn } from "./corners.ts";

type Box = { left: number; top: number; right: number; bottom: number };
// A box as its sides, in the order left, top, right, bottom: then corner i of
// `border-radius` (from the top left, clockwise) is between sides i and i + 1.
type Sides = [number, number, number, number];
const sidesOf = (b: Box): Sides => [b.left, b.top, b.right, b.bottom];

/** How much of a corner's arc is gone, for each px that is cut off beside it. */
const ARC = 1.7;
/** The corners that are left of an element's own. */
export type Corners = (own: number[]) => number[];

export interface Clips {
  /**
   * What `clippers` show of the box `r`, and its corners; null for nothing.
   * `whole`: all of it, if any (what is turned, or a shape, can't be cut to a box).
   */
  cut(clippers: readonly Element[], r: Box, whole: boolean): [DOMRect, Corners] | [] | null;
  /** They are measured again: at the start of each read. */
  forget(): void;
}

export function createClips(): Clips {
  /**
   * What a clipping ancestor shows (its padding box, inside its borders and
   * scrollbars): its sides in viewport px, and its corners' radii in there.
   */
  const clips = new Map<Element, [sides: Sides, radii: number[]]>();
  const clipOf = (c: Element) => {
    let clip = clips.get(c);
    if (!clip) {
      const sides = sidesOf(c.getBoundingClientRect());
      const k = zoomOf(c);
      const x = sides[0] + c.clientLeft * k;
      const y = sides[1] + c.clientTop * k;
      clip = [
        // clientWidth is 0 for inline elements, which don't clip.
        c.clientWidth > 0 || c.clientHeight > 0
          ? [x, y, x + c.clientWidth * k, y + c.clientHeight * k]
          : sides,
        cornersOf(getComputedStyle(c)).map(
          (css) => (radiusIn(css, c.clientWidth) - c.clientLeft) * k,
        ),
      ];
      clips.set(c, clip);
    }
    return clip;
  };
  return {
    forget: () => clips.clear(),
    cut(clippers, r, whole) {
      const own = sidesOf(r);
      const seen = [...own] as Sides;
      for (const c of clippers)
        clipOf(c)[0].forEach((v, i) => {
          seen[i] = Math[i < 2 ? "max" : "min"](seen[i] as number, v);
        });
      const [left, top, right, bottom] = seen;
      if (right - left < 0.5 || bottom - top < 0.5) return null;
      if (whole) return [];
      return [
        new DOMRect(left, top, right - left, bottom - top),
        (radii) => {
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
        },
      ];
    },
  };
}
