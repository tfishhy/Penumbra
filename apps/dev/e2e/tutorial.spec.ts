import { expect, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// docs/tutorial.md: every step of the tutorial's page (tutorial.html?step=N)
// starts the WebGPU renderer and runs without a page error, and each step
// lights the elements the doc has raised by then.
const RAISED = [4, 15, 15, 16, 16, 16, 15];

for (let step = 1; step <= 7; step++) {
  test(`tutorial step ${step} lights up`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await waitForScene(page, `/tutorial.html?step=${step}`);
    await page.waitForTimeout(500);
    const { mode, slabs, raised } = await page.evaluate(() => {
      const s = (window as unknown as { penumbra: { mode: string; stats(): { slabs: number } } })
        .penumbra;
      return {
        mode: s.mode,
        slabs: s.stats().slabs,
        raised: document.querySelectorAll("[data-depth]").length,
      };
    });
    expect(mode).toBe("webgpu");
    expect(raised).toBe(RAISED[step - 1]);
    expect(slabs).toBe(raised);
    expect(errors).toEqual([]);
  });
}
