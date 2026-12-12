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
  "stained-glass",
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

// Roadmap 25.5: stained glass under a warm lamp. The red panel's shadow is
// red light on both renderers (24.1 brought it to the fallback).
for (const renderer of ["webgpu", "css"] as const) {
  test(`the stained-glass recipe's red panel casts red light (${renderer})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(`/recipes.html?r=stained-glass&renderer=${renderer}`);
    await page.waitForSelector('#status[data-state="ready"]', { timeout: 30_000 });
    await page.waitForTimeout(1200);
    expect(await page.locator("#status").textContent()).toBe(renderer);
    const red = await page.locator(".card").first().boundingBox();
    if (!red) throw new Error("no card");
    // Left of it (it stands 28 px up), where the lamp above the middle card
    // throws its shadow. The page is beige (r − b ≈ 20 already): the shadow
    // must be clearly redder than it (≈ 39–42 measured on both).
    const points: [number, number][] = [
      [red.x - 5, red.y + red.height - 30],
      [red.x - 20, red.y + red.height - 60],
      [red.x - 5, red.y + red.height],
    ];
    const px = await samplePixels(page, points);
    const rb = px.reduce((sum, [r, , b]) => sum + r - b, 0) / px.length;
    const [page0] = await samplePixels(page, [[red.x - 40, red.y - 40]]);
    const pageRb = page0 ? page0[0] - page0[2] : 0;
    test.info().annotations.push({
      type: "red shadow r-b",
      description: `${renderer}: ${rb.toFixed(1)} (page ${pageRb})`,
    });
    console.log(test.info().annotations.at(-1)?.description);
    expect(rb - pageRb).toBeGreaterThan(15);
  });
}
