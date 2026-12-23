import { describe, expect, it } from "vitest";
import { firstLight } from "./first.ts";
import { DEFAULT_LIGHT, shadowStep } from "./light.ts";

/** The rule for boxes in the part of the sheet that everyone gets. */
const boxes = (css: string) => /\{--penumbra-list-first:([^}]*)\}/.exec(css)?.[1] ?? "";

describe("firstLight", () => {
  it("drops the sun's shadow where the scene will", () => {
    const [x] = shadowStep(DEFAULT_LIGHT);
    expect(boxes(firstLight())).toContain(`calc(var(--penumbra-z)*${Number(x.toFixed(2))}px)`);
  });

  it("follows the system's theme when the scene does", () => {
    expect(firstLight({ theme: "light" })).not.toContain("prefers-color-scheme");
    expect(firstLight({ theme: "auto" })).toContain("prefers-color-scheme:dark");
    // A preset brings its own.
    expect(firstLight({ preset: "neon-night" })).toBe(
      firstLight({ preset: "neon-night", theme: "dark" }),
    );
  });

  it("follows a page that switches its theme itself", () => {
    const css = firstLight({ theme: "page", dark: ".dark, [data-theme=dark]" });
    expect(css).not.toContain("prefers-color-scheme");
    expect(css).toContain(":root:is(.dark, [data-theme=dark]):not([data-penumbra-lit])");
  });

  it("takes heights from the stylesheet for the elements it is told of", () => {
    const css = firstLight({ elements: ".card, .button" });
    expect(css).toContain("--penumbra-z:max(0,var(--lit-depth,0))");
    expect(css).toContain(":is([data-depth],.card, .button)");
    expect(firstLight()).not.toContain("--lit-depth");
  });

  it("lifts what is high on a dark page, not on a light one", () => {
    expect(boxes(firstLight({ theme: "dark" }))).toContain("100vmax");
    expect(boxes(firstLight())).not.toContain("100vmax");
  });

  it("leaves out lights that CSS has no shadow for", () => {
    const css = firstLight({ lights: [{ type: "point", x: 100, y: 100 }] });
    expect(boxes(css)).toBe("0 0 #0000");
  });

  it("has the default sun go down with the night", () => {
    expect(boxes(firstLight({ night: 1 }))).not.toContain("/0.4)");
  });

  it("takes a shadow colour of any kind", () => {
    const css = firstLight({ light: { shadowColor: "rebeccapurple" } });
    expect(css).toContain("color-mix(in srgb,rebeccapurple 40%,#0000)");
  });

  it("stays small", () => {
    expect(firstLight({ theme: "auto" }).length).toBeLessThan(6600);
  });

  it("leaves out what only covers lit elements", () => {
    // Marked before the light is there (covers.ts), it flashed a shadow.
    const shadows = firstLight()
      .split("\n")
      .filter((l) => l.includes("{box-shadow:var("));
    expect(shadows.length).toBeGreaterThan(0);
    for (const rule of shadows) expect(rule).toMatch(/:not\([^)]*\[data-penumbra-cover\]/);
  });
});
