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
  /** Its sides aren't square: lit as an outline in its bounding box (skewOf). */
  skewed?: boolean;
}

/**
 * How an element whose sides aren't square to each other is turned: `skewX()`,
 * or one that is turned inside of something stretched. No box has that shape,
 * so it is a cut-out in its bounding box (mask-outline.ts), and this is the
 * matrix that is drawn with.
 */
const skews = new WeakMap<Element, DOMMatrix>();
export const skewOf = (el: Element): DOMMatrix | undefined => skews.get(el);
/** Less of a slant than this (a cosine, about 1°) is taken for square. */
const SQUARE = 0.02;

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

/** An element's size before it is turned or scaled, px (an SVG has no offsetWidth). */
export function sizeOf(el: Element): [number, number] {
  if (el instanceof HTMLElement) return [el.offsetWidth, el.offsetHeight];
  const { width, height } = getComputedStyle(el);
  return [Number.parseFloat(width) || 0, Number.parseFloat(height) || 0];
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
  const { a, b, c, d, m13, m23 } = m;
  // Seen from behind: a card that is turned over shows its other face, and
  // this one is there without being seen, with all that is on it.
  if (m.m33 < 0)
    for (let up: Element | null = el; up; up = up.parentElement)
      if (getComputedStyle(up).backfaceVisibility === "hidden") return NOTHING;
  const scaleX = Math.hypot(a, b);
  const scaleY = Math.hypot(c, d);
  const mirrored = Math.sign(a * d - b * c) || 1;
  const angle = Math.atan2(mirrored * b - c, mirrored * a + d);
  // (Letters and icons are drawn as they are, not as outlines.)
  skews.delete(el);
  const skewed =
    m.is2D &&
    Math.abs(a * c + b * d) > SQUARE * scaleX * scaleY &&
    !/alpha|text/.test(el.dataset.depthShape ?? "");
  if (skewed) {
    skews.set(el, m);
    const [w, h] = [el.offsetWidth || 1, el.offsetHeight || 1];
    return {
      angle: 0,
      scaleX: (Math.abs(a) * w + Math.abs(c) * h) / w,
      scaleY: (Math.abs(b) * w + Math.abs(d) * h) / h,
      lean: undefined,
      offset: [0, 0],
      skewed,
    };
  }
  const turned = Math.abs(angle) >= 1e-4;
  if (!turned && scaleX === 1 && scaleY === 1) return null;
  const frame = { angle: turned ? angle : 0, scaleX, scaleY };
  if (!m.m31 && !m.m32) return { ...frame, lean: undefined, offset: [0, 0] };

  const depth = Math.hypot(m.m31, m.m32, m.m33) * (Math.sign(m.m33) || 1);
  const [nx, ny] = [m.m31 / depth, m.m32 / depth];
  const bend = Math.max(-m.m34 / m.m33, 0) || 0;
  const rect = el.getBoundingClientRect();
  // Half its size as it is seen, from its middle, of a box with these sides.
  const extent = (x: number, y: number) =>
    (Math.abs(x) * el.offsetWidth + Math.abs(y) * el.offsetHeight) / 2;

  const eye = bend ? eyeOf(el) : null;
  if (eye) {
    // Seen from beside its middle, as what is on a card that leans: what is
    // nearer is also further from the eye's own middle, so its sides slant.
    // Where a point of it is seen is s = P / (1 − z/d); how s changes along
    // its sides gives them. (Its near side being larger is left out: it is
    // less than a pixel for a button.)
    const x = rect.left + rect.width / 2 - eye[0];
    const y = rect.top + rect.height / 2 - eye[1];
    const [ax, ay] = [a + x * bend * m13, b + y * bend * m13];
    const [bx, by] = [c + x * bend * m23, d + y * bend * m23];
    const [w, h] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
    const across = (ax * by - ay * bx) / w; // of its second side, square to the first
    const k = rect.width / (2 * extent(ax, bx)) / zoomOf(el) || 1;
    return {
      angle: Math.atan2(ay, ax),
      scaleX: w * k,
      scaleY: h * k,
      lean: [nx, ny, bend, 0, (ax * bx + ay * by) / w / across || 0],
      offset: [0, 0],
    };
  }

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
    const near = 1 / (1 - bend * (m13 * x + m23 * y));
    xs.push((a * x + c * y) * near);
    ys.push((b * x + d * y) * near);
  }
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const seen = rect.width / (right - left) || 1;
  const k = seen / zoomOf(el);
  return {
    angle: frame.angle,
    scaleX: scaleX * k,
    scaleY: scaleY * k,
    lean: [nx, ny, bend, 0],
    offset: [(-seen * (left + right)) / 2, (-seen * (top + bottom)) / 2],
  };
}

/**
 * What the eye is in front of, viewport px, for something in another
 * element's perspective: the middle of that element. Null when it is its own
 * (`transform: perspective(…)`), which the eye is in front of the middle of.
 */
function eyeOf(el: HTMLElement): [number, number] | null {
  if (matrixOf(getComputedStyle(el))?.m34) return null;
  for (let a = el.parentElement; a; a = a.parentElement) {
    const style = getComputedStyle(a);
    const own = matrixOf(style);
    const around = /\d/.test(style.perspective ?? "");
    if (!around && !own?.m34) continue;
    const { left, top, width, height } = a.getBoundingClientRect();
    // (One that leans is not in the middle of its bounding box.)
    const [x, y] = (own?.m34 && frameOf(own, a)?.offset) || [0, 0];
    return [left + width / 2 + x, top + height / 2 + y];
  }
  return null;
}
