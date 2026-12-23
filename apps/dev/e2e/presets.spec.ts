import { expect, test } from "@playwright/test";
import { advance, box, type Rgb, samplePixels, waitForScene, waitForStillScene } from "./pixels.ts";

// The preset showcase pages (roadmap 5.2): each preset lights a small
// product page, and the gallery shows all of them at once.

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

test("the preset gallery lights every preset, each in its own frame", async ({ page }) => {
  await page.setViewportSize({ width: 1968, height: 1264 });
  await page.goto("/presets.html?gallery=1&quality=medium");
  const frames = page.frameLocator("iframe");
  await expect(page.locator("iframe")).toHaveCount(7);
  const modes: string[] = [];
  for (let k = 0; k < 7; k++) {
    const status = frames.nth(k).locator("#status[data-state='ready']");
    await status.waitFor({ state: "attached", timeout: 120_000 });
    modes.push((await status.getAttribute("data-mode")) ?? "");
  }
  await page.waitForTimeout(2000);
  // The centre of each frame's page, left of the hero: the page colour as lit.
  const points: [number, number][] = [0, 1, 2, 3, 4, 5, 6].map((k) => [
    16 + (k % 3) * 656 + 40,
    16 + Math.floor(k / 3) * 416 + 200,
  ]);
  const colours = await samplePixels(page, points);
  test.info().annotations.push({
    type: "gallery",
    description: `modes ${modes.join(",")}; page colours ${colours.map((c) => c.join(",")).join(" | ")}`,
  });
  expect(modes).toEqual(Array(7).fill("webgpu"));
  // Different rigs: no two pages lit alike (studio and overcast, the
  // closest pair, differ by about 11 in summed RGB).
  for (const [i, a] of colours.entries())
    for (const c of colours.slice(i + 1))
      expect(a.reduce((sum, v, k) => sum + Math.abs(v - (c[k] ?? 0)), 0)).toBeGreaterThan(6);
});

// Roadmap 95.3: a live gradient behind a page.
for (const renderer of ["", "&renderer=css"])
  test(`aurora: four colours on one page, which move on${renderer && ", without WebGPU"}`, async ({
    page,
  }) => {
    // (Small: at full size software takes 10 s for a frame of this page.)
    await page.setViewportSize({ width: 640, height: 400 });
    await waitForStillScene(page, `/presets.html?preset=aurora${renderer}`);
    // (The code that moves them is fetched in real time.)
    for (let i = 0; i < 3; i++) {
      await advance(page, 100);
      await page.evaluate(() =>
        (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
      );
    }
    const corners: [number, number][] = [
      [10, 90],
      [630, 90],
      [10, 390],
      [630, 390],
    ];
    const far = (a: Rgb, b: Rgb) => Math.max(...a.map((v, k) => Math.abs(v - (b[k] ?? 0))));
    const first = await samplePixels(page, corners);
    // (Three moments of a round: at one alone a corner may be near its first colour again.)
    const later: Rgb[][] = [];
    for (let i = 0; i < 3; i++) {
      await advance(page, 8000);
      later.push(await samplePixels(page, corners));
    }
    test
      .info()
      .annotations.push({ type: "corners", description: `${first} / ${later.join(" / ")}` });
    for (const [i, a] of first.entries()) {
      for (const b of first.slice(i + 1)) expect(far(a, b)).toBeGreaterThan(6);
      expect(Math.max(...later.map((at) => far(a, at[i] as Rgb)))).toBeGreaterThan(6);
    }
  });
