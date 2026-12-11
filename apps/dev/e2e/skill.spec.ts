import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 11.4: the penumbra-depth skill's worked examples, run as written
// (skill.html), light up: every element they raise is lit, and the probe
// element casts a shadow below it (light themes) or lifts (dark theme), as
// measured against the same page with the scene destroyed.
const EXAMPLES = [
  { name: "dashboard", probe: ".stat", where: "below", change: "darker" },
  { name: "modal", probe: ".modal", where: "on", change: "lighter" },
  { name: "landing", probe: ".card", where: "below", change: "darker" },
] as const;

const sum = ([r, g, b]: [number, number, number]) => r + g + b;

for (const { name, probe, where, change } of EXAMPLES) {
  test(`the skill's ${name} example lights up`, async ({ page }) => {
    test.setTimeout(60_000);
    await waitForScene(page, `/skill.html?example=${name}`);
    const { mode, slabs, raised } = await page.evaluate(() => {
      const s = (window as unknown as { penumbra: { mode: string; stats(): { slabs: number } } })
        .penumbra;
      return {
        mode: s.mode,
        slabs: s.stats().slabs,
        raised: document.querySelectorAll("#example [data-depth]").length,
      };
    });
    expect(mode).toBe("webgpu");
    expect(slabs).toBe(raised);

    await page.waitForTimeout(500);
    const b = await box(page, probe);
    const point: [number, number] = where === "below" ? [b.cx, b.bottom + 8] : [b.x + 12, b.y + 12];
    const [lit] = await samplePixels(page, [point]);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
    );
    await page.waitForTimeout(200);
    const [bare] = await samplePixels(page, [point]);
    const delta = sum(lit ?? [0, 0, 0]) - sum(bare ?? [0, 0, 0]);
    test.info().annotations.push({ type: "delta", description: `${name}: ${delta}` });
    if (change === "darker") expect(delta).toBeLessThan(-15);
    else expect(delta).toBeGreaterThan(6);
  });
}
