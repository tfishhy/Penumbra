import { expect, test } from "@playwright/test";
import { samplePixels } from "./pixels.ts";

// Recipes (roadmap 14.5): each of the five moods in docs/recipes.md runs on
// WebGPU and visibly changes the page from its unlit state.

test.use({ viewport: { width: 1000, height: 720 } });

const RECIPES = [
  "desk-at-night",
  "screen-lit-room",
  "morning-blinds",
  "showroom",
  "neon-street",
  "desk-at-noon",
];
// Open page, the card faces and the space below the cards.
const POINTS: [number, number][] = [
  [170, 250],
  [420, 250],
  [670, 250],
  [420, 340],
  // Just below the cards (the header is ~40 px), where their shadows fall.
  [170, 372],
  [670, 372],
  [560, 376],
  [900, 600],
  [180, 560],
];

async function open(page: import("@playwright/test").Page, r: string) {
  await page.goto(`/recipes.html?r=${r}`);
  await page.waitForSelector('#status[data-state="ready"]', { timeout: 30_000 });
  await page.waitForTimeout(900);
  return (await page.locator("#status").textContent()) ?? "";
}

for (const r of RECIPES) {
  test(`recipe ${r} runs on WebGPU and lights the page`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, r);
    const mode = await page.locator("#status").textContent();
    expect(mode).toBe("webgpu");
    const lit = await samplePixels(page, POINTS);
    // The same page with the recipe's markup, unlit: theme only.
    await page.evaluate(() => {
      (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy();
    });
    await page.waitForTimeout(300);
    const unlit = await samplePixels(page, POINTS);
    const diff = lit.map((c, i) =>
      Math.max(...c.map((v, k) => Math.abs(v - (unlit[i]?.[k] ?? 0)))),
    );
    test.info().annotations.push({ type: r, description: diff.join(",") });
    expect(Math.max(...diff)).toBeGreaterThan(12);
    expect(errors).toEqual([]);
  });
}

// Roadmap 17.5: a desk at noon. Beside a high sun, the desk lamp's pool and
// the cursor's both read: the page just above the left card (under the
// lamp) is brighter than the far corner, and the page under the pointer
// brightens when the pointer arrives.
test("a desk at noon: the lamp's pool and the cursor's both read", async ({ page }) => {
  test.setTimeout(90_000);
  const luma = ([r, g, b]: number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  await open(page, "desk-at-noon");
  const POOL: [number, number] = [170, 175];
  const FAR: [number, number] = [960, 690];
  const UNDER: [number, number] = [820, 620];
  const [pool, far, before] = (await samplePixels(page, [POOL, FAR, UNDER])).map(luma);
  test.info().annotations.push({ type: "lamp", description: `${pool} vs far ${far}` });
  expect((pool ?? 0) - (far ?? 0)).toBeGreaterThan(8);
  await page.mouse.move(820, 560);
  await expect(async () => {
    const [after] = (await samplePixels(page, [UNDER])).map(luma);
    expect((after ?? 0) - (before ?? 0)).toBeGreaterThan(4);
  }).toPass({ timeout: 10_000 });
});
