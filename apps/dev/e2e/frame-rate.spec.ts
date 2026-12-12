import { expect, type Page, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Roadmap 22.3: how often the canvas draws while lights move. Software
// WebGPU takes over a second a frame, so real time says nothing here; the
// page runs on Playwright's clock instead (requestAnimationFrame every 16 ms
// of fake time, 125 in 2 s), and stats().frames counts the frames drawn.
// - Animation alone (dust) is sent at most every ~29 ms: ≈ 30 fps.
// - A fade (setLights with a duration) draws every animation frame. Before
//   22.3 the frame loop's change asked for a frame one animation frame
//   later, so fades drew every other frame too (31 in 1 s).

test.use({ viewport: { width: 480, height: 320 } });

type W = { penumbra: { stats(): { frames: number }; setLights(l: unknown[], o?: unknown): void } };
const frames = (page: Page) =>
  page.evaluate(() => (window as unknown as W).penumbra.stats().frames);

test("animation alone draws at about 30 fps, not every frame", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await waitForScene(page, "/lab.html?light=lamp&dust=0.6&haze=0.4&quality=low");
  await page.clock.runFor(1000); // the animation chunk loads
  const before = await frames(page);
  await page.clock.runFor(2000);
  const n = (await frames(page)) - before;
  test.info().annotations.push({ type: "dust frames in 2 s", description: String(n) });
  expect(n).toBeGreaterThan(45); // it still animates
  expect(n).toBeLessThanOrEqual(66); // 30 fps (125 animation frames)
});

test("a fade draws every animation frame", async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await waitForScene(page, "/lab.html?light=lamp&haze=0&quality=low");
  await page.clock.runFor(1000);
  await page.evaluate(() =>
    (window as unknown as W).penumbra.setLights(
      [
        { type: "point", x: 400, y: 80, height: 220, strength: 0.7 },
        { type: "ambient", strength: 0.35 },
      ],
      { duration: 1500 },
    ),
  );
  await page.clock.runFor(100); // the ease chunk loads
  const before = await frames(page);
  await page.clock.runFor(1000);
  const n = (await frames(page)) - before;
  test.info().annotations.push({ type: "fade frames in 1 s", description: String(n) });
  expect(n).toBeGreaterThan(50); // before 22.3: 31
});
