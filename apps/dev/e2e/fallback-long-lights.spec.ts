import { expect, type Page, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 16.4: tube and area lights in the CSS fallback cast the shadows
// the GPU does. On the GPU each pixel is lit from the nearest point of the
// light's shape, so beside a tube a shadow stretches away from it and not
// along it. The fallback used one point for the whole element: a shadow
// grown on every side, dark above and below the card where the GPU's is
// light (above "Tall" under the tube: 123 vs 194; before 16.4 up to 71 off).
// Now it is a band of translated box-shadows; each sampled point must be
// within 20 of the GPU's.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function around(page: Page, path: string) {
  await waitForScene(page, path);
  await page.waitForTimeout(1500);
  const t = await page.evaluate(() => {
    const card = [...document.querySelectorAll("[data-depth]")].find((e) =>
      e.textContent?.trim().startsWith("Tall"),
    );
    const r = (card ?? document.body).getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
  const cx = (t.left + t.right) / 2;
  const cy = (t.top + t.bottom) / 2;
  const px = await samplePixels(page, [
    [t.left - 40, cy], // beside it, away from the tube
    [t.left - 90, cy],
    [cx, t.top - 20], // above and below: no stretch along the tube
    [cx, t.bottom + 20],
    [t.left - 40, t.top - 40], // off its corner
  ]);
  return px.map(luma);
}

for (const light of ["tube", "area"]) {
  test(`the fallback's ${light} light shadows match the GPU's`, async ({ page }) => {
    const query = `/lab.html?light=${light}&haze=0&theme=light`;
    const gpu = await around(page, `${query}&renderer=webgpu`);
    const css = await around(page, `${query}&renderer=css`);
    test.info().annotations.push({ type: light, description: JSON.stringify({ gpu, css }) });
    for (let i = 0; i < gpu.length; i++) {
      expect(Math.abs((css[i] ?? 0) - (gpu[i] ?? 0)), `point ${i}`).toBeLessThan(20);
    }
  });
}
