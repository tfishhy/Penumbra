import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// Ambient (sky) light: contact shadows. Unlike a sun's shadow, they hug
// every side of an element and their width grows with its height.

const BACKGROUND = 238; // green channel of the page background
const LIT_TOLERANCE = 4;
const SHADOW_MARGIN = 15;

test.beforeEach(async ({ page }) => {
  await waitForScene(page);
  await page.evaluate(() => {
    const w = window as unknown as { penumbra: { setLights(l: unknown[]): void } };
    w.penumbra.setLights([{ type: "ambient", strength: 0.5 }]);
  });
});

test("sky light darkens all around an element, fading with distance", async ({ page }) => {
  const card = await box(page, ".card.tall"); // depth 24
  await expect(async () => {
    const [left, right, top, bottom, far] = await samplePixels(page, [
      [card.x - 3, card.cy],
      [card.right + 3, card.cy],
      [card.cx, card.y - 3],
      [card.cx, card.bottom + 3],
      [card.right + 120, card.cy], // 5σ away: nothing left
    ]);
    for (const side of [left, right, top, bottom]) {
      expect(side?.[1]).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
    }
    // No direction: left and right darken alike.
    expect(Math.abs((left?.[1] ?? 0) - (right?.[1] ?? 0))).toBeLessThanOrEqual(3);
    expect(far?.[1]).toBeGreaterThanOrEqual(BACKGROUND - LIT_TOLERANCE);
  }).toPass();
  await page.screenshot({ path: test.info().outputPath("ambient.png") });
});

/** Width (90% → 10% of the darkening) of the contact shadow below an element. */
async function contactWidth(page: Page, selector: string) {
  const card = await box(page, selector);
  const ys = Array.from({ length: 120 }, (_, i) => card.bottom + 1 + i);
  const column = await samplePixels(
    page,
    ys.map((y) => [card.cx, y] as [number, number]),
  );
  const dark = column.map((px) => BACKGROUND - (px[1] ?? BACKGROUND));
  const max = Math.max(...dark);
  const first = (t: number) => dark.findIndex((d) => d <= t * max);
  return { max, width: first(0.1) - first(0.9) };
}

test("contact shadows are tighter under lower elements", async ({ page }) => {
  await expect(async () => {
    const low = await contactWidth(page, ".card"); // depth 8
    const high = await contactWidth(page, ".card.tall"); // depth 24
    expect(low.max).toBeGreaterThan(15);
    expect(high.width).toBeGreaterThan(low.width * 2); // 3× the height → ~3× the spread
    test.info().annotations.push({
      type: "contact shadow",
      description: `depth 8: ${low.width}px, depth 24: ${high.width}px`,
    });
  }).toPass();
});
