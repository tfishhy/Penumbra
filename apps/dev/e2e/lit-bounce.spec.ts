import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Bounce from lit surfaces (roadmap 10.5): at night a lamp's pool lights
// the room around it a little, in the page's colour, past its own reach.

const W = 1280;
const H = 800;
test.use({ viewport: { width: W, height: H } });

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// Candlelight: bare page a few hundred px from the candle (beside its pool),
// and the far top corner.
const NEAR: [number, number] = [Math.round(0.35 * W), Math.round(0.95 * H)];
const FAR: [number, number] = [Math.round(0.97 * W), Math.round(0.12 * H)];

test("a candle's pool lights the room around it", async ({ page }) => {
  test.setTimeout(90_000);
  // The candle flickers: under reduced motion it holds still, so the
  // samples don't depend on when they are taken (it failed 1 run in 3 by
  // 0.1 luma on the flicker's phase).
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForScene(page, "/scenarios.html?s=candle");
  await page.waitForTimeout(1200);
  const [near = [], far = []] = await samplePixels(page, [NEAR, FAR]);
  test.info().annotations.push({
    type: "bounce",
    description: `near ${near.join(",")} (lum ${lum(near).toFixed(1)}); far ${far.join(",")} (lum ${lum(far).toFixed(1)})`,
  });
  // Without the bounce: near 45,37,32 (38.3), far 38,32,29 (33.1). With it
  // the page beside the pool is lighter and warmer (its own cream × the
  // candle's orange), while the far corner, 1000 px off, stays as dark.
  // That corner lies in the photo card's shadow from the low candle; since
  // a night shadow is no longer counted twice (shadows.wgsl, "One shadow,
  // not two") it reads as the fill alone, 43,36,33 (37.3), not darker.
  expect(lum(near)).toBeGreaterThan(41);
  expect((near[0] ?? 0) - (near[2] ?? 0)).toBeGreaterThan(17);
  expect(lum(far)).toBeLessThan(40);
  expect(lum(near) - lum(far)).toBeGreaterThan(6);
});
