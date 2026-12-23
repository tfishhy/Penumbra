import { describe, expect, it } from "vitest";
import { resolveLight } from "./light.ts";
import { PRESET_NAMES, presetLights } from "./presets.ts";

const view = { width: 1280, height: 800 };

describe("lighting presets", () => {
  it("every preset is a valid rig of at most 8 lights", () => {
    for (const name of PRESET_NAMES) {
      const { lights } = presetLights(name, view);
      expect(lights.length).toBeGreaterThan(0);
      expect(lights.length).toBeLessThanOrEqual(8);
      for (const l of lights) expect(() => resolveLight(l)).not.toThrow();
    }
  });
  it("places its lamps for the viewport", () => {
    const lamp = presetLights("desk-lamp", view).lights[0];
    const wide = presetLights("desk-lamp", { width: 2560, height: 800 }).lights[0];
    expect(lamp?.type).toBe("point");
    expect((wide as { x: number }).x).toBeCloseTo(2 * (lamp as { x: number }).x);
  });
  it("neon-night is a dark rig of two coloured tubes; sunset is warm and low", () => {
    const neon = presetLights("neon-night", view);
    expect(neon.theme).toBe("dark");
    expect(neon.lights.filter((l) => l.type === "tube")).toHaveLength(2);
    const sun = resolveLight(presetLights("sunset", view).lights[0] ?? { type: "directional" });
    expect(sun.type).toBe("directional");
    if (sun.type === "directional") expect(sun.elevation).toBeLessThan(20);
  });
  it("aurora is four soft lamps that drift, each going to the next one's colour", () => {
    const { theme, lights } = presetLights("aurora", view);
    expect(theme).toBeUndefined(); // for a page of either kind
    const lamps = lights.filter((l) => l.type === "point");
    expect(lamps).toHaveLength(4);
    for (const [i, lamp] of lamps.entries()) {
      expect(lamp.drift).toBeGreaterThan(0);
      expect(lamp.colors).toBe(`${lamp.color}, ${lamps[(i + 1) % 4]?.color}`);
    }
  });
  it("overcast has no direct light; gallery hangs three spots", () => {
    expect(presetLights("overcast", view).lights.every((l) => l.type === "ambient")).toBe(true);
    expect(presetLights("gallery", view).lights.filter((l) => l.type === "spot")).toHaveLength(3);
  });
});
