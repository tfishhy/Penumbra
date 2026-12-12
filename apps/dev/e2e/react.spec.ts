import { expect, test } from "@playwright/test";
import { advance, box, samplePixels, waitForScene, waitForStillScene } from "./pixels.ts";

// penumbra-light/react on react.html, under StrictMode (effects run twice in
// development: the scene must survive being created, destroyed, re-created).

const overlay = "canvas[data-penumbra-overlay]";

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/react.html");
});

test("<DepthProvider> lights <Depth> elements, with exactly one canvas", async ({ page }) => {
  await expect(page.locator("#status")).toHaveText("webgpu");
  await expect(page.locator(overlay)).toHaveCount(1); // StrictMode's first scene is gone
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "8");
  const card = await box(page, "#card");
  // The default sun casts toward the bottom-right: the page below-right of
  // the card is shaded, the page on its left is not.
  await expect(async () => {
    const [shade, open] = await samplePixels(page, [
      [card.x + card.width * 0.6, card.bottom + 6],
      [card.x - 10, card.cy],
    ]);
    expect((shade?.[0] ?? 0) + 6).toBeLessThan(open?.[0] ?? 0);
  }).toPass();
});

test("prop changes reach the scene and the DOM", async ({ page }) => {
  await page.locator("#raise").click();
  await expect(page.locator("#card")).toHaveAttribute("data-depth", "24");
  await page.locator("#theme").click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { penumbra: { theme: string } }).penumbra.theme),
    )
    .toBe("dark");
});

test("unmounting the provider removes the overlay; remounting brings it back", async ({ page }) => {
  await page.locator("#toggle").click();
  await expect(page.locator(overlay)).toHaveCount(0);
  await page.locator("#toggle").click();
  await expect(page.locator(overlay)).toHaveCount(1);
});

// Roadmap 13.3: <DepthProvider transition={ms}> eases night (and lights)
// instead of switching at once.
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("transition eases a change of night; without it the change is immediate", async ({ page }) => {
  test.setTimeout(120_000);
  const far: [number, number] = [20, 700];
  // On the page's held clock (roadmap 23.3): under load a screenshot could
  // land seconds after "2.5 s in"; now it samples at exactly 2.5 s of 10.
  for (const transition of [10_000, 0]) {
    await waitForStillScene(page, `/react.html?transition=${transition}`);
    await advance(page, 800);
    const [day = []] = await samplePixels(page, [far]);
    await page.locator("#night").click();
    // React has rendered the change (and its effect reached the scene)
    // before the clock moves on.
    await expect(page.locator("#night")).toHaveText("Day");
    // The ease chunk loads in real time; 500 ms was too little under a
    // loaded run (25.4).
    await page.waitForTimeout(2000);
    // The fade's first frame asks for its effect (night, a hue), whose
    // shaders compile in the background: draw it, then wait until they can.
    await advance(page, 32);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
    );
    await advance(page, 2_500);
    const [mid = []] = await samplePixels(page, [far]);
    const midAt = 2_500;
    await advance(page, Math.max(32, transition + 1_500 - 2_500));
    const [end = []] = await samplePixels(page, [far]);
    test.info().annotations.push({
      type: `transition ${transition}`,
      description: `${lum(day).toFixed(0)} → ${lum(mid).toFixed(0)} (${midAt} ms) → ${lum(end).toFixed(0)}`,
    });
    expect(lum(end)).toBeLessThan(lum(day) - 15);
    const share = (lum(day) - lum(mid)) / (lum(day) - lum(end));
    if (transition > 0) {
      // Part of the way: neither the day nor the night yet.
      expect(share).toBeGreaterThan(0.03);
      expect(share).toBeLessThan(0.85);
    } else {
      expect(share).toBeGreaterThan(0.95);
    }
  }
});
