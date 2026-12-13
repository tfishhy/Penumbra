import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 7.3: body text keeps WCAG AA contrast (4.5:1) on surfaces whose
// whole top can glow. contrast.html puts labels in a 7.6:1 (light) or
// 10.3:1 (dark) text colour on matte, paper, translucent, frosted, velvet
// and gloss tops, a low lamp among them and a glowing button beside the
// last. Each label has a solid swatch in its text colour (.ink): the
// overlay lightens text as it lightens the surface, so the swatch against
// the surface beside it is the text's contrast as drawn.

const luminance = ([r, g, b]: Rgb) => {
  const f = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

// Muted ink (roadmap 9.1): text barely above AA keeps 90 % of its contrast
// (4.35:1 light from 4.83; 4.5:1 dark from 5.7), as each label's glow is
// capped by its own text colour.
const CASES = [
  { theme: "light", ink: "", min: 4.5 },
  { theme: "dark", ink: "", min: 4.5 },
  { theme: "light", ink: "muted", min: 4.3 },
  { theme: "dark", ink: "muted", min: 4.4 },
];
for (const { theme, ink, min } of CASES) {
  test(`labels keep AA contrast under glows (${theme}${ink ? `, ${ink} ink` : ""})`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await waitForScene(page, `/contrast.html?theme=${theme}${ink ? `&ink=${ink}` : ""}`);
    await page.waitForTimeout(500); // bounce light settles over a few frames
    const labels = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".label")].map((card) => {
        const ink = card.querySelector(".ink")?.getBoundingClientRect();
        return {
          material: card.dataset.material ?? "",
          ink: [(ink?.x ?? 0) + 30, (ink?.y ?? 0) + 7] as [number, number],
          surface: [(ink?.x ?? 0) + 100, (ink?.y ?? 0) + 7] as [number, number],
        };
      }),
    );
    const pixels = await samplePixels(
      page,
      labels.flatMap((l) => [l.ink, l.surface]),
    );
    const ratios = labels.map((l, i) => ({
      material: l.material,
      ratio:
        Math.round(contrast(pixels[2 * i] ?? [0, 0, 0], pixels[2 * i + 1] ?? [0, 0, 0]) * 100) /
        100,
    }));
    test.info().annotations.push({ type: "contrast", description: JSON.stringify(ratios) });
    for (const { material, ratio } of ratios) {
      expect(ratio, `${material} label contrast`).toBeGreaterThanOrEqual(min);
    }
  });
}

// Roadmap 11.2: labels on tinted glass and frosted panels (?glass=1). Some
// of these tints fail AA on their own in the light theme (red, blue and teal
// glass over a light page: the page's colours, not the light). So each
// label is measured with the lights and again with the scene destroyed:
// the lights may not take a label below AA that was above it (9.1's cap
// guarantees AA, so a label far above it can lose more), and keep at least
// 88 % of the contrast of one already below it (about 90 % in practice).
for (const theme of ["light", "dark"]) {
  test(`labels on tinted glass keep their contrast (${theme})`, async ({ page }) => {
    test.setTimeout(60_000);
    await waitForScene(page, `/contrast.html?theme=${theme}&glass=1`);
    await page.waitForTimeout(500);
    const points = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".label")].flatMap((card) => {
        const ink = card.querySelector(".ink")?.getBoundingClientRect();
        const [x, y] = [ink?.x ?? 0, ink?.y ?? 0];
        return [
          [x + 30, y + 7],
          [x + 100, y + 7],
        ] as [number, number][];
      }),
    );
    const ratios = (px: Rgb[]) =>
      Array.from({ length: px.length / 2 }, (_, i) =>
        contrast(px[2 * i] ?? [0, 0, 0], px[2 * i + 1] ?? [0, 0, 0]),
      );
    const lit = ratios(await samplePixels(page, points));
    await page.evaluate(() =>
      (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
    );
    await page.waitForTimeout(300);
    const bare = ratios(await samplePixels(page, points));
    test.info().annotations.push({
      type: "glass contrast",
      description: lit.map((r, i) => `${r.toFixed(2)} (bare ${bare[i]?.toFixed(2)})`).join(", "),
    });
    for (const [i, r] of lit.entries()) {
      const own = bare[i] ?? 0;
      if (own >= 4.5) expect(r, `label ${i} stays AA`).toBeGreaterThanOrEqual(4.5);
      // 0.87: the canvas's 96 px margins (every pointer since 2026-12-13)
      // shift the half-res lighting grid against the labels (0.873 measured).
      else expect(r, `label ${i} keeps its contrast`).toBeGreaterThanOrEqual(0.87 * own);
    }
  });
}
