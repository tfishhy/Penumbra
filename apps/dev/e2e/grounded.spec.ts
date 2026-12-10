import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Grounded shadows (roadmap 9.6): with `grounded`, an element is a solid
// block, so under a low sun its shadow starts at its base instead of
// floating off as a detached copy.

test.use({ viewport: { width: 1280, height: 800 } });

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("grounded: a long shadow stays attached to its element", async ({ page }) => {
  test.setTimeout(90_000);
  const sample = async (grounded: 0 | 1) => {
    await waitForScene(page, `/scenarios.html?s=golden&grounded=${grounded}`);
    await page.waitForTimeout(800);
    // Just under a card's bottom edge, near its right corner. The low sun
    // throws shadows down and to the left: the floating copy lands about
    // 20 px left of the card, so misses this point; a block's shadow starts
    // at its base and covers it.
    const [x, y] = await page.evaluate(() => {
      const r = document.querySelector(".cards article")?.getBoundingClientRect();
      return [(r?.right ?? 0) - 6, (r?.bottom ?? 0) + 6];
    });
    return (await samplePixels(page, [[x, y]]))[0] ?? [];
  };
  const floating = await sample(0);
  const grounded = await sample(1);
  test.info().annotations.push({
    type: "grounded",
    description: `beside the card's top: floating ${floating.join(",")}, grounded ${grounded.join(",")}`,
  });
  expect(lum(floating) - lum(grounded)).toBeGreaterThan(15);
});
