// The shadows of tubes, panels and bars without WebGPU, as box-shadows, and of
// elements that glow, which shine as panels: loaded with the first of them.
import { type LightShape, MAX_SHADOW_SCALE } from "./light.ts";

/** As in css-renderer.ts: px of a CSS blur for each px of σ. */
const BLUR_PER_SIGMA = 2;

/** One box-shadow layer, relative to the element: offset, blur σ, spread, opacity share. */
export interface ShadowLayer {
  dx: number;
  dy: number;
  sigma: number;
  spread: number;
  alpha: number;
}

/** Layers in a stretched shadow, at most (each is one more box-shadow). */
const STRETCH_LAYERS = 6;
/** How far a shadow may show beside an element, px, to be drawn as one copy of it. */
const THIN = 12;
/** And how long: the light is about as bright all along it, whatever its radius. */
const NEAR = 32;
/** Layers in a stretched shadow off a corner (roadmap 25.3), at most. */
const STRETCH_CORNER_LAYERS = 10;

/**
 * The shadow of an element under a light with extent (a tube, a panel, an
 * overhead or edge bar) as the GPU draws it (roadmap 16.4). There each
 * receiver point p is lit from the point of the shape nearest to it
 * (lightPoint), which clamps p to the shape *per axis* of the shape's frame
 * (u along it, v across). Whether p is shadowed (the ray to that point
 * crosses the element's top) is then a separate test per axis, so the
 * shadow is the element's extent mapped axis by axis by
 *   f(x) = x                       over the shape (|x| ≤ H: lit from straight above),
 *   f(x) = ±(H + (|x| − H)·s)      beyond its edge (scaled by s about it),
 * s = (h − z_r)/(h − z), H the shape's half extent on that axis (0 across a
 * tube). Beside a tube that stretches a shadow away from it and not along
 * it; off a panel's corner it is a point light at the corner; an element
 * straddling a panel's edge stretches only past the edge.
 * Since f(x) − x never decreases, the mapped interval [f(a), f(b)] is the
 * box's [a, b] shifted by every t in [f(a) − a, f(b) − b]: the shadow is
 * the box translated over a rectangle of offsets. CSS spread is the same on
 * all sides, so it covers that rectangle's shorter side (half its length
 * all round, then the box centred on the rectangle), and the rest is a few
 * copies of the box tiled along the longer side, end to end, each at the
 * full darkness (see "Tiling" below). For a shape turned off the screen's axes the offsets are
 * taken along its own axes, an approximation. Null when the light can't
 * cast one here.
 */
export function stretchedShadow(
  shape: LightShape,
  height: number,
  size: number,
  box: { cx: number; cy: number; halfW: number; halfH: number },
  z: number,
  receiverZ: number,
  alpha: number,
  tile = true,
): ShadowLayer[] | null {
  if (height <= z || z <= receiverZ) return null;
  const [ax, ay] = shape.along;
  const len = Math.hypot(ax, ay);
  const ux = len > 0 ? ax / len : 1;
  const uy = len > 0 ? ay / len : 0;
  const [vx, vy] = [-uy, ux];
  const denom = Math.max(height - z, height / MAX_SHADOW_SCALE);
  const s = (height - receiverZ) / denom;
  const sigma = Math.max((size * (z - receiverZ)) / denom, 0.5);
  const map = (x: number, half: number) =>
    Math.abs(x) <= half ? x : Math.sign(x) * (half + (Math.abs(x) - half) * s);
  // The offsets on one axis: [f(a) − a, f(b) − b] for the box's extent there.
  const offsets = (c: number, e: number, half: number) =>
    [map(c - e, half) - (c - e), map(c + e, half) - (c + e)] as const;
  const rx = box.cx - shape.c[0];
  const ry = box.cy - shape.c[1];
  const [u0, u1] = offsets(
    rx * ux + ry * uy,
    Math.abs(box.halfW * ux) + Math.abs(box.halfH * uy),
    len,
  );
  const [v0, v1] = offsets(
    rx * vx + ry * vy,
    Math.abs(box.halfW * vx) + Math.abs(box.halfH * vy),
    shape.halfWidth,
  );
  // The offsets' rectangle: centre, and its two sides along a and b.
  const mu = (u0 + u1) / 2;
  const mv = (v0 + v1) / 2;
  const [dx, dy] = [ux * mu + vx * mv, uy * mu + vy * mv];
  let a1 = [ux, uy] as const;
  let a2 = [vx, vy] as const;
  let l1 = u1 - u0;
  let l2 = v1 - v0;
  if (Math.abs(ux) > 0.999 || Math.abs(uy) > 0.999) {
    // On the screen's axes: x and y (a unit along ±x or ±y keeps its length).
    a1 = [1, 0];
    a2 = [0, 1];
    [l1, l2] = Math.abs(ux) > 0.999 ? [u1 - u0, v1 - v0] : [v1 - v0, u1 - u0];
  }
  const spread = Math.min(l1, l2) / 2;
  const [n, rest, width] =
    l1 >= l2
      ? [a1, l1 - l2, 2 * (Math.abs(box.halfW * a1[0]) + Math.abs(box.halfH * a1[1])) + l2]
      : [a2, l2 - l1, 2 * (Math.abs(box.halfW * a2[0]) + Math.abs(box.halfH * a2[1])) + l1];
  // The offsets' two ends; the far one is farther from the element.
  const ends = [-rest / 2, rest / 2].map((t) => [dx + n[0] * t, dy + n[1] * t] as const);
  const [near, far] =
    Math.hypot(...(ends[0] ?? [0, 0])) > Math.hypot(...(ends[1] ?? [0, 0]))
      ? [ends[1], ends[0]]
      : [ends[0], ends[1]];
  const [fx, fy] = far ?? [0, 0];
  const [nx0, ny0] = near ?? [0, 0];
  const sweep = Math.hypot(nx0 - fx, ny0 - fy);
  const [tx, ty] = sweep > 0 ? [(nx0 - fx) / sweep, (ny0 - fy) / sweep] : [0, 0];
  const a = Math.min(alpha, 0.999);
  const layers: ShadowLayer[] = [];
  // Tiling (roadmap 24.2), for the common case: an element beside a tube or
  // past a panel's edge, whose shadow runs straight away from it with no
  // spread. The union of the box swept over `rest` must be one even
  // darkness α, as on the GPU. Overlapping layers that share α can't give
  // that: a point near the shadow's far end is under fewer of them than
  // one near its middle, so the shadow fades and bands. Abutting copies
  // can: tile the sweep with copies of the shadow box one box length
  // apart, from the far end back toward the element, each at the full α.
  // The last copy keeps that step past the near end, as far as the element
  // itself (offset 0): that part lies under the element, where CSS never
  // paints a box-shadow, so it overlaps its neighbour as little as it can
  // (an overlap shows as a band twice as dark). Neighbours overlap by α·σ
  // so their blurred edges sum to about α at the seam (each gives α·Φ(α/2)
  // there, and 1 − (1 − α·Φ(α/2))² ≈ α). If a long sweep needs more copies
  // than STRETCH_LAYERS, they spread out and blur more to close the gaps.
  // `tile` false (25.3): the light's reach changes along the sweep, and
  // each tile, at one darkness, would step where the GPU's shadow fades.
  // Only for a sweep shorter than half the box: the overlapping layers
  // (below) are under fewer of them near the shadow's ends, which over a
  // long sweep thins the shadow beside the element ("Tall", out from a
  // tube, keeps the tiles: 21 lighter there than the GPU without them).
  const short = rest <= width / 2;
  const inline = (tile || !short) && spread < 0.5 && Math.abs(ny0 * tx - nx0 * ty) < 0.5;
  if (inline) {
    const tile = Math.max(width - a * sigma, 1);
    const k = Math.min(Math.ceil(rest / tile - 1e-6) + 1, STRETCH_LAYERS);
    // Uncapped, rest / (k − 1) ≤ tile and copies sit a tile apart.
    const spacing = k > 1 ? Math.max(tile, rest / (k - 1)) : 0;
    const blurred = sigma + (spacing - tile) / BLUR_PER_SIGMA;
    const hidden = Math.max(-(nx0 * tx + ny0 * ty), 0);
    const last = Math.max(Math.min((k - 1) * spacing, sweep + hidden), sweep);
    for (let i = 0; i < k; i++) {
      const t = i === k - 1 ? last : spacing * i;
      layers.push({ dx: fx + tx * t, dy: fy + ty * t, sigma: blurred, spread, alpha: a });
    }
    return layers;
  }
  // Around the end of a tube, or its middle: the shadow is a few px wider than the
  // element to both sides, and longer on one. One copy at the far end has three of its
  // edges right, and the fourth is under the element; only at the near end of the two
  // narrow sides a few px are missing. The overlapping layers below had a far edge
  // that faded away over all of the shadow's length, where the light is cut sharply.
  const along = Math.abs(fx * tx + fy * ty);
  const beside = spread + Math.abs(fx * ty - fy * tx);
  if (short && rest <= NEAR && beside <= THIN && along >= spread)
    return [{ dx: fx, dy: fy, sigma, spread, alpha: a }];
  // Otherwise (off a panel's corner, past a tube's end: a spread, or a
  // sweep that passes beside the element) a copy moved under the element
  // would show beside it, so tiling would leave a dark overlap band in
  // view. There the layers overlap, spaced at most one blur apart (25.3:
  // two blurs apart showed as bands off the lab's "Low" card's corner),
  // and each takes 1 − (1 − α)^(1/m) of the darkness, m the layers over a
  // point of the shadow's width, so where they overlap the total is α
  // (the far end fades a little, as a long soft shadow does). This case
  // may use up to STRETCH_CORNER_LAYERS: it is the rarer one.
  const step = Math.max(sigma * BLUR_PER_SIGMA, 4);
  const k = Math.min(Math.max(Math.ceil(rest / step) + 1, 1), STRETCH_CORNER_LAYERS);
  const gap = k > 1 ? rest / (k - 1) : 0;
  const m = gap > 0 ? Math.min(k, Math.floor(width / gap) + 1) : 1;
  const share = 1 - (1 - a) ** (1 / m);
  for (let i = 0; i < k; i++) {
    layers.push({
      dx: fx + tx * gap * i,
      dy: fy + ty * gap * i,
      sigma,
      spread,
      alpha: k > 1 ? share : alpha,
    });
  }
  return layers;
}
