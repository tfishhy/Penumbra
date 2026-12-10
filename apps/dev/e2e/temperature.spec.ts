import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Colour temperature (roadmap 9.9): a light given in kelvin takes that
// colour, so a 2000 K sun warms the page and a 10 000 K one cools it.

test.use({ viewport: { width: 1280, height: 800 } });

const warmth = ([r = 0, , b = 0]: number[]) => r - b;

test("temperature: a low-kelvin sun warms the page, a high one cools it", async ({ page }) => {
  test.setTimeout(90_000);
  await waitForScene(page, "/scenarios.html?s=day");
  const at = async (temperature: number) => {
    await page.evaluate((k) => {
      const scene = (window as unknown as { penumbra: { setLights: (l: unknown[]) => void } })
        .penumbra;
      scene.setLights([
        { type: "directional", angle: 160, elevation: 45, intensity: 1, temperature: k },
        { type: "ambient", strength: 0.25 },
      ]);
    }, temperature);
    await page.waitForTimeout(1200);
    // Bare page below the cards, and a card's middle.
    return samplePixels(page, [
      [1180, 700],
      [640, 600],
    ]);
  };
  const warm = await at(2000);
  const cool = await at(10000);
  test.info().annotations.push({
    type: "temperature",
    description: `2000 K ${warm.map((p) => p.join(",")).join(" / ")}; 10000 K ${cool.map((p) => p.join(",")).join(" / ")}`,
  });
  for (const i of [0, 1]) {
    expect(warmth(warm[i] ?? []) - warmth(cool[i] ?? [])).toBeGreaterThan(15);
  }
});
