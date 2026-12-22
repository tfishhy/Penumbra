// The outline of a beam's custom shape (BeamLight.outline): an SVG path or a
// list of points, as a polygon of at most `max` points, centred. Loaded with
// the beams' shader. The path is read here rather than by the browser
// (getPointAtLength), so it works in the rendering worker too.

export type Point = readonly [number, number];
/** A polygon centred on its bounding box, `width` × `height` px. */
export interface Outline {
  points: Point[];
  width: number;
  height: number;
}

/** Steps a curve is cut into; `simplify` then drops what isn't needed. */
const STEPS = 24;

/**
 * The first closed shape of an SVG path (M, L, H, V, C, S, Q, T, A and Z,
 * in either case) as points. Curves are sampled evenly in their parameter.
 */
export function pathPoints(d: string): Point[] {
  const out: Point[] = [];
  let [x, y] = [0, 0];
  // The last curve's control point, which S and T mirror.
  let [cx, cy] = [0, 0];
  let previous = "";
  const line = (nx: number, ny: number) => {
    [x, y] = [nx, ny];
    out.push([x, y]);
  };
  // De Casteljau: a Bézier curve of any degree, by repeated mixing.
  const curve = (...p: Point[]) => {
    for (let i = 1; i <= STEPS; i++) {
      let q = p;
      while (q.length > 1)
        q = q.slice(1).map(([bx, by], k) => {
          const [ax, ay] = q[k] as Point;
          return [ax + ((bx - ax) * i) / STEPS, ay + ((by - ay) * i) / STEPS] as const;
        });
      out.push(q[0] as Point);
    }
    [cx, cy] = p.at(-2) as Point;
    [x, y] = p.at(-1) as Point;
  };
  for (const [, letter = "", rest = ""] of d.matchAll(/([a-z])([^a-df-z]*)/gi)) {
    // Arc flags may be written with nothing between them ("a5 5 0 01 10 0").
    const numbers = /a/i.test(letter)
      ? [...rest.matchAll(ARC)].flatMap((m) => m.slice(1).map(Number))
      : (rest.match(NUMBER) ?? []).map(Number);
    const size = SIZES[letter.toUpperCase()];
    if (size === undefined) continue;
    if (size === 0) break; // Z: the first shape is closed, the rest is left out
    for (let i = 0; i + size <= numbers.length; i += size) {
      const n = numbers.slice(i, i + size);
      const relative = letter > "Z";
      const [ox, oy] = relative ? [x, y] : [0, 0];
      const at = (k: number): Point => [(n[k] ?? 0) + ox, (n[k + 1] ?? 0) + oy];
      const op = letter.toUpperCase();
      const start: Point = [x, y];
      const mirrored: Point = (op === "S" ? "CS" : "QT").includes(previous || " ")
        ? [2 * x - cx, 2 * y - cy]
        : start;
      if (op === "M" && i === 0 && out.length > 0) return out; // a second shape
      if (op === "M" || op === "L") line(...at(0));
      else if (op === "H") line((n[0] ?? 0) + ox, y);
      else if (op === "V") line(x, (n[0] ?? 0) + oy);
      else if (op === "C") curve(start, at(0), at(2), at(4));
      else if (op === "S") curve(start, mirrored, at(0), at(2));
      else if (op === "Q") curve(start, at(0), at(2));
      else if (op === "T") curve(start, mirrored, at(0));
      else {
        const [rx = 0, ry = 0, turn = 0, large = 0, sweep = 0] = n;
        const [ex, ey] = at(5);
        for (const p of arc(start, rx, ry, turn, !!large, !!sweep, [ex, ey])) out.push(p);
        [x, y] = [ex, ey];
      }
      previous = op;
    }
  }
  return out;
}

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const N = `([-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?)`;
const ARC = new RegExp(`${[N, N, N, "([01])", "([01])", N, N].join("[\\s,]*")}`, "gi");
/** Numbers each command takes. */
const SIZES: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

/** An SVG arc as points: its centre and angles from its ends (SVG 1.1, F.6.5). */
function arc(
  [x0, y0]: Point,
  rx: number,
  ry: number,
  turn: number,
  large: boolean,
  sweep: boolean,
  end: Point,
): Point[] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [end];
  const t = (turn * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const [hx, hy] = [(x0 - end[0]) / 2, (y0 - end[1]) / 2];
  // Half the chord in the ellipse's own frame, scaled to a unit circle.
  let px = (c * hx + s * hy) / rx;
  let py = (c * hy - s * hx) / ry;
  const len2 = px * px + py * py;
  if (len2 === 0) return [end];
  if (len2 > 1) {
    // Too small to reach both ends: grown until it just does.
    const k = Math.sqrt(len2);
    [rx, ry, px, py] = [rx * k, ry * k, px / k, py / k];
  }
  const k = Math.sqrt(Math.max(1 / Math.min(len2, 1) - 1, 0)) * (large === sweep ? -1 : 1);
  const [ux, uy] = [k * py, -k * px]; // the centre, from the chord's middle
  const from = Math.atan2(py - uy, px - ux);
  let by = Math.atan2(-py - uy, -px - ux) - from;
  if (sweep && by < 0) by += 2 * Math.PI;
  if (!sweep && by > 0) by -= 2 * Math.PI;
  return Array.from({ length: STEPS }, (_, i) => {
    const a = from + (by * (i + 1)) / STEPS;
    const [qx, qy] = [(ux + Math.cos(a)) * rx, (uy + Math.sin(a)) * ry];
    return [(x0 + end[0]) / 2 + c * qx - s * qy, (y0 + end[1]) / 2 + s * qx + c * qy] as const;
  });
}

/**
 * Drops the points that lie within `tolerance` px of the line between their
 * neighbours that stay (Douglas–Peucker).
 */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 3) return [...points];
  const [dx, dy] = [last[0] - first[0], last[1] - first[1]];
  const len = Math.hypot(dx, dy);
  let far = 0;
  let at = 0;
  points.forEach(([x, y], i) => {
    const d =
      len > 0
        ? Math.abs((x - first[0]) * dy - (y - first[1]) * dx) / len
        : Math.hypot(x - first[0], y - first[1]);
    if (d > far) [far, at] = [d, i];
  });
  if (far <= tolerance) return [first, last];
  return [
    ...simplify(points.slice(0, at + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(at), tolerance),
  ];
}

/**
 * A beam's outline as a polygon of at most `max` points, centred on its
 * bounding box and, with a `width`, scaled to it. Null if it has no area.
 */
export function outlineOf(
  outline: string | readonly Point[],
  width: number,
  max: number,
): Outline | null {
  const raw = typeof outline === "string" ? pathPoints(outline) : outline;
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (!(x1 > x0 && y1 > y0)) return null;
  const k = width > 0 ? width / (x1 - x0) : 1;
  const all = raw.map(([x, y]) => [(x - (x0 + x1) / 2) * k, (y - (y0 + y1) / 2) * k] as const);
  let points = all;
  // A quarter of a px can't be seen; coarser only if there are too many.
  for (let tolerance = 0.25; ; tolerance *= 1.5) {
    points = simplify(all, tolerance);
    const [a, b] = [points[0], points.at(-1)];
    if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3) points = points.slice(0, -1);
    if (points.length <= max) break;
  }
  return points.length > 2 ? { points, width: (x1 - x0) * k, height: (y1 - y0) * k } : null;
}
