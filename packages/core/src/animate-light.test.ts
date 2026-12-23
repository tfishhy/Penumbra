import { describe, expect, it } from "vitest";
import { animateLight, type Hues, huesAt, huesOf } from "./animate-light.ts";
import { isAnimated, type LightInput, resolveLight, type TubeLight } from "./light.ts";
import { parseColor } from "./material.ts";
import { adaptLights } from "./theme.ts";

describe("a light that goes through colours (roadmap 95.1)", () => {
  const lamp = (over: object = {}) =>
    resolveLight({ type: "point", x: 0, y: 0, colorsPeriod: 10, ...over } as LightInput);
  const at = (over: object, t: number) => animateLight(lamp(over), t).color ?? "";
  const two = { colors: "#ff0000, rgb(0, 0, 255)" };

  it("is each of them in turn, and comes round", () => {
    expect(at(two, 0)).toBe("#ff0000");
    expect(at(two, 5)).toBe("#0000ff");
    expect(at(two, 10)).toBe("#ff0000");
    // On the way it is neither, and no darker than the darker of them.
    const [r = 0, , b = 0] = parseColor(at(two, 2.5)) ?? [];
    expect(Math.min(r, b)).toBeGreaterThan(0.3);
  });

  it("keeps white white", () => expect(at({ colors: "#ffffff, #ffffff" }, 3)).toBe("#ffffff"));

  it("goes round the rainbow without a jump, or a grey", () => {
    let last = parseColor(at({ colors: "rainbow" }, 0)) ?? [0, 0, 0];
    for (let t = 0.1; t <= 10; t += 0.1) {
      const now = parseColor(at({ colors: "rainbow" }, t)) ?? [0, 0, 0];
      // (As light: near black the numbers of a screen change much for little.)
      const step = now.map((v, i) => Math.abs(v ** 2.2 - (last[i] ?? 0) ** 2.2));
      expect(Math.max(...step)).toBeLessThan(0.12);
      expect(Math.max(...now) - Math.min(...now)).toBeGreaterThan(0.3);
      last = now;
    }
  });

  it("flows along a tube: the far end is where the near one was", () => {
    const tube = lamp({ type: "tube", x1: 0, y1: 0, x2: 9, y2: 0, colors: "rainbow" });
    const end = (animateLight(tube, 5) as TubeLight).colorEnd;
    expect(end).toBe(animateLight(tube, 2).color);
    expect(end).not.toBe(animateLight(tube, 5).color);
  });

  it("never flashes, and holds still for those who ask for less motion", () => {
    expect(at({ ...two, colorsPeriod: 0.01 }, 0.5)).toBe("#0000ff"); // a second a round
    const [still] = adaptLights([lamp({ ...two, color: "#abcdef" })], {
      moreContrast: false,
      reducedMotion: true,
    });
    expect(still && isAnimated(still)).toBe(false);
    expect(still?.color).toBe("#abcdef");
  });

  it("stays as it is with no colour it knows", () =>
    expect(at({ colors: "nonsense", color: "#abcdef" }, 3)).toBe("#abcdef"));
});

describe("a light that drifts (roadmap 95.3)", () => {
  const lamp = resolveLight({ type: "point", x: 300, y: 200, drift: 40 });
  const places = Array.from({ length: 200 }, (_, i) => animateLight(lamp, i) as typeof lamp);

  it("keeps near its place, and gets about", () => {
    const xs = places.map((l) => ("x" in l ? l.x - 300 : 0));
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(40);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(40);
    // Slowly: never more than a few px a second.
    for (const [i, x] of xs.entries())
      if (i) expect(Math.abs(x - (xs[i - 1] ?? 0))).toBeLessThan(15);
  });

  it("takes both ends of a tube along, and leaves a sun alone", () => {
    const tube = resolveLight({ type: "tube", x1: 0, x2: 100, y1: 0, y2: 0, drift: 40 });
    const at = animateLight(tube, 5) as TubeLight;
    expect(at.x2 - at.x1).toBeCloseTo(100);
    expect(at.x1).not.toBe(0);
    const sun = resolveLight({ type: "directional", drift: 40 });
    expect(animateLight(sun, 5)).toEqual(sun);
  });

  it("holds still under reduced motion", () => {
    expect(isAnimated(lamp)).toBe(true);
    const [still] = adaptLights([lamp], { moreContrast: false, reducedMotion: true });
    expect(still && isAnimated(still)).toBe(false);
  });
});

describe("an element's live colours (roadmap 95.2)", () => {
  const hex = (raw: string, ms: number) =>
    huesAt(huesOf(raw) as NonNullable<ReturnType<typeof huesOf>>, ms).map((c) =>
      c.map((v) => Math.round(v * 255)).join(" "),
    );

  it("reads colours and the seconds of a round", () => {
    expect(huesOf("rainbow 8")).toMatchObject({ period: 8000 });
    expect(huesOf("rainbow 8s")).toMatchObject({ period: 8000 });
    expect(huesOf("rainbow")).toMatchObject({ period: 12000 });
    expect(huesOf("rgb(255 0 0), #00f 2.5")).toMatchObject({ period: 2500 });
    expect(huesOf("rgb(255 0 0), #00f 2.5")?.stops).toHaveLength(2);
    expect(huesOf("rgb(255 0 0), #00f")?.stops).toHaveLength(2);
    // Never quicker than once a second.
    expect(huesOf("#f00, #00f 0.1")).toMatchObject({ period: 1000 });
    expect(huesOf("nonsense")).toBeNull();
    expect(huesOf("")).toBeNull();
  });

  it("goes from a colour to its opposite without a grey step", () => {
    for (let ms = 0; ms <= 5000; ms += 250) {
      const [c] = huesAt(huesOf("#2fb8ff, #ffa04a 10") as Hues, ms);
      expect(Math.max(...c) - Math.min(...c)).toBeGreaterThan(0.3);
    }
    // To white and back there is less and less of it.
    const [pale] = huesAt(huesOf("#2fb8ff, #ffffff 10") as Hues, 4500);
    expect(Math.max(...pale) - Math.min(...pale)).toBeLessThan(0.15);
  });

  it("the right edge has the colour the left one had", () => {
    expect(hex("#f00, #00f 10", 0)).toEqual(["255 0 0", "0 0 255"]);
    expect(hex("#f00, #00f 10", 5000)).toEqual(["0 0 255", "255 0 0"]);
    const later = hex("rainbow 10", 5000);
    expect(later[1]).toBe(hex("rainbow 10", 2000)[0]);
  });
});
