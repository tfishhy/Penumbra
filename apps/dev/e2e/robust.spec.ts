import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// Real-page robustness (roadmap 6.2): content clipped by overflow and
// scroll boxes, scroll boxes that scroll, fixed and sticky elements, and
// many elements. The default light sun casts shadows down and to the right.

test.use({ viewport: { width: 1280, height: 800 } });

const lum = ([r, g, b]: number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);

test("clipped content casts no shadow: card C's hidden half and card B below the scroll box's fold", async ({
  page,
}) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(600);
  const clip = await box(page, "#clipper");
  const scroller = await box(page, "#scroller");
  const c = await box(page, "#card-c");
  const b = await box(page, "#card-b");
  // Just right of each hidden part, where its shadow would fall, and the
  // open page further right for reference.
  const [underC = [0, 0, 0], underB = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(page, [
    [c.right + 8, clip.bottom + 64],
    [b.right + 8, b.y + 40],
    [clip.right + 120, clip.bottom + 64],
  ]);
  test.info().annotations.push({
    type: "clipped",
    description: `beside C's hidden half ${underC.join(",")}, beside B (below the fold, ${b.y - scroller.bottom} px under the box) ${underB.join(",")}, open page ${open.join(",")}`,
  });
  expect(Math.abs(lum(underC) - lum(open))).toBeLessThan(4);
  expect(Math.abs(lum(underB) - lum(open))).toBeLessThan(4);
});

test("a scroll box's content keeps its shadows when the box scrolls", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(600);
  const a = await box(page, "#card-a");
  const p: [number, number] = [a.right + 8, a.cy];
  const [before = [0, 0, 0]] = await samplePixels(page, [p]);
  // Scroll the box by 260 px: card A leaves, card B comes into view.
  await page.locator("#scroller").evaluate((el) => {
    el.scrollTop = 260;
  });
  await page.waitForTimeout(800);
  const b = await box(page, "#card-b");
  const [after = [0, 0, 0], besideB = [0, 0, 0]] = await samplePixels(page, [
    p,
    [b.right + 8, b.cy],
  ]);
  test.info().annotations.push({
    type: "inner scroll",
    description: `beside card A ${before.join(",")} → after scrolling ${after.join(",")}; beside card B now ${besideB.join(",")}`,
  });
  // Card A's shadow left with it, and card B (now in view) casts one.
  expect(lum(after) - lum(before)).toBeGreaterThan(20);
  expect(lum(after) - lum(besideB)).toBeGreaterThan(20);
});

test("fixed and sticky elements keep their shadows as the page scrolls", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(800);
  const header = await box(page, ".top");
  const sticky = await box(page, "#sticky");
  const [underHeader = [0, 0, 0], besideSticky = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(
    page,
    [
      [640, header.bottom + 4],
      [sticky.right + 6, sticky.cy],
      [sticky.right + 120, sticky.cy],
    ],
  );
  test.info().annotations.push({
    type: "fixed and sticky",
    description: `sticky at y ${Math.round(sticky.y)} after a 400 px scroll; under the header ${underHeader.join(",")}, beside the sticky note ${besideSticky.join(",")}, open ${open.join(",")}`,
  });
  expect(Math.round(sticky.y)).toBe(80);
  expect(lum(open) - lum(underHeader)).toBeGreaterThan(8);
  expect(lum(open) - lum(besideSticky)).toBeGreaterThan(20);
});

test("1200 lit elements: every one gets a slab and a shadow", async ({ page }) => {
  await waitForScene(page, "/robust.html?many=1200");
  await page.waitForTimeout(800);
  const stats = await page.evaluate(() =>
    (window as unknown as { penumbra: { stats(): { slabs: number } } }).penumbra.stats(),
  );
  const chip = await box(page, ".chip");
  const [beside = [0, 0, 0], top = [0, 0, 0]] = await samplePixels(page, [
    [chip.right + 3, chip.bottom + 2],
    [chip.cx, chip.cy],
  ]);
  test.info().annotations.push({
    type: "many",
    description: `slabs ${stats.slabs}; first chip ${top.join(",")}, its shadow corner ${beside.join(",")}`,
  });
  expect(stats.slabs).toBeGreaterThanOrEqual(1200);
  expect(lum(top) - lum(beside)).toBeGreaterThan(8);
});
