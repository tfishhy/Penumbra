import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 17.2: the tutorial's step 5 keeps the default sun beside its lamp,
// as docs/tutorial.md now shows. So at default settings (no ?sun param) the
// first card casts the sun's shadow to the lower right (the lamp, over the
// grid's middle, throws that card's shadow up and left instead), and the
// lamp's pool still reads: the page under it is brighter than the far
// corner. Before 17.2 step 5 dropped the sun, so the point below the first
// card was as bright as with ?sun=0.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const POOL: [number, number] = [744, 140]; // the page just above the grid, under the lamp
const FAR: [number, number] = [100, 680]; // the page's bottom-left corner

async function sample(page: import("@playwright/test").Page, path: string) {
  await waitForScene(page, path);
  // The page's cursor light has to be off: it would dim the lamp's pool by
  // 6 levels. This test moves no pointer, but the browser remembers where an
  // earlier test left it, and tells a new page: so it is sent away.
  await expect
    .poll(
      async () => {
        await page.evaluate(() =>
          document.documentElement.dispatchEvent(
            new PointerEvent("pointerleave", { pointerType: "mouse" }),
          ),
        );
        const [pool, far] = await samplePixels(page, [POOL, FAR]);
        return luma(pool ?? [0, 0, 0]) - luma(far ?? [0, 0, 0]);
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThan(6);
  // Just below the first card's bottom edge, near its right end: under the
  // sun's shadow (it falls toward 135°, down and right), clear of the lamp's.
  const below = await page.evaluate(() => {
    const r = document.querySelector(".grid > *")?.getBoundingClientRect();
    return r ? ([Math.round(r.right - 12), Math.round(r.bottom + 5)] as [number, number]) : null;
  });
  expect(below).not.toBeNull();
  return (await samplePixels(page, [below as [number, number], POOL, FAR])) as [Rgb, Rgb, Rgb];
}

test("step 5 keeps the sun: its shadow shows, and the lamp's pool still reads", async ({
  page,
}) => {
  const [sunShadow, pool, far] = await sample(page, "/tutorial.html?step=5");
  const [noSun] = await sample(page, "/tutorial.html?step=5&sun=0");
  expect(luma(noSun) - luma(sunShadow)).toBeGreaterThan(8); // before 17.2: 0
  expect(luma(pool) - luma(far)).toBeGreaterThan(6);
});
