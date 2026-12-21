import { expect, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

interface Stats {
  frames: number;
  slabs: number;
  lightingSize: [number, number];
  lastFrame: { cpuMs: number; readMs: number; uploaded: number } | null;
  gpu: { binMs: number; shadeMs: number; compositeMs: number | null; totalMs: number } | null;
}

test("stats report slabs, CPU cost and GPU pass timings", async ({ page }) => {
  await waitForScene(page, "/fixture.html?quality=medium");
  // Nudge the light a few times so several frames render and GPU timings
  // (read back asynchronously, a few frames late) arrive.
  await expect(async () => {
    await page.evaluate(() => {
      const w = window as unknown as { penumbra: { setLight(l: { angle: number }): void } };
      w.penumbra.setLight({ angle: 130 + Math.random() * 10 });
    });
    await page.waitForTimeout(100);
    const s = await page.evaluate(
      () => (window as unknown as { penumbra: { stats(): Stats } }).penumbra.stats() as Stats,
    );
    expect(s.slabs).toBe(5); // 3 cards + badge + button
    expect(s.lightingSize).toEqual([640, 488]); // 1280 × (720 + 2 × 128 margin) at ½
    expect(s.lastFrame).not.toBeNull();
    // SwiftShader supports timestamp-query, so timings must arrive.
    expect(s.gpu?.shadeMs).toBeGreaterThan(0);
    expect(s.gpu?.compositeMs).toBeGreaterThan(0);
  }).toPass({ timeout: 10_000 });
});
