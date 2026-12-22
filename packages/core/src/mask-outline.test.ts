import { describe, expect, it } from "vitest";
import { bendOf, cornerCurve, outlinePath, roundFor } from "./mask-outline.ts";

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
