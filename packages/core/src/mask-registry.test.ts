import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MASK_SLOTS, type MaskRegistry, maskCode, maskSpan, SHAPE_ONLY } from "./mask.ts";
import type { Slab } from "./slab.ts";

// No DOM in Node: the text rasteriser is mocked (each call returns a promise
// the test resolves), and OffscreenCanvas is a stub that records nothing.
const draws: { el: unknown; resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
vi.mock("./mask-text.ts", () => ({
  textImage: (el: unknown) =>
    new Promise((resolve, reject) => {
      draws.push({ el, resolve, reject });
    }),
}));

const { createMaskRegistry } = await import("./mask-registry.ts");

const text = (width = 100, height = 40, top = 0) =>
  ({
    dataset: { depthShape: "text" },
    offsetWidth: width,
    offsetHeight: height,
    getBoundingClientRect: () => ({ top, bottom: top + height }),
  }) as unknown as Element;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  draws.length = 0;
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal(
    "MutationObserver",
    class {
      observe() {}
    },
  );
  vi.stubGlobal(
    "OffscreenCanvas",
    class {
      getContext() {
        return { drawImage() {} };
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

/** The place in the atlas the registry gives an element's slab. */
const slotOf = (reg: MaskRegistry, el: Element): number | undefined => {
  const { offsetWidth: width, offsetHeight: height } = el as HTMLElement;
  const slab = { width, height } as Slab;
  reg.shape(slab, el, el);
  return slab.mask === undefined ? undefined : slab.mask % SHAPE_ONLY;
};

describe("text shapes", () => {
  it("are drawn again into the same slot when their text changes, keeping the old letters meanwhile", async () => {
    const onReady = vi.fn();
    const reg = createMaskRegistry(onReady);
    const el = text();
    expect(slotOf(reg, el)).toBeUndefined();
    await flush();
    draws[0]?.resolve({});
    await flush();
    const slot = slotOf(reg, el);
    expect(slot).toBe(0);
    expect(reg.takeReady().map((m) => m.slot)).toEqual([0]);

    reg.redraw(el);
    await flush();
    expect(draws).toHaveLength(2);
    expect(slotOf(reg, el)).toBe(slot); // the old shape still shows
    draws[1]?.resolve({});
    await flush();
    expect(reg.takeReady().map((m) => m.slot)).toEqual([slot]);
    expect(onReady).toHaveBeenCalledTimes(2);
  });

  it("drop a draw that a newer one overtook", async () => {
    const reg = createMaskRegistry(() => {});
    const el = text();
    slotOf(reg, el);
    reg.redraw(el); // the text changed while its first draw was in flight
    await flush();
    expect(draws).toHaveLength(2);
    draws[0]?.resolve({});
    await flush();
    expect(reg.takeReady()).toEqual([]);
    expect(slotOf(reg, el)).toBeUndefined();
    draws[1]?.resolve({});
    await flush();
    expect(reg.takeReady()).toHaveLength(1);
  });

  it("redraw() with no element redraws every text shape; a failed redraw keeps the old one", async () => {
    const reg = createMaskRegistry(() => {});
    const a = text();
    const b = text();
    slotOf(reg, a);
    slotOf(reg, b);
    await flush();
    for (const d of draws) d.resolve({});
    await flush();
    reg.takeReady();
    reg.redraw();
    await flush();
    expect(draws).toHaveLength(4);
    draws[2]?.reject(new Error("gone"));
    await flush();
    expect(slotOf(reg, a)).toBe(0);
  });

  it("give back the slot of an element removed while it was still drawing", async () => {
    const reg = createMaskRegistry(() => {});
    const els = Array.from({ length: MASK_SLOTS }, () => text());
    for (const el of els) slotOf(reg, el);
    const late = text();
    expect(slotOf(reg, late)).toBeUndefined(); // atlas full
    reg.retain(new Set(els.slice(1)));
    slotOf(reg, late);
    await flush();
    expect(draws.map((d) => d.el)).toContain(late);
  });
});

// Roadmap 101.2: a page of many headings.
describe("words there is no room for", () => {
  it("cast nothing until they are drawn, not the shadow of their box", async () => {
    const reg = createMaskRegistry(() => {});
    const el = text();
    expect(reg.shape({ width: 100, height: 40 } as Slab, el, el)).toBe(false);
    await flush();
    draws[0]?.resolve({});
    await flush();
    expect(reg.shape({ width: 100, height: 40 } as Slab, el, el)).toBe(true);
  });
  it("take the place of what is furthest from the window, if they are near it", async () => {
    const reg = createMaskRegistry(() => {});
    // One each 200 px: the last are far below the window (800 px high).
    const els = Array.from({ length: MASK_SLOTS }, (_, i) => text(100, 40, 200 * i));
    for (const el of els) slotOf(reg, el);
    const [far, near] = [text(100, 40, 9000), text(100, 40, 300)];
    slotOf(reg, far); // as far away itself: it waits
    slotOf(reg, near);
    await flush();
    for (const d of draws) d.resolve({});
    await flush();
    expect(draws.map((d) => d.el)).not.toContain(far);
    expect(slotOf(reg, near)).toBe(MASK_SLOTS - 1);
    expect(slotOf(reg, els[0] as Element)).toBe(0);
  });
  it("are drawn again when their box has another size", async () => {
    const reg = createMaskRegistry(() => {});
    const el = text(100, 40) as unknown as { offsetWidth: number };
    slotOf(reg, el as unknown as Element);
    slotOf(reg, el as unknown as Element);
    await flush();
    expect(draws).toHaveLength(1);
    el.offsetWidth = 60;
    slotOf(reg, el as unknown as Element);
    slotOf(reg, el as unknown as Element);
    await flush();
    expect(draws).toHaveLength(2);
  });
});

// Roadmap 27.1: a wide heading squeezed into one square cell cast a grainy,
// smeared shadow. It takes several cells side by side.
describe("wide shapes", () => {
  it("take as many cells as make their texels about square", () => {
    expect(maskSpan(32, 32)).toBe(1); // an icon
    expect(maskSpan(128, 20)).toBe(1); // already one texel per px
    expect(maskSpan(300, 120)).toBe(2);
    expect(maskSpan(900, 160)).toBe(4);
    expect(maskSpan(900, 900)).toBe(1); // squeezed alike both ways
  });

  it("get a run of cells in one row, shorter when there's no room", async () => {
    const reg = createMaskRegistry(() => {});
    const wide = () => text(900, 160);
    const els = [text(), ...Array.from({ length: 8 }, wide), text(300, 120)];
    for (const el of els) slotOf(reg, el);
    await flush();
    for (const d of draws) d.resolve({});
    await flush();
    // The icon-sized one in cell 0; seven headings in a whole row
    // each; the next has two cells left (2 and 3); the last, the one beside.
    expect(els.map((el) => slotOf(reg, el))).toEqual([
      maskCode(0, 1),
      ...[4, 8, 12, 16, 20, 24, 28].map((cell) => maskCode(cell, 4)),
      maskCode(2, 2),
      maskCode(1, 1),
    ]);
    // Freed together, taken together.
    reg.retain(new Set(els.filter((_, i) => i !== 1)));
    const next = wide();
    slotOf(reg, next);
    await flush();
    draws.at(-1)?.resolve({});
    await flush();
    expect(slotOf(reg, next)).toBe(maskCode(4, 4));
  });
});

describe("outlines", () => {
  // Blocks with a clip-path, as far as outlineOf looks at them.
  class Block {
    dataset = {};
    offsetWidth = 100;
    offsetHeight = 100;
    constructor(public clipPath: string) {}
    getClientRects = () => [{ width: 100 }];
  }
  const corner = { borderTopLeftRadius: "0px", borderTopRightRadius: "0px" };
  const base = { ...corner, borderBottomRightRadius: "0px", borderBottomLeftRadius: "0px" };
  beforeEach(() => {
    vi.stubGlobal("HTMLElement", Block);
    vi.stubGlobal("getComputedStyle", (el: Block) => ({ ...base, clipPath: el.clipPath }));
    vi.stubGlobal(
      "Image",
      class {
        decode = async () => {};
      },
    );
    vi.stubGlobal("createImageBitmap", async () => ({}));
  });
  const block = (clip: string) => new Block(clip) as unknown as Element & { clipPath: string };
  const settle = async () => {
    for (let i = 0; i < 5; i++) await flush();
  };

  it("cut alike share a place", async () => {
    const reg = createMaskRegistry(() => {});
    const [a, b, c] = [block("circle(40%)"), block("circle(40%)"), block("circle(30%)")];
    for (const el of [a, b, c]) slotOf(reg, el);
    await settle();
    expect([a, b, c].map((el) => slotOf(reg, el))).toEqual([0, 0, 1]);
  });

  it("are drawn again when they change, with the atlas full too", async () => {
    const reg = createMaskRegistry(() => {});
    const els = Array.from({ length: MASK_SLOTS }, (_, i) => block(`circle(${i + 1}%)`));
    for (const el of els) slotOf(reg, el);
    await settle();
    const last = els.at(-1) as Element & { clipPath: string };
    expect(slotOf(reg, last)).toBe(MASK_SLOTS - 1);
    reg.takeReady();
    last.clipPath = "circle(50%)";
    slotOf(reg, last);
    await settle();
    expect(slotOf(reg, last)).toBe(MASK_SLOTS - 1);
    expect(reg.takeReady().map((m) => m.slot)).toEqual([MASK_SLOTS - 1]);
  });

  it("are finished one after the other while a clip-path moves at every frame", async () => {
    const waiting: (() => void)[] = [];
    vi.stubGlobal(
      "Image",
      class {
        decode = () => new Promise<void>((r) => waiting.push(r));
      },
    );
    let read = 0;
    const reg = createMaskRegistry(() => read++);
    const el = block("circle(1%)");
    // Three frames for each drawing: the shape follows, a few frames behind.
    for (let i = 1; i <= 9; i++) {
      el.clipPath = `circle(${i}%)`;
      slotOf(reg, el);
      if (i % 3 === 0) for (const done of waiting.splice(0)) done();
      await settle();
    }
    expect(read).toBe(3);
    // It stops: read again after the last drawing, it is drawn as it is now.
    slotOf(reg, el);
    for (const done of waiting.splice(0)) done();
    await settle();
    expect(read).toBe(4);
    slotOf(reg, el);
    expect(waiting).toHaveLength(0);
  });
});
