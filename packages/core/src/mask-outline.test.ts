import { describe, expect, it } from "vitest";
import {
  bendOf,
  cornerCurve,
  innerPath,
  outlinePath,
  roundFor,
  sidesPath,
} from "./mask-outline.ts";

describe("bendOf", () => {
  it("reads the computed value, and is round without one", () => {
    expect(bendOf("superellipse(2)")).toBe(2);
    expect(bendOf("superellipse(-infinity)")).toBe(Number.NEGATIVE_INFINITY);
    expect(bendOf("superellipse(infinity)")).toBe(Number.POSITIVE_INFINITY);
    expect(bendOf(undefined)).toBe(1);
  });
});

describe("cornerCurve", () => {
  const middle = (bend: number) => cornerCurve(bend, 2)[0] ?? [Number.NaN, Number.NaN];
  it("bulges to the corner by how it is bent", () => {
    expect(middle(1)[0]).toBeCloseTo(1 - Math.SQRT1_2); // a circle
    expect(middle(2)[0]).toBeCloseTo(1 - 2 ** -0.25); // a squircle: nearer
    expect(middle(-1)[0]).toBeCloseTo(Math.SQRT1_2); // scooped: past the middle
    expect(cornerCurve(0)).toEqual([]); // straight across
    expect(cornerCurve(Number.NEGATIVE_INFINITY)).toEqual([[1, 1]]); // a notch
  });
  it("runs from the first side to the second", () => {
    for (const bend of [1, 2, -1]) {
      const curve = cornerCurve(bend);
      for (let i = 1; i < curve.length; i++) {
        expect(curve[i]?.[0]).toBeGreaterThan(curve[i - 1]?.[0] ?? 0);
        expect(curve[i]?.[1]).toBeLessThan(curve[i - 1]?.[1] ?? 0);
      }
    }
  });
});

describe("outlinePath", () => {
  const all = (rx: number, ry: number, bend: number) => Array(4).fill({ rx, ry, bend });
  it("goes round the box clockwise", () => {
    expect(outlinePath(100, 60, all(10, 20, 0))).toBe(
      "M0 20L10 0L90 0L100 20L100 40L90 60L10 60L0 40Z",
    );
  });
  it("makes radii that would overlap smaller", () => {
    expect(outlinePath(100, 60, all(100, 100, 0))).toBe(outlinePath(100, 60, all(30, 30, 0)));
  });
});

describe("roundFor", () => {
  it("leaves round corners, takes a squircle for a smaller one and a square one for none", () => {
    expect(roundFor(1)).toBeCloseTo(1, 3);
    expect(roundFor(2)).toBeCloseTo(0.57, 2);
    expect(roundFor(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("a frame", () => {
  const square = { rx: 0, ry: 0, bend: 1 };
  const box = (r: number) => [0, 1, 2, 3].map(() => ({ rx: r, ry: r, bend: 1 }));
  /** The numbers of a path, by pairs. */
  const points = (path: string) =>
    [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  it("is hollow by the width of each side", () => {
    const inside = points(innerPath(100, 60, [square, square, square, square], [2, 4, 6, 8]));
    expect(Math.min(...inside.map(([x]) => x))).toBe(8);
    expect(Math.max(...inside.map(([x]) => x))).toBe(96);
    expect(Math.min(...inside.map(([, y]) => y))).toBe(2);
    expect(Math.max(...inside.map(([, y]) => y))).toBe(54);
  });
  it("is less round inside, by its width", () => {
    // From (0, 12) to (12, 0) outside; 4 px in, a circle of 8 about the same middle.
    const inside = points(innerPath(100, 60, box(12), [4, 4, 4, 4]));
    for (const [x, y] of inside.filter(([x, y]) => x < 12 && y < 12))
      expect(Math.hypot(x - 12, y - 12)).toBeCloseTo(8, 1);
  });
  it("is all border where that is as wide as the box", () => {
    expect(innerPath(10, 60, box(0), [5, 5, 5, 5])).toBe("");
  });
  it("leaves out the sides that aren't there, cut along the mitre", () => {
    expect(sidesPath(90, 90, [9, 9, 9, 9], [true, true, true, true])).toBe("");
    const top = points(sidesPath(90, 90, [9, 9, 9, 9], [true, false, false, false]));
    expect(top).toEqual([
      [0, 0],
      [90, 0],
      [45, 45],
      [45, 45],
    ]);
    // Twice as wide at the side as at the top: twice as flat a line.
    const flat = points(sidesPath(90, 90, [9, 18, 9, 18], [true, false, false, false]));
    expect(flat[3]).toEqual([45, 22.5]);
  });
});
