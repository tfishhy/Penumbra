import { expect, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 12.3: a heading with data-depth-shape="text" casts the shadow of
// its letters, not its box (letters.html: "Lumen" at 120 px, 16 px up, a
// low sun from the upper left). Along a row just under the letters'
// baseline, the shadow follows each glyph, so the row alternates between
// shadow (under a letter) and light (the gaps); a box shadow would be even.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function row(page: import("@playwright/test").Page) {
  const b = await box(page, "#title");
  // 12 px under the letters' baseline ("Lumen" has no descenders): inside
  // their shadows, which fall about 20 px down and right.
  const baseline = await page.evaluate(() => {
    const title = document.querySelector("#title");
    const range = document.createRange();
    range.selectNodeContents(title as Node);
    const r = range.getBoundingClientRect();
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx || !title) return r.bottom;
    ctx.font = getComputedStyle(title).font;
    return r.bottom - ctx.measureText("Lumen").fontBoundingBoxDescent;
  });
  const y = baseline + 12;
  const xs = Array.from({ length: 60 }, (_, i) => b.x + 10 + (i * (b.width - 40)) / 60);
  const px = await samplePixels(
    page,
    xs.map((x) => [x, y] as [number, number]),
  );
  return px.map(luma);
}

test("a heading with data-depth-shape=text casts the shadow of its letters", async ({ page }) => {
  test.setTimeout(60_000);
  await waitForScene(page, "/letters.html");
  await page.waitForTimeout(1500); // the letters rasterise, then upload
  const text = await row(page);
  await waitForScene(page, "/letters.html?shape=box");
  await page.waitForTimeout(800);
  const plain = await row(page);
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  test.info().annotations.push({
    type: "letters",
    description: `spread along the row: text ${spread(text).toFixed(1)}, box ${spread(plain).toFixed(1)}; min text ${Math.min(...text).toFixed(1)}`,
  });
  expect(spread(text)).toBeGreaterThan(40); // letters and gaps
  expect(spread(plain)).toBeLessThan(15); // an even box
});
