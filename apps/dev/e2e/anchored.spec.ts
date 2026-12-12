import { expect, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Roadmap 21.1: on iOS Safari the page scrolls on its own thread and the
// lighting was redrawn a frame or two later, so with a fixed canvas the
// shadows slid off their elements while scrolling and snapped back. The
// canvas is now anchored to the document: between frames it scrolls with
// the page, and each drawn frame moves it to the scroll offset minus a
// margin. It never makes the page longer.
test("the overlay scrolls with the page between frames", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
    const before = c.getBoundingClientRect().top;
    // The same task: no frame can run between the scroll and the read, as
    // when the browser scrolls ahead of the page's frames.
    window.scrollBy(0, 150);
    const during = c.getBoundingClientRect().top;
    return { before, during, scrolled: window.scrollY };
  });
  test.info().annotations.push({ type: "top", description: JSON.stringify(r) });
  expect(r.scrolled).toBe(150);
  // Fixed (before 21.1): during === before.
  expect(r.during).toBeCloseTo(r.before - 150, 0);
  // The next drawn frame puts it back a margin above the viewport.
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector("canvas[data-penumbra-overlay]")?.getBoundingClientRect().top,
      ),
    )
    .toBeCloseTo(r.before, 0);
});

test("the anchored overlay doesn't make the page longer or wider", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  const size = () =>
    page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
    ]);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(800);
  const lit = await size();
  await page.evaluate(() =>
    (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
  );
  expect(await page.locator("canvas[data-penumbra-overlay]").count()).toBe(0);
  expect(await size()).toEqual(lit);
});

// On a touch screen the canvas also reaches 48 px above and below the
// viewport, lighting already drawn for the strip a flick scrolls into
// before the next frame. With a mouse there is no margin (it cost +18 %).
test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("the canvas reaches 48 px above and below the viewport", async ({ page }) => {
    await waitForScene(page, "/robust.html");
    await page.waitForTimeout(800);
    const box = await page.locator("canvas[data-penumbra-overlay]").boundingBox();
    const height = await page.evaluate(() => window.innerHeight);
    expect(box?.y).toBeCloseTo(-48, 0);
    expect(box?.height).toBeCloseTo(height + 96, 0);
  });
});
