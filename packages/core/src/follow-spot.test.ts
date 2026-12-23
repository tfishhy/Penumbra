import { describe, expect, it } from "vitest";
import { aimAtCursor, aimOf, followsCursor, type Light, resolveLight, spotReach } from "./light.ts";

const spot = resolveLight({ type: "spot", x: 500, y: 0, height: 600, cone: 10, target: "cursor" });
const point = resolveLight({ type: "point", x: 10, y: 10 });

describe("follow-spots", () => {
  it("are spotlights aimed at the cursor", () => {
    expect(followsCursor(spot)).toBe(true);
    expect(followsCursor(point)).toBe(false);
    expect(followsCursor(resolveLight({ type: "spot", target: { x: 1, y: 2 } }))).toBe(false);
  });

  it("aim at the given point, lighting it and not the far side", () => {
    const [aimed] = aimAtCursor([spot], { x: 200, y: 700 }) as [Light & { type: "spot" }];
    expect(aimed.target).toEqual({ x: 200, y: 700 });
    expect(spotReach(aimed, 200, 700)).toBe(1);
    expect(spotReach(aimed, 800, 700)).toBe(0);
  });

  it("point straight down before the pointer has moved", () => {
    const [aimed] = aimAtCursor([spot], null) as [Light & { type: "spot" }];
    expect(aimed.target).toEqual({ x: 500, y: 0 });
    expect(spotReach(aimed, 500, 0)).toBe(1);
  });

  it("leave other lights (and lists without follow-spots) as they are", () => {
    const lights = [point];
    expect(aimAtCursor(lights, { x: 1, y: 1 })).toBe(lights);
    const mixed = aimAtCursor([point, spot], { x: 1, y: 1 });
    expect(mixed[0]).toBe(point);
  });
});

describe("follow-spots under reduced motion", () => {
  it("stop following and point straight down", async () => {
    const { adaptLights } = await import("./theme.ts");
    const [still] = adaptLights([spot], { moreContrast: false, reducedMotion: true });
    expect(still && followsCursor(still)).toBe(false);
    expect(still?.type === "spot" && aimOf(still)).toEqual({ x: 500, y: 0 });
    const [moving] = adaptLights([spot], { moreContrast: false, reducedMotion: false });
    expect(moving && followsCursor(moving)).toBe(true);
  });
});
