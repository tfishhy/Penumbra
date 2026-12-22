import { describe, expect, it } from "vitest";
import { placeLight, readingLine } from "./hang.ts";
import { aimOf, isHung, type LightInput, resolveLight, type SpotLight } from "./light.ts";

const box = { x: 100, y: 200, width: 60, height: 20 };
const place = (l: LightInput, at?: typeof box | null, target?: typeof box | null) =>
  placeLight(resolveLight(l), at, target);

describe("lights that belong to elements", () => {
  it("hang from its middle, or an edge, x and y away", () => {
    expect(place({ type: "point", at: "#a" }, box)).toMatchObject({ x: 130, y: 210 });
    const l = place({ type: "beam", at: "#a", from: "bottom", x: 5, y: 2 }, box);
    expect(l).toMatchObject({ x: 135, y: 222 });
    // Plain lights from here on: nothing a worker couldn't be sent.
    expect(l).not.toHaveProperty("at");
    expect(l).not.toHaveProperty("from");
    expect(place({ type: "point", at: "#a", follow: 200 }, box)).not.toHaveProperty("follow");
    expect(place({ type: "tube", at: "#a", x1: -30, x2: 30 }, box)).toMatchObject({
      x1: 100,
      y1: 210,
      x2: 160,
      y2: 210,
    });
  });

  it("point at an element's middle", () => {
    expect(place({ type: "spot", x: 0, y: 0, target: "#b" }, undefined, box)).toMatchObject({
      target: { x: 130, y: 210 },
    });
    for (const [x, y, angle] of [
      [130, 400, 0],
      [0, 210, 90],
      [130, 0, 180],
      [230, 310, -45],
    ] as const) {
      const l = place({ type: "beam", x, y, target: "#b" }, undefined, box);
      expect(l).toMatchObject({ angle });
      expect(l).not.toHaveProperty("target");
    }
  });

  it("are out while the element isn't there, but keep their place in the list", () => {
    const out = place({ type: "spot", haze: 0.5, target: "#b" }, undefined, null);
    expect(out).toMatchObject({ type: "spot", strength: 0, intensity: 0, haze: 0, glare: 0 });
    expect(aimOf(out as SpotLight)).toEqual({ x: 0, y: 0 });
  });

  it("are told from lights with a place of their own", () => {
    const hung = (l: LightInput) => isHung(resolveLight(l));
    expect(hung({ type: "point", at: "#a" })).toBe(true);
    expect(hung({ type: "spot", target: "#a" })).toBe(true);
    // An SVG element has an x too, that isn't a number.
    expect(hung({ type: "spot", target: { x: { baseVal: 1 } } as unknown as Element })).toBe(true);
    expect(hung({ type: "spot", target: "cursor" })).toBe(false);
    expect(hung({ type: "spot", target: { x: 1, y: 2 } })).toBe(false);
    expect(hung({ type: "directional" })).toBe(false);
  });

  it("run down an element as it is read, and stop at its ends", () => {
    const list = { x: 40, y: 500, width: 4, height: 1000 };
    const y = (scroll: number) => readingLine(list, scroll, 700).y;
    expect([y(0), y(150), y(400), y(1150), y(3000)]).toEqual([500, 500, 750, 1500, 1500]);
    const lamp = place(
      { type: "point", at: "#a", from: "left", along: "scroll" },
      readingLine(list, 400, 700),
    );
    expect(lamp).toMatchObject({ x: 40, y: 750 });
    expect(lamp).not.toHaveProperty("along");
  });
});
