import { describe, expect, it } from "vitest";
import { DEFAULT_LIGHT, type Light, resolveLight } from "./light.ts";
import { adaptLights, CONTRAST_GAIN, resolveTheme, THEME_LIGHTS } from "./theme.ts";

const sun = resolveLight({ type: "directional" });
const cursor = resolveLight({ type: "cursor" });
const sky = resolveLight({ type: "ambient" });
const none = { moreContrast: false, reducedMotion: false };

describe("adaptLights", () => {
  it("leaves lights alone without preferences", () => {
    const lights: Light[] = [sun, cursor, sky];
    expect(adaptLights(lights, none)).toEqual(lights);
  });

  it("drops cursor lights for reduced motion, keeping the rest", () => {
    expect(adaptLights([sun, cursor, sky], { ...none, reducedMotion: true })).toEqual([sun, sky]);
  });

  it("lights a tube all along instead of running, for reduced motion", () => {
    const tube = resolveLight({ type: "tube", chase: 2 });
    const [still] = adaptLights([tube], { moreContrast: false, reducedMotion: true });
    expect(still).toMatchObject({ chase: 0, intensity: tube.intensity });
  });
  it("stills flickering and pulsing lights for reduced motion", () => {
    const candle = { ...resolveLight({ type: "point" }), flicker: 0.5, pulse: 0.3 };
    expect(adaptLights([candle], { ...none, reducedMotion: true })).toEqual([
      { ...candle, flicker: 0, pulse: 0, drift: 0 },
    ]);
    expect(adaptLights([candle], none)).toEqual([candle]);
  });

  it("tones every shadow and highlight down for more contrast", () => {
    const [adapted] = adaptLights([sun], { ...none, moreContrast: true });
    expect(adapted?.strength).toBeCloseTo(sun.strength * CONTRAST_GAIN);
    expect(adapted?.intensity).toBeCloseTo(sun.intensity * CONTRAST_GAIN);
    expect(adapted).toMatchObject({ type: "directional", angle: DEFAULT_LIGHT.angle });
  });

  it("does not modify its input", () => {
    const lights = [sun];
    adaptLights(lights, { moreContrast: true, reducedMotion: true });
    expect(lights[0]).toBe(sun);
    expect(sun.strength).toBe(DEFAULT_LIGHT.strength);
  });
});

describe("themes", () => {
  it("auto follows the colour-scheme preference", () => {
    expect(resolveTheme("auto", { dark: true })).toBe("dark");
    expect(resolveTheme("auto", { dark: false })).toBe("light");
    expect(resolveTheme("dark", { dark: false })).toBe("dark");
  });

  it("the light rig is the plain defaults", () => {
    expect(THEME_LIGHTS.light).toEqual({ sun: {}, sky: {} });
  });

  it("the dark rig leans on highlights, with softer shadows", () => {
    const dark = resolveLight({ ...THEME_LIGHTS.dark.sun, type: "directional" });
    expect(dark.intensity).toBeGreaterThan(DEFAULT_LIGHT.intensity);
    expect(dark.type === "directional" && dark.softness).toBeGreaterThan(DEFAULT_LIGHT.softness);
  });
});
