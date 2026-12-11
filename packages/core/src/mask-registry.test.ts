import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

const text = () => ({ dataset: { depthShape: "text" } }) as unknown as Element;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  draws.length = 0;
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

describe("text shapes", () => {
  it("are drawn again into the same slot when their text changes, keeping the old letters meanwhile", async () => {
    const onReady = vi.fn();
    const reg = createMaskRegistry(onReady);
    const el = text();
    expect(reg.slotFor(el)).toBeUndefined();
    await flush();
    draws[0]?.resolve({});
    await flush();
    const slot = reg.slotFor(el);
    expect(slot).toBe(0);
    expect(reg.takeReady().map((m) => m.slot)).toEqual([0]);

    reg.redraw(el);
    await flush();
    expect(draws).toHaveLength(2);
    expect(reg.slotFor(el)).toBe(slot); // the old shape still shows
    draws[1]?.resolve({});
    await flush();
    expect(reg.takeReady().map((m) => m.slot)).toEqual([slot]);
    expect(onReady).toHaveBeenCalledTimes(2);
  });

  it("drop a draw that a newer one overtook", async () => {
    const reg = createMaskRegistry(() => {});
    const el = text();
    reg.slotFor(el);
    reg.redraw(el); // the text changed while its first draw was in flight
    await flush();
    expect(draws).toHaveLength(2);
    draws[0]?.resolve({});
    await flush();
    expect(reg.takeReady()).toEqual([]);
    expect(reg.slotFor(el)).toBeUndefined();
    draws[1]?.resolve({});
    await flush();
    expect(reg.takeReady()).toHaveLength(1);
  });

  it("redraw() with no element redraws every text shape; a failed redraw keeps the old one", async () => {
    const reg = createMaskRegistry(() => {});
    const a = text();
    const b = text();
    reg.slotFor(a);
    reg.slotFor(b);
    await flush();
    for (const d of draws) d.resolve({});
    await flush();
    reg.takeReady();
    reg.redraw();
    await flush();
    expect(draws).toHaveLength(4);
    draws[2]?.reject(new Error("gone"));
    await flush();
    expect(reg.slotFor(a)).toBe(0);
  });

  it("give back the slot of an element removed while it was still drawing", async () => {
    const reg = createMaskRegistry(() => {});
    const els = Array.from({ length: 8 }, text);
    for (const el of els) reg.slotFor(el);
    const late = text();
    expect(reg.slotFor(late)).toBeUndefined(); // atlas full
    reg.retain(new Set(els.slice(1)));
    reg.slotFor(late);
    await flush();
    expect(draws.map((d) => d.el)).toContain(late);
  });
});
