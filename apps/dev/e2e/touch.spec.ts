import { expect, test } from "@playwright/test";
import { advance, type Rgb, samplePixels, waitForScene, waitForStillScene } from "./pixels.ts";

// Roadmap 21.1: on a touch screen a finger carries the cursor light. A drag
// on a page that scrolls makes the browser cancel its pointer at the first
// pan (pointercancel; no more pointermoves), so before 21.1 the light stayed
// where the finger first touched. Touch events keep coming, so the light
// follows the finger; when it lifts at night the light glides back to the
// resting point (the visual viewport's centre, 18.2/20.1).
const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]: Rgb) => (0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)) * 255;

// Median luminance of a small patch, so text doesn't decide it. (cx, cy)
// is a point on the screen, where the finger touches: a drag pans the
// visual viewport, so it is offset into the layout viewport's px, where
// samplePixels (and clientX) work.
async function patch(page: import("@playwright/test").Page, cx: number, cy: number) {
  const o = await page.evaluate(() => ({
    x: visualViewport?.offsetLeft ?? 0,
    y: visualViewport?.offsetTop ?? 0,
  }));
  const pts: [number, number][] = [];
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) pts.push([o.x + cx + i * 6, o.y + cy + j * 6]);
  const l = (await samplePixels(page, pts)).map(lum).sort((a, b) => a - b);
  return l[Math.floor(l.length / 2)] ?? 0;
}

type TouchType = "touchStart" | "touchMove" | "touchEnd";

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  // Roadmap 21.4: the scenarios page has a phone layout, so it is no wider
  // than the screen (before: its card row widened the layout viewport to
  // 760 px on a 390 px screen).
  test("the scenarios page fits a phone", async ({ page }) => {
    await waitForScene(page, "/scenarios.html?s=day");
    const w = await page.evaluate(() => ({
      inner: innerWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(w.inner).toBe(390);
    expect(w.scroll).toBeLessThanOrEqual(390);
  });
  test("an aimed follow-spot follows the finger too", async ({ page }) => {
    // Held still (roadmap 22.1): the stage's dust keeps software busy.
    await waitForStillScene(page, "/scenarios.html?s=stage");
    await advance(page, 800);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 300, y: 700 }],
    });
    for (let k = 1; k <= 10; k++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: 300 - k * 22, y: 700 - k * 55 }],
      });
    // The clock is held, but the GPU isn't: on a slow host the first frame
    // moved on may be taken before it is on the canvas. A few more, then.
    await expect(async () => {
      await advance(page, 600);
      const under = await patch(page, 80, 150);
      const start = await patch(page, 300, 700);
      test.info().annotations.push({ type: "spot", description: `${under} vs ${start}` });
      expect(under - start).toBeGreaterThan(5);
    }).toPass({ timeout: 60_000 });
  });
  test("a dragging finger carries the light; lifted, it goes back to rest", async ({ page }) => {
    await waitForScene(page, "/scenarios.html?s=flashlight");
    await page.waitForTimeout(800);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: TouchType, x?: number, y?: number) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: y ?? 0 }],
      });
    // Drag from the bottom right to the top left; the page pans as it goes.
    await touch("touchStart", 300, 700);
    for (let k = 1; k <= 10; k++) await touch("touchMove", 300 - k * 22, 700 - k * 55);
    await page.waitForTimeout(600);
    const under = await patch(page, 80, 150);
    const start = await patch(page, 300, 700);
    test.info().annotations.push({ type: "held", description: `${under} vs ${start}` });
    expect(under - start).toBeGreaterThan(5);
    await touch("touchEnd");
    await page.waitForTimeout(800);
    const middle = await patch(page, 195, 422);
    const left = await patch(page, 80, 150);
    test.info().annotations.push({ type: "lifted", description: `${middle} vs ${left}` });
    expect(middle - left).toBeGreaterThan(5);
  });
});
