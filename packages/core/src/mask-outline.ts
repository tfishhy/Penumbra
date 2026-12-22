// The outline CSS gives a box when it is no rounded rectangle: cut by a
// `clip-path`, with corners cut off, notched or scooped (`corner-shape`), or
// with elliptical ones (`border-radius: 50%` on an oblong, a blob). Drawn as
// an SVG for the shape atlas (mask.ts). Loaded with a page's first shape.
//
// As for the other shapes, nothing on the page is read back: the box's edge
// is a path made here from its computed style, and the browser itself cuts it
// with the element's own `clip-path`, which works on an SVG path as it does on
// a box. So every form of it comes out as on the page.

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

/** The box's edge as an SVG path, clockwise from the top-left corner. */
export function outlinePath(w: number, h: number, corners: readonly Corner[]): string {
  // Radii that would overlap are all made smaller alike (CSS Backgrounds 5.5).
  const [tl, tr, br, bl] = corners as [Corner, Corner, Corner, Corner];
  const fit = Math.min(
    1,
    w / (tl.rx + tr.rx || 1),
    w / (bl.rx + br.rx || 1),
    h / (tl.ry + bl.ry || 1),
    h / (tr.ry + br.ry || 1),
  );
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
      ([a, b]) => `${+(x + sx * a * rx).toFixed(2)} ${+(y + sy * b * ry).toFixed(2)}`,
    );
  });
  return `M${points.join("L")}Z`;
}

/** Drawn at this many px per CSS px. */
const SCALE = 2;

/** An SVG of the element's outline, in the px of its layout. */
export function outlineOf(el: HTMLElement): string {
  const style = getComputedStyle(el);
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const px = (css: string | undefined, of: number) =>
    (Number.parseFloat(css ?? "") || 0) * (css?.endsWith("%") ? of / 100 : 1);
  const corners = (["TopLeft", "TopRight", "BottomRight", "BottomLeft"] as const).map((c) => {
    const [across, down] = style[`border${c}Radius`].split(" ");
    return {
      rx: px(across, w),
      ry: px(down ?? across, h),
      bend: bendOf((style as unknown as Record<string, string>)[`corner${c}Shape`]),
    };
  });
  const clip = style.clipPath || "none";
  // A clip from the page's own SVG comes along.
  const id = /^url\("?.*#([^")]+)/.exec(clip)?.[1];
  const own = id && document.getElementById(id);
  const def = own ? new XMLSerializer().serializeToString(own) : "";
  const value = own ? `url(#${id})` : clip;
  const quoted = value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w * SCALE}" height="${h * SCALE}" viewBox="0 0 ${w} ${h}">${def}<path d="${outlinePath(w, h, corners)}" style="clip-path:${quoted}"/></svg>`;
}
