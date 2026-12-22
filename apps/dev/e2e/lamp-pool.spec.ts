import { expect, test } from "@playwright/test";
import { quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 16.1: a lamp reads as a local light on a light page. The
// tutorial's step 5 with the default sun kept (?sun=1): a warm lamp 220 px
// above the middle of the card grid, radius 600. The page under the lamp
// must be clearly brighter than the page away from it, and the far page
// keeps its hue (it may dim a little, never tint). Before 16.1 the lamp's
// pool was no brighter than the far page (the overlay only darkened where
// a light was blocked, so a lamp's light was "everywhere"), only peach.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const POOL: [number, number] = [744, 140]; // the page just above the grid, under the lamp
const FAR: [number, number] = [100, 680]; // the page's bottom-left corner
const SHADOW: [number, number] = [400, 146]; // above the Profile card: the lamp's shadow

async function sample(page: import("@playwright/test").Page, path: string) {
  await waitForScene(page, path);
  // The page's cursor light has to be off (16.2 tests it). No pointer moves
  // here, but the browser remembers where an earlier test left it and tells a
  // new page (tutorial-sun.spec.ts): so it is sent away.
  await page.evaluate(() =>
    document.documentElement.dispatchEvent(
      new PointerEvent("pointerleave", { pointerType: "mouse" }),
    ),
  );
  // The lamp's colour compiles after the first frames: on a slow host a
  // fixed wait sampled the page before it.
  await quiet(page);
  return (await samplePixels(page, [POOL, FAR, SHADOW])) as [Rgb, Rgb, Rgb];
}

test("a lamp's pool is brighter than the far page, which keeps its hue", async ({ page }) => {
  const [pool, far] = await sample(page, "/tutorial.html?step=5&sun=1");
  const [, plainFar] = await sample(page, "/tutorial.html?step=4");
  expect(luma(pool) - luma(far)).toBeGreaterThan(6); // before 16.1: −5
  // The far page: within 8 % of its colour under the sun alone, and as
  // blue as it was (b − r), not warmed by the lamp.
  expect(luma(far)).toBeGreaterThan(0.92 * luma(plainFar));
  expect(Math.abs(far[2] - far[0] - (plainFar[2] - plainFar[0]))).toBeLessThanOrEqual(2);
});

test("a lamp's shadow shows beside the sun's", async ({ page }) => {
  const [pool, , shadow] = await sample(page, "/tutorial.html?step=5&sun=1");
  const [, , sunOnly] = await sample(page, "/tutorial.html?step=4");
  // Darker than the same point under the sun alone, and than the pool.
  expect(luma(sunOnly) - luma(shadow)).toBeGreaterThan(15);
  expect(luma(pool) - luma(shadow)).toBeGreaterThan(25);
});

// Roadmap 16.2: the cursor light at default settings (with the default sun
// and sky) reads on a light page: its pool is brighter than the far page.
// It fades in with the pointer and out when it leaves, so afterwards the
// page is back to its own colour. Before 16.2 the cursor had no pool and
// the page looked the same with or without it.
test("the cursor's pool reads on a light page, and leaves with the pointer", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=5&sun=1&lamp=0");
  await page.mouse.move(600, 520);
  await page.waitForTimeout(1500);
  const [under, far] = (await samplePixels(page, [[600, 600], FAR])) as [Rgb, Rgb];
  expect(luma(under) - luma(far)).toBeGreaterThan(8); // before 16.2: 0
  await page.evaluate(() =>
    document.documentElement.dispatchEvent(new PointerEvent("pointerleave")),
  );
  await expect(async () => {
    const [left] = (await samplePixels(page, [FAR])) as [Rgb];
    expect(luma(left)).toBeGreaterThan(luma(far) + 8);
  }).toPass({ timeout: 45_000 });
});
