import { describe, expect, it } from "vitest";
import { ringOf, withRing } from "./ring.ts";
import type { Slab } from "./slab.ts";

const none = { outlineStyle: "none", outlineWidth: "3px", outlineOffset: "0px", boxShadow: "none" };

describe("the ring round an element", () => {
  it("is as wide as its outline and the gap before it", () => {
    expect(ringOf(none)).toBe(0);
    expect(ringOf({ ...none, outlineStyle: "solid", outlineOffset: "2px" })).toBe(5);
    expect(ringOf({ ...none, outlineStyle: "solid", outlineOffset: "-3px" })).toBe(0); // inside
    expect(ringOf({ ...none, outlineStyle: "auto", outlineWidth: "1px" })).toBe(2);
  });

  it("may be a shadow that is only spread", () => {
    const of = (boxShadow: string) => ringOf({ ...none, boxShadow });
    // A framework's: the gap, the ring, and a shadow that isn't there.
    expect(
      of(
        "rgb(255, 255, 255) 0px 0px 0px 2px, rgb(59, 130, 246) 0px 0px 0px 4px, rgba(0, 0, 0, 0) 0px 0px 0px 9px",
      ),
    ).toBe(4);
    expect(of("oklch(0.6 0.2 250 / 0.5) 0px 0px 0px 3px")).toBe(3);
    expect(of("oklch(0.6 0.2 250 / 0) 0px 0px 0px 3px")).toBe(0);
    expect(of("rgb(0, 0, 0) 0px 0px 0px 3px inset")).toBe(0);
    expect(of("rgb(255, 0, 0) 0px 0px 0px 3px")).toBe(3);
    expect(of("rgba(0, 0, 0, 0.2) 0px 4px 12px 0px")).toBe(0);
  });

  it("makes the slab larger, but not a shape or what is cut in", () => {
    const slab: Slab = {
      x: 10,
      y: 10,
      width: 20,
      height: 20,
      radius: 4,
      z: 3,
      radii: [4, 0, 4, 4],
    };
    const ringed = { ...slab };
    withRing(ringed, 3);
    expect(ringed).toMatchObject({
      x: 7,
      y: 7,
      width: 26,
      height: 26,
      radius: 7,
      radii: [7, 0, 7, 7],
    });
    for (const other of [{ mask: 1 }, { sunk: 2 }]) {
      const kept = { ...slab, ...other };
      withRing(kept, 3);
      expect(kept).toEqual({ ...slab, ...other });
    }
  });
});
