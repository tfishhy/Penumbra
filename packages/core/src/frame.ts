// Elements turned or scaled by CSS (transform, rotate, scale): how their box
// is turned on screen, and how it leans when it is turned in 3D, as cards do
// under a pointer. Loaded with the first element that has one.
import { zoomOf } from "./anchor.ts";
import type { Slab } from "./slab.ts";

export interface Frame {
  /** Its own rotation, radians, clockwise on screen. */
  angle: number;
  scaleX: number;
  scaleY: number;
  /** Turned in 3D: which way (Slab.lean), with the perspective it is seen in. */
  lean: Slab["lean"];
  /** From the middle of its bounding box to its own middle, px: apart in perspective. */
  offset: readonly [number, number];
}

/**
 * What an element's own CSS does to it and to what is in it, as a matrix;
 * null for nothing, or a move only. `within`: for something inside it, which
 * is seen in its `perspective` too.
 */
export function matrixOf(style: CSSStyleDeclaration, within = false): DOMMatrix | null {
  // `rotate: 30deg`, `rotate: y 30deg` and `scale: 1.2` apply on top of
  // `transform`: written as functions, the browser multiplies them.
  const css = [
    style.rotate?.replace(/^([xy]) (.+)|^(\S+deg)$/, "rotate$1($2$3)"),
    style.scale?.replace(/^([\d.-]+) ?([\d.-]*).*/, (_, x, y) => `scale(${x},${y || x})`),
    style.transform,
    within ? style.perspective?.replace(/^[\d.]+px$/, "perspective($&)") : "",
  ]
    .filter((v) => v?.includes("("))
    .join(" ");
  if (!css) return null;
  const m = new DOMMatrix(css);
  const { a, b, c, d } = m;
  return m.is2D && a === 1 && b === 0 && c === 0 && d === 1 ? null : m;
}

/** A box without a size: it casts nothing and nothing falls on it. */
const NOTHING: Frame = { angle: 0, scaleX: 0, scaleY: 0, lean: undefined, offset: [0, 0] };

/**
 * How an element is turned by `m`: its own matrix and its ancestors',
 * outermost first. Null when it is neither turned nor scaled.
 *
 * The 2D part of the matrix is taken apart into a turn and a symmetric
 * stretch (polar decomposition): for a box turned about both axes, whose
 * sides aren't square to each other on screen, the turn is the one in its own
 * plane, which is what tilt.wgsl needs to find a pixel's place on it.
 */
export function frameOf(m: DOMMatrix, el: HTMLElement): Frame | null {
  const { a, b, c, d } = m;
  // Seen from behind: a card that is turned over shows its other face, and
  // this one is there without being seen, with all that is on it.
  if (m.m33 < 0)
    for (let a: Element | null = el; a; a = a.parentElement)
      if (getComputedStyle(a).backfaceVisibility === "hidden") return NOTHING;
  const scaleX = Math.hypot(a, b);
  const scaleY = Math.hypot(c, d);
  const mirrored = Math.sign(a * d - b * c) || 1;
  const angle = Math.atan2(mirrored * b - c, mirrored * a + d);
  const turned = Math.abs(angle) >= 1e-4;
  if (!turned && scaleX === 1 && scaleY === 1) return null;
  const frame = { angle: turned ? angle : 0, scaleX, scaleY };
  if (!m.m31 && !m.m32) return { ...frame, lean: undefined, offset: [0, 0] };

  const depth = Math.hypot(m.m31, m.m32, m.m33) * (Math.sign(m.m33) || 1);
  const bend = Math.max(-m.m34 / m.m33, 0) || 0;
  // Where its corners are seen, from its middle: the near ones further out.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    const x = (i * el.offsetWidth) / 2;
    const y = (j * el.offsetHeight) / 2;
    const near = 1 / (1 - bend * (m.m13 * x + m.m23 * y));
    xs.push((a * x + c * y) * near);
    ys.push((b * x + d * y) * near);
  }
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  // On something that leans it is nearer, or further, as a whole: larger.
  const seen = el.getBoundingClientRect().width / (right - left) || 1;
  const k = seen / zoomOf(el);
  return {
    angle: frame.angle,
    scaleX: scaleX * k,
    scaleY: scaleY * k,
    lean: [m.m31 / depth, m.m32 / depth, bend],
    offset: [(-seen * (left + right)) / 2, (-seen * (top + bottom)) / 2],
  };
}
