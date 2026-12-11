import { describe, expect, it } from "vitest";
import { AUTO_DEPTH, depthRules } from "./annotate.ts";

describe("depthRules", () => {
  it("uses the caller's heights when given", () => {
    expect(depthRules({ ".card": 8, dialog: 24 })).toEqual([
      [".card", 8],
      ["dialog", 24],
    ]);
  });

  it("falls back to heights by role", () => {
    expect(depthRules(undefined)).toEqual(AUTO_DEPTH.map(([s, z]) => [s, z]));
    expect(depthRules({})).toEqual(AUTO_DEPTH.map(([s, z]) => [s, z]));
  });

  it("orders the roles from low to high, so overlays win", () => {
    const z = (needle: string) => AUTO_DEPTH.find(([s]) => s.includes(needle))?.[1] ?? -1;
    expect(z("nav")).toBeLessThan(z("button"));
    expect(z("button")).toBeLessThan(z("card"));
    expect(z("card")).toBeLessThan(z("popover"));
    expect(z("popover")).toBeLessThan(z("dialog"));
  });
});
