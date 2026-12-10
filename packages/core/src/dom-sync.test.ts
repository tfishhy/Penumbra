import { describe, expect, it } from "vitest";
import { LIFT_TAU, liftTarget, stepLift } from "./dom-sync.ts";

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
  it("jumps straight there under reduced motion", () => {
    const l = { offset: 0, target: -4 };
    stepLift(l, 16, true);
    expect(l.offset).toBe(-4);
  });
});
