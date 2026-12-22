import { expect, type Page, test } from "@playwright/test";
import { type Rgb, samplePixels } from "./pixels.ts";

// Roadmap 44.1: on paper and in a system's own colours (Windows' high
// contrast) a page is shown without its lighting. Before, a night page
// without WebGPU printed blank, and high contrast was dimmed or washed out.
test.use({ viewport: { width: 900, height: 700 } });

const GRID = Array.from({ length: 30 * 23 }, (_, i): [number, number] => [
  15 + 30 * (i % 30),
  15 + 30 * Math.floor(i / 30),
]);
const most = (a: Rgb[], b: Rgb[]) =>
  Math.max(...a.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - (b[i]?.[c] ?? 0))))));

async function open(page: Page, renderer: string) {
  await page.goto(`/recipes.html?r=desk-at-night&renderer=${renderer}`);
  await page.waitForSelector('#status[data-state="ready"]', { timeout: 30_000 });
  await page.waitForTimeout(1200);
}

for (const renderer of ["webgpu", "css"])
  for (const [name, media] of [
    ["on paper", { media: "print" }],
    ["in the system's own colours", { forcedColors: "active" }],
  ] as const)
    test(`${name}, a night page is as it is without lighting (${renderer})`, async ({ page }) => {
      await open(page, renderer);
      const lit = await samplePixels(page, GRID);
      await page.emulateMedia(media);
      await page.waitForTimeout(300);
      const plain = await samplePixels(page, GRID);
      await page.evaluate(() =>
        (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
      );
      // Which places differ, if any do.
      const off = async () => {
        const bare = await samplePixels(page, GRID);
        return GRID.flatMap((at, i) => {
          const [a, b] = [plain[i] as Rgb, bare[i] as Rgb];
          return most([a], [b]) > 1 ? [`${at}: ${a} | ${b}`] : [];
        });
      };
      await expect.poll(off, { timeout: 5000 }).toEqual([]);
      expect(most(plain, lit)).toBeGreaterThan(20); // it was lit before
    });

test("after printing, the lighting is back as it was", async ({ page }) => {
  await open(page, "webgpu");
  const before = await samplePixels(page, GRID);
  await page.emulateMedia({ media: "print" });
  await page.waitForTimeout(300);
  await page.emulateMedia({ media: "screen" });
  await expect
    .poll(async () => most(before, await samplePixels(page, GRID)), { timeout: 20_000 })
    .toBeLessThanOrEqual(2);
});
