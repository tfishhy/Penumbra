import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createClips } from "./clip.ts";
import { fitRadii } from "./corners.ts";

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});
/** A scroll box at the origin, 200 × 100, with these round corners. */
const box = (radius = "0px") =>
  ({
    getBoundingClientRect: () => rect(0, 0, 200, 100),
    clientLeft: 0,
    clientTop: 0,
    clientWidth: 200,
    clientHeight: 100,
    radius,
  }) as unknown as Element;

beforeEach(() => {
  vi.stubGlobal(
    "DOMRect",
    class {
      constructor(
        public left: number,
        public top: number,
        public width: number,
        public height: number,
      ) {}
    },
  );
  vi.stubGlobal("getComputedStyle", (el: { radius: string }) => ({ borderRadius: el.radius }));
});
afterEach(() => vi.unstubAllGlobals());

describe("fitRadii", () => {
  it("makes corners smaller only where two overlap", () => {
    expect(fitRadii([99, 99, 99, 99], 60, 20)).toEqual([10, 10, 10, 10]);
    const half = fitRadii([999, 999, 0, 0], 120, 60); // a half circle
    expect(half.map(Math.round)).toEqual([60, 60, 0, 0]);
    expect(fitRadii([4, 8, 4, 8], 120, 60)).toEqual([4, 8, 4, 8]);
    expect(fitRadii([5, 5, 5, 5], 0, 0).every((r) => r < 0.1)).toBe(true);
  });
});

describe("what a scroll box shows of an element", () => {
  const cut = (r: ReturnType<typeof rect>, own: number[], radius?: string) => {
    const [seen, corners] = createClips().cut([box(radius)], r, false) ?? [];
    return { seen, corners: corners?.(own) };
  };

  it("is all of it, or nothing", () => {
    const { seen, corners } = cut(rect(20, 20, 40, 40), [20, 20, 20, 20]);
    expect(seen).toMatchObject({ left: 20, top: 20, width: 40, height: 40 });
    expect(corners).toEqual([20, 20, 20, 20]);
    expect(createClips().cut([box()], rect(20, 120, 40, 40), false)).toBeNull();
    // What is turned, or a shape, is kept whole.
    expect(createClips().cut([box()], rect(20, 90, 40, 40), true)).toEqual([]);
  });

  // These corners were half of what was left of the box at most, and none
  // beside the cut: a round avatar was lit as a square with its white corners.
  it("keeps the round corners of a circle that is cut", () => {
    // Its last 2 px are cut off: nearly round below, too.
    const bottom = cut(rect(20, 50, 52, 52), [26, 26, 26, 26]).corners as number[];
    expect(bottom.slice(0, 2)).toEqual([26, 26]);
    expect(bottom[2]).toBeCloseTo(22.6);
    // Half of it is left: none below.
    expect(cut(rect(20, 74, 52, 52), [26, 26, 26, 26]).corners).toEqual([26, 26, 0, 0]);
  });

  it("is round where the scroll box is", () => {
    const { corners } = cut(rect(-10, -10, 100, 50), [0, 0, 0, 0], "12px");
    expect(corners).toEqual([12, 0, 0, 0]);
  });
});
