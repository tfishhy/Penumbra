import { expect, type Page, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// waitForScene waits for "ready" with the full test timeout. The first test
// of a run pays for SwiftShader's cold start, which can take longer than
// expect()'s default 5 s on a 2-core CI runner (it did once).

const overlay = "canvas[data-penumbra-overlay]";

async function screenshotPixel(page: Page, x: number, y: number): Promise<number[]> {
  const [px] = await samplePixels(page, [[x, y]]);
  return px ?? [];
}

test("overlay is created and stays out of layout, hit-testing and a11y", async ({ page }) => {
  await waitForScene(page, "/fixture.html");

  const canvas = page.locator(overlay);
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  await expect(canvas).toHaveCSS("pointer-events", "none");
  // Anchored to the document (roadmap 21.1): absolutely positioned, it
  // covers the viewport and 96 px above and below it (ANCHOR_MARGIN, with a
  // mouse too since 2026-12-13; see anchored.spec).
  await expect(canvas).toHaveCSS("position", "absolute");
  const box = await canvas.boundingBox();
  const view = page.viewportSize() ?? { width: 0, height: 0 };
  expect(box).toEqual({ x: 0, y: -96, width: view.width, height: view.height + 192 });

  // A real mouse click at the button's coordinates reaches the button, even
  // though the canvas is on top of it.
  const button = page.locator("#click-me");
  const b = await button.boundingBox();
  if (!b) throw new Error("button not laid out");
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(button).toHaveText("Clicked 1 times");

  await page.screenshot({ path: test.info().outputPath("overlay.png") });
});

test("debug mode: the GPU really draws, blended over the page", async ({ page }) => {
  // A background pixel with no content (bottom-right corner).
  const vp = page.viewportSize();
  if (!vp) throw new Error("no viewport");
  const [x, y] = [vp.width - 5, vp.height - 5];

  await waitForScene(page, "/fixture.html");
  const plain = await screenshotPixel(page, x, y);
  expect(plain).toEqual([236, 238, 242]); // the page background, #eceef2: overlay is invisible

  await waitForScene(page, "/fixture.html?debug");
  // Premultiplied "over" blending: out = src + dst × (1 − srcAlpha).
  // src = (0.25, 0, 0.25) × 255, srcAlpha = 0.25, dst = (236, 238, 242).
  const expected = [63.75 + 236 * 0.75, 0 + 238 * 0.75, 63.75 + 242 * 0.75];
  // Retry until the first frame has been presented (rendering is async).
  await expect(async () => {
    const px = await screenshotPixel(page, x, y);
    px.forEach((c, i) => {
      expect(Math.abs(c - (expected[i] ?? 0))).toBeLessThanOrEqual(3);
    });
  }).toPass();

  await page.screenshot({ path: test.info().outputPath("overlay-debug.png") });
});
