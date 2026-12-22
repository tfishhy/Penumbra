import { expect, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 36.2: the lamps in docs/lamps.md, as they are, on one page.
test("the lamps to copy shine, in a light and a dark theme", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 760 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const theme of ["light", "dark"]) {
    await waitForScene(page, `/lamps.html?theme=${theme}`);
    /** Redder on the left of the sign, bluer on its right, once it has struck. */
    const sides = async () => {
      const [l = [0, 0, 0], r = [0, 0, 0]] = await samplePixels(page, [
        [26, 262],
        [196, 262],
      ]);
      return l[0] - l[2] - (r[0] - r[2]);
    };
    await expect.poll(sides, { timeout: 45_000 }).toBeGreaterThan(20);
    // The picture light: warm under its bar, against the same card beside it.
    await quiet(page);
    const [under = [0, 0, 0], beside = [0, 0, 0]] = await samplePixels(page, [
      [320, 500],
      [590, 500],
    ]);
    expect(under[0] - under[2] - (beside[0] - beside[2])).toBeGreaterThan(8);
  }
  expect(errors).toEqual([]);
});
