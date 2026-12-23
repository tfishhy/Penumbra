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

/** Whichever element. */
const any = {} as Element;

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
      get right() {
        return this.left + this.width;
      }
      get bottom() {
        return this.top + this.height;
      }
    },
  );
  vi.stubGlobal("getComputedStyle", (el: { radius: string }) => ({ borderRadius: el.radius }));
});
afterEach(() => vi.unstubAllGlobals());

describe("framed", () => {
  const slab = { x: 0, y: 0, width: 50, height: 50, radius: 0, z: 8 };
  const el = (...r: Parameters<typeof rect>) =>
    ({ getBoundingClientRect: () => rect(...r) }) as unknown as Element;
  const read = (el: Element, whole = true, within?: number) => {
    const clips = createClips();
    const e = { el, clippers: [list], within };
    const [, corners] = clips.cut(e, el.getBoundingClientRect(), whole) ?? [];
    corners?.([25, 25, 25, 25]);
    return clips.framed([e], [{ ...slab, y: 100 }], 0, 30);
  };
  const list = box("12px");

  it("puts a slab for the list before one that is turned and cut", () => {
    const [frame, cut, ...more] = read(el(20, 70, 50, 50));
    expect(more).toEqual([]);
    // It ends below, where the card is cut, and nowhere else.
    expect(frame).toMatchObject({ x: -400, y: -370, width: 1000, height: 500, z: 0, opacity: 0 });
    expect(frame?.radii).toEqual([0, 0, 0, 0]);
    // Cut in the corner, it has that of the list.
    expect(read(el(170, 70, 50, 50))[0]?.radii).toEqual([0, 0, 12, 0]);
    expect(cut?.within).toBe(frame?.nr);
  });

  it("says what one that is cut to a box is in whole", () => {
    const [frame, cut] = read(el(20, -10, 50, 50), false);
    expect(frame).toMatchObject({ y: 30, height: 500 }); // cut above
    expect(cut?.whole).toEqual({ x: 0, y: 90, width: 50, height: 50, radii: [25, 25, 25, 25] });
    expect(cut?.y).toBe(100);
  });

  it("ends on all sides in a list that is lit", () => {
    const [frame] = read(el(20, -10, 50, 50), false, 1);
    expect(frame).toMatchObject({ x: 0, y: 30, width: 200, height: 100 });
    expect(frame?.radii).toEqual([12, 12, 12, 12]);
  });

  it("leaves what is seen whole", () => {
    expect(read(el(20, 20, 50, 50), false)).toEqual([{ ...slab, y: 100 }]);
  });
});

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
    const [seen, corners] = createClips().cut({ el: any, clippers: [box(radius)] }, r, false) ?? [];
    return { seen, corners: corners?.(own) };
  };

  it("is all of it, or nothing", () => {
    const { seen, corners } = cut(rect(20, 20, 40, 40), [20, 20, 20, 20]);
    expect(seen).toMatchObject({ left: 20, top: 20, width: 40, height: 40 });
    expect(corners).toEqual([20, 20, 20, 20]);
    expect(
      createClips().cut({ el: any, clippers: [box()] }, rect(20, 120, 40, 40), false),
    ).toBeNull();
    // What is turned, or a shape, is kept whole.
    expect(createClips().cut({ el: any, clippers: [box()] }, rect(20, 90, 40, 40), true)).toEqual(
      [],
    );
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
