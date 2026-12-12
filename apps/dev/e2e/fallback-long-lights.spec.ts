import { expect, type Page, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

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

// Roadmap 24.2: the fallback drew a tube's long shadow as a stack of
// overlapping box-shadows sharing its darkness, which showed as bands and
// faded toward the far end where the GPU's shadow is even. Along the red
// glass card's shadow (lab tube, light theme), the largest departure of the
// luma profile from a straight line: GPU 1.2, CSS 7.4 before 24.2, 1.9 after
// (the copies now tile the sweep end to end, each at the full darkness).
test("a tube's long shadow is smooth in the fallback, as on the GPU", async ({ page }) => {
  const bands = async (q: string) => {
    await waitForScene(page, `/lab.html?light=tube&haze=0&theme=light${q}`);
    await page.waitForTimeout(1500);
    const card = await box(page, ".glass.red");
    // Its shadow runs ~115 px left of it, away from the tube: the inside
    // of it, a pixel apart, averaged over 5 rows.
    const xs = Array.from({ length: 84 }, (_, i) => Math.round(card.x) - 90 + i);
    const ys = [-2, -1, 0, 1, 2].map((d) => Math.round(card.cy) + d);
    const px = await samplePixels(
      page,
      ys.flatMap((y) => xs.map((x): [number, number] => [x, y])),
    );
    const l = xs.map(
      (_, i) =>
        ys.reduce((sum, _y, j) => sum + luma(px[j * xs.length + i] ?? [0, 0, 0]), 0) / ys.length,
    );
    // Least-squares line through the profile; the largest distance from it.
    const n = l.length;
    const mx = (n - 1) / 2;
    const my = l.reduce((a, b) => a + b, 0) / n;
    const slope =
      l.reduce((a, y, i) => a + (i - mx) * (y - my), 0) /
      l.reduce((a, _y, i) => a + (i - mx) ** 2, 0);
    return { dev: Math.max(...l.map((y, i) => Math.abs(y - (my + slope * (i - mx))))), mean: my };
  };
  const gpu = await bands("");
  const css = await bands("&renderer=css");
  test.info().annotations.push({
    type: "tube shadow banding",
    description: `gpu ${gpu.dev.toFixed(2)} (mean ${gpu.mean.toFixed(0)}) css ${css.dev.toFixed(2)} (mean ${css.mean.toFixed(0)})`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  expect(css.mean).toBeLessThan(200); // the premise: inside the shadow
  expect(css.dev).toBeLessThanOrEqual(Math.max(1.5 * gpu.dev, gpu.dev + 1.5));
});
