import { describe, expect, it } from "vitest";
import { fadeOf } from "./mask-fade.ts";

const mask = (maskImage: string, maskComposite = "add", maskSize = "auto") =>
  fadeOf({ maskImage, maskComposite, maskSize });
const ENDS =
  "linear-gradient(90deg, rgba(0, 0, 0, 0), rgb(0, 0, 0) 20%, rgb(0, 0, 0) 80%, rgba(0, 0, 0, 0))";

describe("fadeOf (roadmap 107.1)", () => {
  it("leaves nothing at the ends of a row and all of its middle", () => {
    const f = mask(ENDS);
    expect(f?.(0, 20, 500, 40)).toBeCloseTo(0);
    expect(f?.(50, 20, 500, 40)).toBeCloseTo(0.5);
    expect(f?.(250, 20, 500, 40)).toBeCloseTo(1);
    expect(f?.(475, 20, 500, 40)).toBeCloseTo(0.25);
    expect(f?.(700, 20, 500, 40)).toBeCloseTo(0);
  });
  it("knows sides, px, stops without a place and no direction (down)", () => {
    const f = mask("linear-gradient(to right, rgba(0, 0, 0, 0) 0px, rgb(0, 0, 0) 80px)");
    expect(f?.(40, 0, 400, 40)).toBeCloseTo(0.5);
    expect(
      mask("linear-gradient(rgb(0, 0, 0) 50%, rgba(0, 0, 0, 0))")?.(9, 75, 90, 100),
    ).toBeCloseTo(0.5);
    const three = mask(
      "linear-gradient(to left, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.5), rgb(0, 0, 0))",
    );
    expect(three?.(100, 0, 400, 40)).toBeCloseTo(0.75);
  });
  it("knows a stop so many px from the far end", () => {
    const f = mask(
      "linear-gradient(to right, rgba(0, 0, 0, 0), rgb(0, 0, 0) 40px, rgb(0, 0, 0) calc(100% - 40px), rgba(0, 0, 0, 0))",
    );
    expect(f?.(600, 0, 1000, 40)).toBeCloseTo(1);
    expect(f?.(980, 0, 1000, 40)).toBeCloseTo(0.5);
    expect(mask("linear-gradient(rgb(0, 0, 0) calc(1em * 2), rgba(0, 0, 0, 0))")).toBeNull();
  });
  it("takes several over each other, or where all of them are", () => {
    const two =
      "linear-gradient(90deg, rgba(0, 0, 0, 0), rgb(0, 0, 0)), linear-gradient(270deg, rgba(0, 0, 0, 0), rgb(0, 0, 0))";
    expect(mask(two, "intersect")?.(250, 0, 500, 40)).toBeCloseTo(0.25);
    expect(mask(two)?.(250, 0, 500, 40)).toBeCloseTo(0.75);
  });
  it("leaves alone what it can't read", () => {
    expect(mask("none")).toBeNull();
    expect(mask('url("a.svg")')).toBeNull();
    expect(mask(ENDS, "add", "40px 40px")).toBeNull();
    expect(mask("radial-gradient(circle at 10px 20px, rgb(0, 0, 0), rgba(0, 0, 0, 0))")).toBeNull();
  });
  it("knows round ones about the middle", () => {
    // An ellipse through the corners: 0.5 · √2 of the way at the middle of each side.
    const f = mask("radial-gradient(rgb(0, 0, 0), rgba(0, 0, 0, 0))");
    expect(f?.(200, 50, 400, 100)).toBeCloseTo(1);
    expect(f?.(400, 50, 400, 100)).toBeCloseTo(1 - Math.SQRT1_2);
    expect(f?.(200, 100, 400, 100)).toBeCloseTo(1 - Math.SQRT1_2);
    expect(f?.(0, 0, 400, 100)).toBeCloseTo(0);
    const side = mask("radial-gradient(circle closest-side, rgb(0, 0, 0) 50%, rgba(0, 0, 0, 0))");
    expect(side?.(240, 50, 400, 100)).toBeCloseTo(0.4);
    expect(side?.(300, 50, 400, 100)).toBeCloseTo(0);
    const at = mask("radial-gradient(at 50% 50%, rgb(0, 0, 0) 40%, rgba(0, 0, 0, 0) 70%)");
    expect(at?.(200, 50, 400, 100)).toBeCloseTo(1);
  });
});
