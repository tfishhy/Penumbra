import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 16.1: by day, a lamp beside the sun reads as a local light. Its
// pool is brighter than the page away from it, and its warm colour stays in
// the pool rather than tinting the whole page.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

test("day: a lamp's pool is brighter than the page away from it", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  // Tutorial step 5 (a warm lamp over the card grid) with the default sun kept.
  await waitForScene(page, "/tutorial.html?step=5&sun=1");
  await page.waitForTimeout(800);
  const g = await page.evaluate(() => {
    const b = document.querySelector(".grid")?.getBoundingClientRect();
    return { x: b?.x ?? 0, y: b?.y ?? 0, w: b?.width ?? 0, h: b?.height ?? 0 };
  });
  const cx = g.x + g.w / 2;
  // The bare page in the pool: the gutter between the columns, and below
  // the grid's middle. Far: the page outside the lamp's 600 px radius.
  const near: [number, number][] = [
    [cx, g.y + g.h / 2 + 10],
    [cx, g.y + g.h + 12],
    [cx, g.y + g.h + 40],
  ];
  const far: [number, number][] = [
    [80, 600],
    [120, 700],
    [40, 730],
  ];
  const px = await samplePixels(page, [...near, ...far]);
  const pool = px.slice(0, near.length);
  const rest = px.slice(near.length);
  test.info().annotations.push({
    type: "day lamp",
    description: `pool ${pool.map((c) => c.join(",")).join(" ")}; far ${rest.map((c) => c.join(",")).join(" ")}`,
  });
  // Brighter under the lamp than away from it (before 16.1 the pool was
  // darker: the sun's shadows of the cards, nothing of the lamp's light).
  expect(mean(pool.map(luma))).toBeGreaterThan(mean(rest.map(luma)) + 3);
  // The page far away keeps its colour: no warm cast (red − blue ≤ 2).
  for (const [r, , b] of rest) expect(r - b).toBeLessThanOrEqual(2);
});
