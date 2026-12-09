/**
 * Signed distance from point (px, py) to an axis-aligned rounded rectangle
 * centred on the origin (Inigo Quilez's rounded-box SDF, 2D).
 *
 * Negative inside, zero on the edge, positive outside; the magnitude is the
 * exact Euclidean distance to the nearest point of the outline.
 *
 * Derivation, in three steps:
 *  1. Symmetry: a centred rectangle looks the same in all four quadrants, so
 *     fold the point into the first quadrant with abs().
 *  2. Shrink the box by the corner radius r, so that the rounded box is "the
 *     set of points within r of a smaller, sharp box". q = |p| - (b - r) is the
 *     offset of the point from that inner box's corner, per axis.
 *  3. Distance to a sharp box: if q is positive on any axis we are outside and
 *     the distance is length(max(q, 0)); if both are negative we are inside
 *     and the distance is the larger (closest-to-zero) component. Subtracting r
 *     "inflates" the sharp box back out to the rounded one.
 *
 * This TypeScript version is the CPU reference: the WGSL shader implements the
 * same formula, and unit tests pin down its behaviour.
 *
 * @param halfW half the rectangle's width
 * @param halfH half the rectangle's height
 * @param radius corner radius, clamped to [0, min(halfW, halfH)]
 */
export function sdRoundedBox(
  px: number,
  py: number,
  halfW: number,
  halfH: number,
  radius: number,
): number {
  const r = Math.min(Math.max(radius, 0), halfW, halfH);
  const qx = Math.abs(px) - halfW + r;
  const qy = Math.abs(py) - halfH + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}
