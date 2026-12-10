import { describe, expect, it } from "vitest";
import { embossShadows, keyShadowDirection } from "./emboss.ts";
import { resolveLight } from "./light.ts";

const view = { x: 0, y: 0, width: 1000, height: 800 };
const close = (a: [number, number] | null, b: [number, number]) => {
  expect(a).not.toBeNull();
  expect(a?.[0]).toBeCloseTo(b[0]);
  expect(a?.[1]).toBeCloseTo(b[1]);
};

describe("embossed text follows the key light", () => {
  it("falls the way a sun's shadows fall", () => {
    close(
      keyShadowDirection([resolveLight({ type: "directional", angle: 90 })], null, view),
      [1, 0],
    );
    close(
      keyShadowDirection([resolveLight({ type: "directional", angle: 180 })], null, view),
      [0, 1],
    );
  });
  it("falls away from a lamp, from the middle of the view", () => {
    close(
      keyShadowDirection([resolveLight({ type: "point", x: 100, y: 400 })], null, view),
      [1, 0],
    );
  });
  it("follows the cursor, and ignores it while the pointer is away", () => {
    const cursor = [resolveLight({ type: "cursor" })];
    close(keyShadowDirection(cursor, { x: 500, y: 0 }, view), [0, 1]);
    expect(keyShadowDirection(cursor, null, view)).toBeNull();
  });
  it("takes the strongest light, and none for ambient alone", () => {
    const lights = [
      resolveLight({ type: "directional", angle: 90, strength: 0.2 }),
      resolveLight({ type: "point", x: 500, y: 0, strength: 0.6 }),
    ];
    close(keyShadowDirection(lights, null, view), [0, 1]);
    expect(keyShadowDirection([resolveLight({ type: "ambient" })], null, view)).toBeNull();
  });
  it("rounds the direction to 15° steps", () => {
    const d = keyShadowDirection([resolveLight({ type: "point", x: 0, y: 380 })], null, view);
    close(d, [1, 0]); // 2.3° off horizontal rounds to 0°
  });
  it("lights the glyph edge toward the light and shades the far one; engraved swaps them", () => {
    const [emboss, engrave] = embossShadows([1, 0], false);
    expect(emboss).toBe("-1px 0px 0 rgba(255,255,255,0.6), 1px 0px 0 rgba(0,0,0,0.22)");
    expect(engrave).toBe("1px 0px 0 rgba(255,255,255,0.6), -1px 0px 0 rgba(0,0,0,0.22)");
  });
});
