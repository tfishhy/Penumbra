import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 16.1: by day, a warm lamp beside the sun tints its pool, not the
// whole page within its radius.
const warmth = ([r, , b]: Rgb) => r - b;

test("day: a warm lamp tints its pool, not the page around it", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  // Tutorial step 5 (a warm lamp 220 px over the card grid's middle, radius
  // 600) with the default sun kept.
  await waitForScene(page, "/tutorial.html?step=5&sun=1");
  await page.waitForTimeout(800);
  const g = await page.evaluate(() => {
    const b = document.querySelector(".grid")?.getBoundingClientRect();
    return { x: b?.x ?? 0, y: b?.y ?? 0, w: b?.width ?? 0, h: b?.height ?? 0 };
  });
  const cx = g.x + g.w / 2;
  const cy = g.y + g.h / 2;
  // White card tops under the lamp (60 px either side of the gutter), and
  // the bare page 1.5–2 lamp heights away, well inside its radius.
  const pool: [number, number][] = [
    [cx - 60, cy - 30],
    [cx + 60, cy + 40],
  ];
  const away: [number, number][] = [
    [cx - 280, g.y + g.h + 90],
    [cx + 100, g.y + g.h + 140],
    [g.x - 12, cy + 120],
  ];
  const px = await samplePixels(page, [...pool, ...away]);
  const inPool = px.slice(0, pool.length);
  const outside = px.slice(pool.length);
  test.info().annotations.push({
    type: "day lamp",
    description: `pool ${inPool.map((c) => c.join(",")).join(" ")}; away ${outside.map((c) => c.join(",")).join(" ")}`,
  });
  // Warm under the lamp…
  for (const c of inPool) expect(warmth(c)).toBeGreaterThanOrEqual(10);
  // …and the page two lamp heights away keeps its own cool grey (red − blue
  // is −6 there with no lamp; before 16.1 the lamp's veil warmed it).
  for (const c of outside) expect(warmth(c)).toBeLessThanOrEqual(-2);
});
