import { expect, type Page, test } from "@playwright/test";

const overlay = "canvas[data-penumbra-overlay]";

/** Read one pixel of a full-page screenshot (decoded in the browser, no PNG dependency). */
async function screenshotPixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, x, y }) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0);
      return Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    },
    { png, x, y },
  );
}

test("overlay is created and stays out of layout, hit-testing and a11y", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#status")).toHaveAttribute("data-state", "ready");

  const canvas = page.locator(overlay);
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("aria-hidden", "true");
  await expect(canvas).toHaveCSS("pointer-events", "none");
  await expect(canvas).toHaveCSS("position", "fixed");

  // Covers the whole viewport.
  const box = await canvas.boundingBox();
  expect(box).toEqual({ x: 0, y: 0, ...page.viewportSize() });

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

  await page.goto("/");
  await expect(page.locator("#status")).toHaveAttribute("data-state", "ready");
  const plain = await screenshotPixel(page, x, y);
  expect(plain).toEqual([236, 238, 242]); // the page background, #eceef2: overlay is invisible

  await page.goto("/?debug");
  await expect(page.locator("#status")).toHaveAttribute("data-state", "ready");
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
