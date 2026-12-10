import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// The preset showcase pages (roadmap 5.2): each preset lights a small
// product page, and the gallery shows all six at once.

test.use({ viewport: { width: 1280, height: 800 } });

test("preset pages: desk-lamp throws the hero's shadow away from its lamp; neon-night is magenta left, cyan right", async ({
  page,
}) => {
  await waitForScene(page, "/presets.html?preset=desk-lamp");
  await page.waitForTimeout(800);
  const hero = await box(page, ".hero");
  // The lamp hangs at the top left, so the shadow falls right and down.
  const [shadow = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(page, [
    [hero.right + 10, hero.cy],
    [hero.x - 30, hero.cy],
  ]);
  await waitForScene(page, "/presets.html?preset=neon-night");
  await page.waitForTimeout(800);
  const [left = [0, 0, 0], right = [0, 0, 0]] = await samplePixels(page, [
    [30, 400],
    [1250, 400],
  ]);
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  test.info().annotations.push({
    type: "preset pages",
    description: `desk-lamp shadow ${shadow.join(",")} vs open ${open.join(",")}; neon (${theme}) left ${left.join(",")}, right ${right.join(",")}`,
  });
  const lum = ([r, g, b]: number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  expect(lum(open) - lum(shadow)).toBeGreaterThan(25);
  expect(theme).toBe("dark");
  expect((left[0] ?? 0) - (left[1] ?? 0)).toBeGreaterThan(6);
  expect((right[1] ?? 0) - (right[0] ?? 0)).toBeGreaterThan(6);
});

test("the preset gallery lights all six presets, each in its own frame", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1968, height: 848 });
  await page.goto("/presets.html?gallery=1&quality=medium");
  const frames = page.frameLocator("iframe");
  await expect(page.locator("iframe")).toHaveCount(6);
  const modes: string[] = [];
  for (let k = 0; k < 6; k++) {
    const status = frames.nth(k).locator("#status[data-state='ready']");
    await status.waitFor({ state: "attached", timeout: 120_000 });
    modes.push((await status.getAttribute("data-mode")) ?? "");
  }
  await page.waitForTimeout(2000);
  // The centre of each frame's page, left of the hero: the page colour as lit.
  const points: [number, number][] = [0, 1, 2, 3, 4, 5].map((k) => [
    16 + (k % 3) * 656 + 40,
    16 + Math.floor(k / 3) * 416 + 200,
  ]);
  const colours = await samplePixels(page, points);
  test.info().annotations.push({
    type: "gallery",
    description: `modes ${modes.join(",")}; page colours ${colours.map((c) => c.join(",")).join(" | ")}`,
  });
  expect(modes).toEqual(Array(6).fill("webgpu"));
  // Six different rigs: no two pages lit alike (studio and overcast, the
  // closest pair, differ by about 11 in summed RGB).
  for (const [i, a] of colours.entries())
    for (const c of colours.slice(i + 1))
      expect(a.reduce((sum, v, k) => sum + Math.abs(v - (c[k] ?? 0)), 0)).toBeGreaterThan(6);
});
