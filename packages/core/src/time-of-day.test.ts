import { describe, expect, it } from "vitest";
import { parseColor } from "./material.ts";
import { SUN_MIN_ELEVATION, SUN_NOON_ELEVATION, sunAt } from "./time-of-day.ts";

const rgb = (c: string | undefined) => parseColor(c) ?? [0, 0, 0];

describe("sunAt", () => {
  it("is high and white at noon, shadows straight down", () => {
    const noon = sunAt(12);
    expect(noon.angle).toBe(180);
    expect(noon.elevation).toBeCloseTo(SUN_NOON_ELEVATION);
    const [r, , b] = rgb(noon.color);
    expect(r - b).toBeLessThan(0.05);
  });

  it("is low and warm at dawn and dusk, shadows sweeping right then left", () => {
    const dawn = sunAt("6:30");
    const dusk = sunAt("17:30");
    expect(dawn.elevation).toBeLessThan(15);
    expect(dusk.elevation).toBeLessThan(15);
    expect(dawn.angle).toBeLessThan(120); // falling right
    expect(dusk.angle).toBeGreaterThan(240); // falling left
    // Dusk is more orange (less green) than dawn; both far warmer than noon.
    const [, dawnG, dawnB] = rgb(dawn.color);
    const [, duskG, duskB] = rgb(dusk.color);
    expect(duskG).toBeLessThan(dawnG);
    expect(dawnB).toBeLessThan(0.7);
    expect(duskB).toBeLessThan(0.5);
    expect(dusk.softness ?? 0).toBeGreaterThan(sunAt(12).softness ?? 0);
  });

  it("never sets below its minimum while up, and gives a faint moon at night", () => {
    expect(sunAt(6).elevation).toBe(SUN_MIN_ELEVATION);
    const night = sunAt(23);
    expect(night.strength).toBeLessThan(0.2);
    const [r, , b] = rgb(night.color);
    expect(b).toBeGreaterThan(r); // cool
  });

  it("reads hours, HH:MM strings and Dates alike", () => {
    expect(sunAt("17:30")).toEqual(sunAt(17.5));
    expect(sunAt(new Date(2026, 5, 1, 9, 15))).toEqual(sunAt(9.25));
    expect(sunAt(33)).toEqual(sunAt(9));
  });
});
