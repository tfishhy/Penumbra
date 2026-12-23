import { afterEach, describe, expect, it, vi } from "vitest";
import { type Hues, huesOf } from "./animate-light.ts";
import { liveColour, movingOf } from "./css-live.ts";

describe("live colours without WebGPU (roadmap 95.4)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const hues = (raw: string) => huesOf(raw) as Hues;

  it("a round ends where it begins, and takes the time given", () => {
    const { frames, timing } = movingOf(hues("#f00, #00f 6"), "--c", 0, false);
    expect(timing.duration).toBe(6000);
    expect(frames[0]).toEqual({ "--c": "rgb(255 0 0)" });
    expect(frames.at(-1)).toEqual(frames[0]);
    expect(frames[(frames.length - 1) / 2]).toEqual({ "--c": "rgb(0 0 255)" });
  });

  it("the far end is behind the near one", () => {
    const { frames } = movingOf(hues("#f00, #00f 6"), "--c", 1, false);
    expect(frames[0]).toEqual({ "--c": "rgb(0 0 255)" });
  });

  it("a veil's colour is as bright as it can be: its alpha says how much of it there is", () => {
    const { frames } = movingOf(hues("#800000, #008000"), "--c", 0, true);
    for (const frame of frames)
      expect(Math.max(...(String(frame["--c"]).match(/\d+/g) ?? []).map(Number))).toBe(255);
  });

  it("the same colours share a property, and other ones don't", () => {
    vi.stubGlobal("CSS", { registerProperty: vi.fn() });
    const one = liveColour("#f00, #00f 6");
    expect(one?.saturation).toBeCloseTo(1);
    expect(liveColour("#f00, #00f 6")?.name).toBe(one?.name);
    expect(liveColour("#f00, #00f 6", 1)?.name).not.toBe(one?.name);
    expect(liveColour("no colour")).toBeNull();
    vi.stubGlobal("CSS", {});
    expect(liveColour("#f00, #00f 6")).toBeNull(); // an older browser: its own colour
  });
});
