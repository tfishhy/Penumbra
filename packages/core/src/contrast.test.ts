import { describe, expect, it } from "vitest";
import { contrastRatio, glowCap, TEXT_CONTRAST } from "./contrast.ts";

const hex = (h: string) =>
  [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const screen = (c: [number, number, number], l: number) =>
  c.map((v) => l + v * (1 - l)) as [number, number, number];

describe("contrastRatio", () => {
  it("matches WCAG's reference values", () => {
    expect(contrastRatio(hex("#000000"), hex("#ffffff"))).toBeCloseTo(21, 5);
    expect(contrastRatio(hex("#767676"), hex("#ffffff"))).toBeCloseTo(4.54, 2);
  });
});

describe("glowCap", () => {
  it("keeps body text at 4.5:1 exactly at the cap", () => {
    const white = hex("#ffffff");
    const ink = hex("#4b5563"); // 7.6:1
    const cap = glowCap(white, ink);
    expect(cap).toBeGreaterThan(0.1);
    expect(cap).toBeLessThan(0.3);
    expect(contrastRatio(screen(white, cap), screen(ink, cap))).toBeCloseTo(TEXT_CONTRAST, 2);
  });
  it("lets high-contrast text take more glow than muted text", () => {
    const white = hex("#ffffff");
    expect(glowCap(white, hex("#111111"))).toBeGreaterThan(glowCap(white, hex("#4b5563")));
  });
  it("works the same way for light text on a dark surface", () => {
    const cap = glowCap(hex("#1e293b"), hex("#cbd5e1"));
    expect(cap).toBeGreaterThan(0.05);
    expect(cap).toBeLessThan(0.5);
  });
  it("lets text already below AA lose at most a tenth of its contrast", () => {
    const white = hex("#ffffff");
    const pale = hex("#999999"); // 2.8:1
    const cap = glowCap(white, pale);
    expect(contrastRatio(screen(white, cap), screen(pale, cap))).toBeCloseTo(
      contrastRatio(white, pale) * 0.9,
      2,
    );
  });
});
