import { describe, expect, it } from "vitest";
import { blendLights, smooth } from "./ease.ts";
import { type Light, resolveLight } from "./light.ts";

const lamp = (x: number, color: string): Light =>
  resolveLight({ type: "point", x, y: 100, height: 300, color });
const sun = resolveLight({ type: "directional", angle: 90, strength: 0.6 });

describe("easing between lights (roadmap 12.4)", () => {
  it("eases in and out, from 0 to 1", () => {
    expect(smooth(0)).toBe(0);
    expect(smooth(1)).toBe(1);
    expect(smooth(0.5)).toBe(0.5);
    expect(smooth(0.1)).toBeLessThan(0.1); // slow start
    expect(smooth(-1)).toBe(0);
    expect(smooth(2)).toBe(1);
  });

  it("moves a light of the same type: position and colour in between", () => {
    const [mid] = blendLights([lamp(0, "#000000")], [lamp(200, "#ffffff")], 0.5);
    expect(mid?.type).toBe("point");
    expect(mid && "x" in mid ? mid.x : null).toBe(100);
    expect(mid?.color).toBe("#808080");
  });

  it("lands exactly on the new lights", () => {
    const to = [lamp(200, "#ff8800")];
    expect(blendLights([lamp(0, "#0000ff")], to, 1)).toEqual(to);
  });

  it("fades one type out as another fades in", () => {
    const out = blendLights([sun], [lamp(0, "#ffffff")], 0.25);
    expect(out.map((l) => l.type)).toEqual(["directional", "point"]);
    expect(out[0]?.strength).toBeCloseTo(sun.strength * 0.75);
    expect(out[1]?.intensity).toBeCloseTo(lamp(0, "#ffffff").intensity * 0.25);
  });

  it("fades out lights that go and in lights that come", () => {
    const out = blendLights([sun, lamp(0, "#ffffff")], [sun], 0.5);
    expect(out).toHaveLength(2);
    expect(out[1]?.strength).toBeCloseTo(lamp(0, "#ffffff").strength * 0.5);
  });
});
