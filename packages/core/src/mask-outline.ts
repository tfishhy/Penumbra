// The outline CSS gives a box when it is no rounded rectangle: cut by a
// `clip-path` or a `mask`, with corners cut off, notched or scooped (`corner-shape`), or
// with elliptical ones (`border-radius: 50%` on an oblong, a blob), or that
// of a piece of text over several lines, a box on each. Drawn as
// an SVG for the shape atlas (mask.ts). Loaded with a page's first shape.
//
// As for the other shapes, nothing on the page is read back: the box's edge
// is a path made here from its computed style, and the browser itself cuts it
// with the element's own `clip-path`, which works on an SVG path as it does on
// a box. So every form of it comes out as on the page.

import { parseColor } from "./material.ts";

type Sides = [number, number, number, number];

/** [across, down] of each corner in px, in CSS order, and how it is bent. */
export interface Corner {
  rx: number;
  ry: number;
  /** superellipse(k): 1 round, 2 a squircle, 0 straight, below 0 hollow. */
  bend: number;
}

/** The k of a computed `superellipse(k)`; round where there is no such property. */
export const bendOf = (css: string | undefined): number =>
  css ? Number(css.slice(13, -1).replace("inf", "Inf")) : 1;

/**
 * A quarter of a superellipse, from (0, 1) to (1, 0) round the corner at
 * (0, 0): x is how far along the first side is left, y along the second.
 *
 * With n = 2^|k|, the points of |u|ⁿ + |v|ⁿ = 1 around the corner's inner
 * end (1, 1) bulge out to the corner: n = 2 is a circle, 1 a straight line,
 * ∞ the corner itself. A negative k is the same curve turned about, hollow:
 * around the corner (0, 0).
 */
export function cornerCurve(bend: number, steps = 24): [number, number][] {
  if (bend === Number.POSITIVE_INFINITY) return [[0, 0]];
  if (bend === Number.NEGATIVE_INFINITY) return [[1, 1]];
  const e = 2 / 2 ** Math.abs(bend);
  return Array.from({ length: bend === 0 ? 0 : steps - 1 }, (_, i) => {
    const t = ((i + 1) / steps) * (Math.PI / 2);
    // u falls from 1 to 0 while v rises: both on the superellipse.
    const u = Math.cos(t) ** e;
    const v = Math.sin(t) ** e;
    return bend > 0 ? [1 - u, 1 - v] : [v, u];
  });
}

/** How much smaller CSS makes corners that would overlap, all alike (Backgrounds 5.5): at most 1. */
const fitOf = (w: number, h: number, corners: readonly Corner[]) => {
  const [tl, tr, br, bl] = corners as [Corner, Corner, Corner, Corner];
  return Math.min(
    1,
    w / (tl.rx + tr.rx || 1),
    w / (bl.rx + br.rx || 1),
    h / (tl.ry + bl.ry || 1),
    h / (tr.ry + br.ry || 1),
  );
};

/** A box's edge as an SVG path, clockwise from the top-left corner, which is at (left, top). */
export function outlinePath(
  w: number,
  h: number,
  corners: readonly Corner[],
  left = 0,
  top = 0,
): string {
  const [tl, tr, br, bl] = corners as [Corner, Corner, Corner, Corner];
  const fit = fitOf(w, h, corners);
  // Each corner: where it is, and which way its two sides run from it. The
  // curve starts on the side the path comes along.
  const at = [
    [tl, 0, 0, 1, 1],
    [tr, w, 0, -1, 1],
    [br, w, h, -1, -1],
    [bl, 0, h, 1, -1],
  ] as const;
  const points = at.flatMap(([c, x, y, sx, sy], i) => {
    const rx = c.rx * fit;
    const ry = c.ry * fit;
    const curve: [number, number][] = [[0, 1], ...cornerCurve(c.bend), [1, 0]];
    // (Clockwise, the path comes up the left side but along the top: every
    // other corner is walked the other way.)
    if (i % 2) curve.reverse();
    return curve.map(
      ([a, b]) => `${+(left + x + sx * a * rx).toFixed(2)} ${+(top + y + sy * b * ry).toFixed(2)}`,
    );
  });
  return `M${points.join("L")}Z`;
}

/**
 * The edge inside of a border (`widths`: top, right, bottom, left), as a path
 * going the same way round: with the outer one and the even-odd rule, what is
 * between them is the border alone. A corner is rounded inside by what is left
 * of its radii, as CSS has it.
 */
export function innerPath(
  w: number,
  h: number,
  corners: readonly Corner[],
  [t, r, b, l]: readonly [number, number, number, number],
): string {
  if (w - l - r <= 0 || h - t - b <= 0) return ""; // all border
  const across = [l, r, r, l];
  const down = [t, t, b, b];
  const inner = corners.map((c, i) => {
    const rx = Math.max(c.rx - (across[i] as number), 0);
    const ry = Math.max(c.ry - (down[i] as number), 0);
    return rx && ry ? { rx, ry, bend: c.bend } : { rx: 0, ry: 0, bend: 1 };
  });
  return outlinePath(w - l - r, h - t - b, inner, l, t);
}

/**
 * Where the sides of a border that are there (`seen`) are, or "" if all are:
 * two sides meet along a line from the box's corner through the corner of what
 * is inside (a mitre), here drawn on to the middle of the box.
 */
export function sidesPath(
  w: number,
  h: number,
  [t, r, b, l]: readonly [number, number, number, number],
  seen: readonly boolean[],
): string {
  if (seen.every(Boolean)) return "";
  const corner = (x: number, y: number, dx: number, dy: number) => {
    const k = Math.min(dx ? w / 2 / dx : 1e9, dy ? h / 2 / dy : 1e9);
    return [
      [x, y],
      [x + (x ? -1 : 1) * dx * k, y + (y ? -1 : 1) * dy * k],
    ] as const;
  };
  const at = [corner(0, 0, l, t), corner(w, 0, r, t), corner(w, h, r, b), corner(0, h, l, b)];
  return seen
    .map((is, i) => {
      if (!is) return "";
      const [a, b] = [at[i], at[(i + 1) % 4]] as [(typeof at)[0], (typeof at)[0]];
      return `M${[a[0], b[0], b[1], a[1]].map((p) => p.map((v) => +v.toFixed(2)).join(" ")).join("L")}Z`;
    })
    .join("");
}

/** Drawn at this many px per CSS px. */
const SCALE = 2;

/**
 * How much smaller a round corner is that passes for one bent by k. With
 * n = 2^k, a corner of radius r stays r · (1 − 2^(−1/n)) from the box's corner
 * on each axis, and a circle (n = 2) 0.293 r: a squircle is a circle of 0.54
 * of its radius, and nowhere more than about 1 % of r beside it. (A little
 * larger, by the power, which is 1 for a circle: where the box went on past
 * the element, the page unlit there was a bright line.)
 */
export const roundFor = (bend: number): number => ((1 - 2 ** -(2 ** -bend)) / 0.2929) ** 0.93;

/** Whether a corner is far enough from any round one to need drawing. */
const isBent = ({ rx, ry, bend }: Corner) =>
  rx > 0 && (Math.abs(rx - ry) > 1 || bend < 0.5 || (bend < 9 && rx * Math.abs(bend - 1) > 30));

export interface Outline {
  /** An SVG of it, to be drawn as an image. */
  svg?: string;
  /** The same as a path for an SVG in the page itself. */
  path?: string;
  /** Without either: how much smaller each corner's radius is. */
  round: number[];
}

/**
 * The element's outline as an SVG, in the px of its layout; or none, if a box
 * will do, and by how much its corners' radii change then (`round`). `skew`: how
 * CSS slants it, for one drawn in its bounding box.
 */
export function outlineOf(el: HTMLElement, skew?: DOMMatrix): Outline {
  const style = getComputedStyle(el);
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const px = (css: string | undefined, of: number) =>
    (Number.parseFloat(css ?? "") || 0) * (css?.endsWith("%") ? of / 100 : 1);
  const cornersOf = (w: number, h: number): Corner[] =>
    (["TopLeft", "TopRight", "BottomRight", "BottomLeft"] as const).map((c) => {
      const [across, down] = style[`border${c}Radius`].split(" ");
      return {
        rx: px(across, w),
        ry: px(down ?? across, h),
        bend: bendOf((style as unknown as Record<string, string>)[`corner${c}Shape`]),
      };
    });
  const corners = cornersOf(w, h);
  const clip = style.clipPath || "none";
  // A mask of gradients works on a path as well (a perforated edge, a fade). One
  // with an image doesn't: an SVG drawn as an image loads nothing.
  const mask = /^$|none|url\(/.test(style.maskImage ?? "") ? "" : style.mask;
  // Text over several lines has a box on each. It is one box cut up, with its
  // corners at its two ends, or with `box-decoration-break: clone` each line's. A
  // card broken over columns is cut the other way: its top is in the first.
  const lines = [...el.getClientRects()].filter((r) => r.width > 0);
  let path = outlinePath(w, h, corners);
  // Only its border (data-depth-shape="frame"): the box less what is inside.
  const frame = el.dataset.depthShape === "frame";
  let sides = "";
  if (frame) {
    const names = ["Top", "Right", "Bottom", "Left"] as const;
    const widths = names.map((n) => px(style[`border${n}Width`], 0)) as Sides;
    path += innerPath(w, h, corners, widths);
    sides = sidesPath(
      w,
      h,
      widths,
      names.map((n) => !!parseColor(style[`border${n}Color`])),
    );
  }
  const heading = el.tagName === "FIELDSET" && el.querySelector(":scope > legend");
  const legend = heading
    ? ((heading as HTMLElement).offsetHeight - Number.parseFloat(style.borderTopWidth)) / 2
    : 0;
  if (frame) {
    // (It is its border, whatever box or lines it has.)
  } else if (lines.length > 1) {
    const all = el.getBoundingClientRect();
    const k = w / all.width || 1; // (scaled by a transform or a zoom)
    const clone =
      style.getPropertyValue("box-decoration-break") === "clone" ||
      style.getPropertyValue("-webkit-box-decoration-break") === "clone";
    // The corners of the first piece.
    const from = style.display !== "inline" ? [0, 1] : style.direction === "rtl" ? [1, 2] : [0, 3];
    path = lines
      .map((r, i) => {
        const [rw, rh] = [r.width * k, r.height * k];
        const own = cornersOf(rw, rh).map((c, j) => {
          const kept = from.includes(j) ? i === 0 : i === lines.length - 1;
          return clone || kept ? c : { rx: 0, ry: 0, bend: 1 };
        });
        return outlinePath(rw, rh, own, (r.left - all.left) * k, (r.top - all.top) * k);
      })
      .join("");
  } else if (legend > 0) {
    // A fieldset is drawn from the middle of its legend's height down.
    path = outlinePath(w, h - legend, cornersOf(w, h - legend), 0, legend);
  } else if (
    clip === "none" &&
    !mask &&
    !skew &&
    !corners.some(isBent) &&
    // A corner may take up a whole side (a half circle); the shaders' box has
    // half of one at most.
    2 * Math.max(...corners.map((c) => c.rx)) * fitOf(w, h, corners) <= Math.min(w, h) + 2
  ) {
    return { round: corners.map((c) => roundFor(c.bend)) };
  }
  // A clip from the page's own SVG comes along.
  const id = /^url\("?.*#([^")]+)/.exec(clip)?.[1];
  const own = id && document.getElementById(id);
  // (An id for the sides: each SVG is a document of its own or, without
  // WebGPU, one of several in the page, where alike ones share it.)
  const mitre = sides && `sides-${sides.replace(/[^\d]+/g, "-")}`;
  const def = own ? new XMLSerializer().serializeToString(own) : "";
  // (The page's own clip by its bare name: in here it is by itself.)
  const css = `clip-path:${own ? `url(#${id})` : clip}${mask && `;mask:${mask}`}`;
  const quoted = css.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  let drawn = `<path d="${path}"${frame ? ' fill-rule="evenodd"' : ""} style="${quoted}"/>`;
  if (mitre)
    drawn = `<clipPath id="${mitre}"><path d="${sides}"/></clipPath><g clip-path="url(#${mitre})">${drawn}</g>`;
  if (skew) {
    // In its bounding box, about the middle of both.
    const { a, b, c, d } = skew;
    const [W, H] = [Math.abs(a) * w + Math.abs(c) * h, Math.abs(b) * w + Math.abs(d) * h];
    const [x, y] = [(W - a * w - c * h) / 2, (H - b * w - d * h) / 2];
    const turned = `<g transform="matrix(${[a, b, c, d, x, y].map((v) => +v.toFixed(4)).join(" ")})">${drawn}</g>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}">${def}${turned}</svg>`;
    return { svg, path: drawn, round: [] };
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * SCALE}" height="${h * SCALE}" viewBox="0 0 ${w} ${h}">${def}${drawn}</svg>`;
  return { svg, path: drawn, round: [] };
}
