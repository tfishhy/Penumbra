import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// Phase 1 of docs/LIGHTING_ROADMAP.md: realism of shadows and light.

test.use({ deviceScaleFactor: 2 });

test("soft shadows at medium quality match high: no half-res banding", async ({ page }) => {
  // A patch of the Tall card's soft sun shadow on the page, every device px.
  const read = async (quality: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&quality=${quality}`);
    const tall = await box(page, ".tall");
    const points: [number, number][] = [];
    for (let y = tall.bottom + 6; y < tall.bottom + 36; y += 3) {
      for (let x = tall.x + 66; x < tall.x + 266; x += 0.5) points.push([x, y]);
    }
    return (await samplePixels(page, points)).map((c) => c[0] + c[1] + c[2]);
  };
  const medium = await read("medium");
  const high = await read("high");
  let worst = 0;
  for (let i = 0; i < medium.length; i++) {
    worst = Math.max(worst, Math.abs((medium[i] ?? 0) - (high[i] ?? 0)));
  }
  // Summed over 3 channels: the dithers' ±1 per channel, plus a little.
  expect(worst).toBeLessThanOrEqual(9);
});
