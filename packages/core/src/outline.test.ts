import { describe, expect, it } from "vitest";
import { outlineOf, pathPoints, simplify } from "./outline.ts";

const box = (points: readonly (readonly [number, number])[]) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(
    (v) => Math.round(v * 100) / 100,
  );
};

describe("pathPoints", () => {
  it("reads lines, absolute and relative, with numbers run together", () => {
    const want = [
      [10, 10],
      [30, 10],
      [30, 25],
      [10, 25],
    ];
    expect(pathPoints("M10 10 L30 10 L30 25 L10 25 Z")).toEqual(want);
    expect(pathPoints("m10,10 20 0 0 15-20 0z")).toEqual(want);
    expect(pathPoints("M10 10H30V25H10z")).toEqual(want);
    expect(pathPoints("m1e1 10h20v15h-20z")).toEqual(want);
  });

  it("reads curves: a circle of arcs, of cubics, and mirrored controls", () => {
    // Lucide's circle, and the flags of an arc with nothing between them.
    for (const d of [
      "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0",
      "M2 12a10 10 0 1020 0a10 10 0 10-20 0",
    ]) {
      const points = pathPoints(d);
      expect(box(points)).toEqual([2, 2, 22, 22]);
      for (const [x, y] of points) expect(Math.hypot(x - 12, y - 12)).toBeCloseTo(10, 5);
    }
    const k = 5.5228;
    const cubic = `M0 10C${-k} 10 -10 ${k} -10 0S${-k} -10 0 -10S10 ${-k} 10 0S${k} 10 0 10Z`;
    for (const [x, y] of pathPoints(cubic)) expect(Math.hypot(x, y)).toBeCloseTo(10, 1);
    // T mirrors Q: a wave whose second half is the first upside down.
    const wave = pathPoints("M0 0Q10 10 20 0T40 0");
    expect(box(wave)).toEqual([0, -5, 40, 5]);
  });

  it("keeps the first shape only", () => {
    expect(box(pathPoints("M0 0H10V10H0ZM50 50h5v5z"))).toEqual([0, 0, 10, 10]);
    expect(box(pathPoints("M0 0H10V10H0M50 50h5v5z"))).toEqual([0, 0, 10, 10]);
  });

  it("gives nothing for what isn't a path", () => {
    for (const d of ["", "hello", "M", "#fff"]) expect(outlineOf(d, 0, 64)).toBeNull();
  });
});

describe("outlineOf", () => {
  it("centres and scales, and keeps corners exactly", () => {
    const o = outlineOf("M10 10H30V20H10Z", 100, 64);
    expect(o).toEqual({
      points: [
        [-50, -25],
        [50, -25],
        [50, 25],
        [-50, 25],
      ],
      width: 100,
      height: 50,
    });
  });

  it("fits a curve into the points there are, closely", () => {
    const d = "M0 0a200 200 0 1 0 400 0a200 200 0 1 0-400 0";
    const fine = outlineOf(d, 0, 64);
    expect(fine?.points.length).toBeLessThanOrEqual(64);
    for (const [x, y] of fine?.points ?? []) expect(Math.hypot(x, y)).toBeCloseTo(200, 0);
    expect(outlineOf(d, 0, 12)?.points.length).toBeLessThanOrEqual(12);
  });

  it("simplify drops only what lies on a line", () => {
    expect(
      simplify(
        [
          [0, 0],
          [5, 0.1],
          [10, 0],
          [10, 10],
        ],
        0.25,
      ),
    ).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
  });
});
