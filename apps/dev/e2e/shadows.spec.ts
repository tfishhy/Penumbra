import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// M1 exit criterion, as measurements on real rendered pixels. All positions
// come from the DOM, so the tests don't depend on fonts or exact layout.
// Default light: shadows fall toward the bottom-right (angle 135°).
// These test the directional model alone, so the page runs with ?ambient=0:
// sky light (contact shadows, ambient.spec.ts) darkens *every* side.

const BACKGROUND = 238; // green channel of the page background, #eceef2
const WHITE = 255; // card surface
// The lit side isn't perfectly untouched: a Gaussian penumbra has a faint
// tail in every direction (~1% coverage at 2σ). Allow that, while the shadow
// side must be darker by a clear margin.
const LIT_TOLERANCE = 4;
const SHADOW_MARGIN = 15;

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/fixture.html?ambient=0");
});

test("the badge casts a shadow onto the card beneath it, away from the light", async ({ page }) => {
  const badge = await box(page, ".badge");
  await expect(async () => {
    const [below, above] = await samplePixels(page, [
      [badge.cx, badge.bottom + 2], // just downlight of the badge, on the card
      [badge.cx, badge.y - 3], // just uplight of the badge, on the card
    ]);
    expect(below?.[1]).toBeLessThan(WHITE - SHADOW_MARGIN); // visibly shadowed
    expect(above?.[1]).toBeGreaterThanOrEqual(WHITE - LIT_TOLERANCE); // lit side
  }).toPass();
  await page.screenshot({
    path: test.info().outputPath("badge.png"),
    clip: { x: badge.x - 40, y: badge.y - 30, width: badge.width + 80, height: badge.height + 60 },
  });
});

test("cards cast onto the page on the side away from the light", async ({ page }) => {
  const card = await box(page, ".card");
  await expect(async () => {
    const [right, left, bottom, top] = await samplePixels(page, [
      [card.right + 3, card.cy],
      [card.x - 3, card.cy],
      [card.cx, card.bottom + 3],
      [card.cx, card.y - 3],
    ]);
    expect(right?.[1]).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
    expect(bottom?.[1]).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
    expect(left?.[1]).toBeGreaterThanOrEqual(BACKGROUND - LIT_TOLERANCE);
    expect(top?.[1]).toBeGreaterThanOrEqual(BACKGROUND - LIT_TOLERANCE);
  }).toPass();
});

/**
 * Width of a shadow's soft edge: walk right from the card's edge, take the
 * darkening (background − pixel) along the row, and measure the distance
 * between where it falls to 90% and to 10% of its maximum. For a Gaussian
 * edge this is ~2.56σ, so it should scale with the height gap.
 */
async function penumbraWidth(page: import("@playwright/test").Page, selector: string) {
  const card = await box(page, selector);
  const xs = Array.from({ length: 90 }, (_, i) => card.right + 1 + i);
  const row = await samplePixels(
    page,
    xs.map((x) => [x, card.cy] as [number, number]),
  );
  const dark = row.map((px) => BACKGROUND - (px[1] ?? BACKGROUND));
  const max = Math.max(...dark);
  const first = (t: number) => dark.findIndex((d) => d <= t * max);
  return { max, width: first(0.1) - first(0.9) };
}

test("higher elements cast softer shadows (height-dependent penumbra)", async ({ page }) => {
  await expect(async () => {
    const low = await penumbraWidth(page, ".card"); // depth 8
    const high = await penumbraWidth(page, ".card.tall"); // depth 24
    expect(low.max).toBeGreaterThan(15);
    expect(high.max).toBeGreaterThan(15);
    // 3x the height gap → ~3x the blur. Require clearly more than 2x.
    expect(high.width).toBeGreaterThan(low.width * 2);
    test.info().annotations.push({
      type: "penumbra",
      description: `depth 8: ${low.width}px, depth 24: ${high.width}px`,
    });
  }).toPass();
  await page.screenshot({ path: test.info().outputPath("m1-shadows.png") });
});

test("light direction follows the angle setting", async ({ page }) => {
  // Light from the right (shadows toward 270° = left): the lit side swaps.
  await waitForScene(page, "/fixture.html?angle=270&ambient=0");
  const card = await box(page, ".card");
  await expect(async () => {
    const [right, left] = await samplePixels(page, [
      [card.right + 3, card.cy],
      [card.x - 3, card.cy],
    ]);
    expect(left?.[1]).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
    expect(right?.[1]).toBeGreaterThanOrEqual(BACKGROUND - LIT_TOLERANCE);
  }).toPass();
});
