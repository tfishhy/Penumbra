import { describe, expect, it } from "vitest";
import { dayAt, parseDay } from "./day.ts";

describe("a day", () => {
  it("is read from hours, times, two of them, or the visitor's clock", () => {
    expect(parseDay(17.5)).toEqual([17.5, 17.5]);
    expect(parseDay("17:30")).toEqual([17.5, 17.5]);
    expect(parseDay("7 20")).toEqual([7, 20]);
    expect(parseDay(["7:30", 19])).toEqual([7.5, 19]);
    expect(parseDay("20 6")).toEqual([20, 30]); // through the night
    expect(parseDay("now")).toBeNull();
    expect(parseDay("noonish")).toEqual([12, 12]);
  });

  it("has no jump in it: sun and moon change places in the dark", () => {
    let last = dayAt(0);
    for (let h = 1 / 60; h <= 24; h += 1 / 60) {
      const now = dayAt(h);
      expect(Math.abs((now.sun.strength ?? 0) - (last.sun.strength ?? 0))).toBeLessThan(0.02);
      expect(Math.abs((now.sun.intensity ?? 0) - (last.sun.intensity ?? 0))).toBeLessThan(0.04);
      expect(Math.abs(now.dark - last.dark)).toBeLessThan(0.03);
      // Its colour and its side may only change while it gives nothing.
      if (now.sun.angle !== undefined && Math.abs(now.sun.angle - (last.sun.angle ?? 0)) > 5)
        expect(Math.max(now.sun.strength ?? 0, last.sun.strength ?? 0)).toBeLessThan(0.02);
      last = now;
    }
  });

  it("is light by day and dark by night", () => {
    expect(dayAt(12).dark).toBe(0);
    expect(dayAt(9).dark).toBe(0);
    expect(dayAt(22).dark).toBe(1);
    expect(dayAt(3).dark).toBe(1);
    expect(dayAt(18).dark).toBeGreaterThan(0.1);
    expect(dayAt(18).dark).toBeLessThan(0.6);
    expect(dayAt(26)).toEqual(dayAt(2));
  });
});
