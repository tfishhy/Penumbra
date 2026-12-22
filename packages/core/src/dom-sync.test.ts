import { describe, expect, it } from "vitest";
import { holdsFixed } from "./dom-sync.ts";
import { LIFT_TAU, liftTarget, rested, stepLift } from "./lift.ts";

describe("hover and press lifts", () => {
  it("rises to the hover depth, sinks to the press depth, rests otherwise", () => {
    expect(liftTarget(8, 20, 2, { hovered: false, pressed: false })).toBe(0);
    expect(liftTarget(8, 20, 2, { hovered: true, pressed: false })).toBe(12);
    expect(liftTarget(8, 20, 2, { hovered: true, pressed: true })).toBe(-6);
    // No press depth: pressing keeps the hover lift.
    expect(liftTarget(8, 20, undefined, { hovered: true, pressed: true })).toBe(12);
    expect(liftTarget(8, undefined, 2, { hovered: true, pressed: false })).toBe(0);
  });
  it("eases toward the target, 1 − 1/e of the way per time constant, and snaps when close", () => {
    const l = { offset: 0, target: 10 };
    expect(stepLift(l, LIFT_TAU, false)).toBe(true);
    expect(l.offset).toBeCloseTo(10 * (1 - Math.exp(-1)));
    for (let i = 0; i < 40; i++) stepLift(l, 16, false);
    expect(l.offset).toBe(10);
    expect(stepLift(l, 16, false)).toBe(false);
  });
  it("goes to a new depth of its own from where it was", () => {
    const l = { offset: 0, target: 0 };
    expect(rested(l, 8)).toBe(false); // as first seen
    expect(rested(l, -3)).toBe(true);
    expect(-3 + l.offset).toBe(8); // still where it was…
    for (let i = 0; i < 40; i++) stepLift(l, 16, false);
    expect(-3 + l.offset).toBe(-3); // …and then where it should be
    expect(rested(l, -3)).toBe(false);
  });
  it("jumps straight there under reduced motion", () => {
    const l = { offset: 0, target: -4 };
    stepLift(l, 16, true);
    expect(l.offset).toBe(-4);
  });
});

describe("containing blocks of fixed elements", () => {
  // Computed-style defaults: nothing here holds a fixed descendant.
  const plain = {
    transform: "none",
    translate: "none",
    rotate: "none",
    scale: "none",
    perspective: "none",
    filter: "none",
    backdropFilter: "none",
    contain: "none",
    willChange: "auto",
    containerType: "normal",
  };
  it("an unstyled ancestor leaves fixed elements fixed to the viewport", () => {
    expect(holdsFixed(plain)).toBe(false);
    expect(holdsFixed({ ...plain, contain: "size" })).toBe(false);
    expect(holdsFixed({ ...plain, willChange: "opacity" })).toBe(false);
  });
  it("transforms, filters, perspective, containment and will-change hold them", () => {
    for (const style of [
      { transform: "matrix(1, 0, 0, 1, 0, 0)" },
      { translate: "10px" },
      { rotate: "5deg" },
      { scale: "2" },
      { perspective: "800px" },
      { filter: "blur(2px)" },
      { backdropFilter: "blur(4px)" },
      { contain: "paint" },
      { contain: "layout style" },
      { contain: "strict" },
      { contain: "content" },
      { willChange: "transform" },
      { willChange: "opacity, filter" },
      { containerType: "inline-size" },
    ]) {
      expect(holdsFixed({ ...plain, ...style }), JSON.stringify(style)).toBe(true);
    }
  });
});
