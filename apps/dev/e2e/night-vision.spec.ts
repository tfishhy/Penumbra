import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Night vision (roadmap 10.4): at night the darkest parts of the room lose
// colour and shift slightly blue (the Purkinje shift); lit pools keep theirs.

const W = 1280;
const H = 800;
test.use({ viewport: { width: W, height: H } });

// Candlelight: a warm candle low in the middle of the page, a warm fill.
const POOL: [number, number] = [Math.round(0.62 * W), Math.round(0.97 * H)];
const DARK: [number, number][] = [
  [Math.round(0.97 * W), Math.round(0.12 * H)],
  [Math.round(0.03 * W), Math.round(0.12 * H)],
];
// (The top corners, farthest from the candle: nearer it, its pool's bounce
// (10.5) warms the page on purpose.)
const warmth = ([r = 0, , b = 0]: number[]) => r - b;

test("night vision: the dark room is cool, the candle's pool stays warm", async ({ page }) => {
  test.setTimeout(90_000);
  await waitForScene(page, "/scenarios.html?s=candle");
  await page.waitForTimeout(1200);
  const [pool = [], ...dark] = await samplePixels(page, [POOL, ...DARK]);
  const darkWarmth = dark.map(warmth);
  test.info().annotations.push({
    type: "night vision",
    description: `pool ${pool.join(",")} (warmth ${warmth(pool)}); dark ${dark.map((d) => d.join(",")).join(" / ")} (warmth ${darkWarmth.join(", ")})`,
  });
  // Without night vision the dark corners measured 14–15 warm, the pool 121;
  // with it 8–9, and 10 once the pool's bounce (10.5) warms the room a little.
  expect(warmth(pool)).toBeGreaterThan(100);
  for (const w of darkWarmth) expect(w).toBeLessThan(12);
});
