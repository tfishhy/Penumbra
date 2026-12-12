import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 18.2: at night a page lit only by the pointer is readable before
// the pointer arrives (and on touch screens, where it never hovers): the
// cursor rests at the viewport's centre, as strong as the night is dark,
// and a follow-spot aims there. In the flashlight scenario (night 1, a
// faint fill) the text of the card under the middle of the screen keeps
// 3:1 at load. Before 18.2 the page was black until the pointer moved.
const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

async function textContrast(page: import("@playwright/test").Page, text: string) {
  const box = await page.locator("article", { hasText: text }).first().boundingBox();
  if (!box) throw new Error(`no card ${text}`);
  // A grid over the card's upper half, where its title and line sit: the
  // brightest samples are the ink, the median the card.
  const points: [number, number][] = [];
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 12; j++)
      points.push([
        box.x + 8 + (i * (box.width - 16)) / 39,
        box.y + 6 + (j * box.height * 0.6) / 11,
      ]);
  const l = (await samplePixels(page, points)).map(lum).sort((a, b) => a - b);
  const ink = l[Math.floor(l.length * 0.98)] ?? 0;
  const ground = l[Math.floor(l.length / 2)] ?? 0;
  return (ink + 0.05) / (ground + 0.05);
}

test("a night lit by the pointer is readable before it arrives", async ({ page }) => {
  await waitForScene(page, "/scenarios.html?s=flashlight");
  // Headless Chromium sometimes sends a real pointermove at (0, 0) during
  // load (the mouse's notional spot), which puts the flashlight in the
  // corner. A pointerleave makes it the page without a pointer either way:
  // the light fades out there and comes back to rest.
  await page.evaluate(() =>
    document.documentElement.dispatchEvent(new PointerEvent("pointerleave")),
  );
  await page.waitForTimeout(800);
  const contrast = await textContrast(page, "Baked apples");
  test.info().annotations.push({ type: "contrast", description: contrast.toFixed(2) });
  expect(contrast).toBeGreaterThanOrEqual(3);
});

test("by day nothing rests: the cursor still waits for the pointer", async ({ page }) => {
  // 16.2's behaviour: a light page with a cursor light is its own colour
  // until the pointer arrives.
  await waitForScene(page, "/tutorial.html?step=5&sun=1&lamp=0");
  await page.waitForTimeout(800);
  const [centre, corner] = (await samplePixels(page, [
    [600, 600], // where 16.2's test puts the pointer
    [100, 680],
  ])) as [Rgb, Rgb];
  expect(Math.abs(lum(centre) - lum(corner)) * 255).toBeLessThan(4);
});

// Roadmap 19.2: the same without WebGPU. The scene sends the resting cursor
// to whichever renderer it has, so the CSS fallback's night layer cuts its
// pool at the middle of the screen before the pointer arrives.
test("the fallback's night is lit in the middle before the pointer arrives", async ({ page }) => {
  await waitForScene(page, "/scenarios.html?s=flashlight&renderer=css");
  await page.evaluate(() =>
    document.documentElement.dispatchEvent(new PointerEvent("pointerleave")),
  );
  await page.waitForTimeout(800);
  expect(await page.locator("#status").getAttribute("data-mode")).toBe("css");
  const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const [middle, corner] = (
    await samplePixels(page, [
      [Math.round(w / 2), Math.round(h / 2)],
      [w - 20, h - 20],
    ])
  ).map((c) => lum(c) * 255);
  test.info().annotations.push({ type: "css", description: `${middle} vs ${corner}` });
  expect((middle ?? 0) - (corner ?? 0)).toBeGreaterThan(3);
});

// Roadmap 20.1: on a phone page wider than the screen, mobile browsers widen
// the layout viewport (innerWidth 760 on a 390 px screen), so resting at its
// centre put the flashlight in the screen's bottom-right corner. It rests at
// the visual viewport's centre: what is actually on screen.
test.describe("on a phone page wider than the screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("the resting cursor is in the middle of the screen", async ({ page }) => {
    // ?wide: the scenarios page's desktop layout, which overflows a phone
    // (its own phone layout fits since roadmap 21.4).
    await waitForScene(page, "/scenarios.html?s=flashlight&wide");
    await page.evaluate(() =>
      document.documentElement.dispatchEvent(new PointerEvent("pointerleave")),
    );
    await page.waitForTimeout(800);
    const view = await page.evaluate(() => ({
      iw: innerWidth,
      vw: visualViewport?.width ?? innerWidth,
    }));
    // The premise: this page is wider than the screen.
    expect(view.iw).toBeGreaterThan(view.vw + 100);
    // Median luminance of a small patch at the screen's middle and at its
    // bottom-right corner (both on cards, so text doesn't decide it).
    const patch = async (cx: number, cy: number) => {
      const pts: [number, number][] = [];
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) pts.push([cx + i * 6, cy + j * 6]);
      const l = (await samplePixels(page, pts)).map((c) => lum(c) * 255).sort((a, b) => a - b);
      return l[Math.floor(l.length / 2)] ?? 0;
    };
    const middle = await patch(195, 422);
    const corner = await patch(360, 815);
    test.info().annotations.push({ type: "phone", description: `${middle} vs ${corner}` });
    expect(middle - corner).toBeGreaterThan(5);
  });
});
