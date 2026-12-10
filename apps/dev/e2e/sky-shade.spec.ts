import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Warm light, cool shade (roadmap 9.7). At golden hour the low orange sun
// warms what it lights, and the shadows, lit by the blue sky alone, take the
// sky's colour: the scenario sets no shadowColor, only a blue sky light.

test.use({ viewport: { width: 1280, height: 800 } });

const warmth = ([r = 0, , b = 0]: number[]) => r - b;

test("golden hour: lit surfaces are warmer, shadows take the sky's blue", async ({ page }) => {
  test.setTimeout(90_000);
  const sample = async (query: string) => {
    await waitForScene(page, `/scenarios.html?s=golden${query}`);
    await page.waitForTimeout(800);
    const points = await page.evaluate(() => {
      const r = document.querySelector(".cards article")?.getBoundingClientRect();
      if (!r) return [];
      // The card's middle (sunlit), and the page just past its bottom-left
      // corner, where its long shadow falls.
      return [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left - 10, r.bottom + 10],
      ] as [number, number][];
    });
    return samplePixels(page, points);
  };
  const [offLit = [], offShade = []] = await sample("&off");
  const [lit = [], shade = []] = await sample("");
  test.info().annotations.push({
    type: "sky-shade",
    description: `lit ${lit.join(",")} (off ${offLit.join(",")}), shade ${shade.join(",")} (off ${offShade.join(",")})`,
  });
  expect(warmth(lit) - warmth(offLit)).toBeGreaterThan(10);
  // The shade is bluer than red by more than the page itself is.
  expect(-warmth(shade) - -warmth(offShade)).toBeGreaterThan(20);
});
