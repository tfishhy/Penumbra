import { expect, type Page, test } from "@playwright/test";
import {
  advance,
  framesDrawn,
  quiet,
  type Rgb,
  samplePixels,
  waitForScene,
  waitForStillScene,
} from "./pixels.ts";

// Roadmap 49.1: a light that runs round its element (data-light-chase).
test.use({ viewport: { width: 900, height: 600 } });

const PAGE = "/lab.html?light=sun&theme=dark&haze=0";
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Just outside the middle of each side of the card, clockwise from the top. */
const SIDES: [number, number][] = [
  [450, 194],
  [606, 300],
  [450, 406],
  [294, 300],
];
const put = (page: Page, more: string, top = 200) =>
  page.evaluate(
    ({ more, top }) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<div id="card" data-depth="8" data-light="#ffffff" data-glare="0.8" ${more} style="position:absolute;left:300px;top:${top}px;width:300px;height:200px;background:#1b1c24"></div><div style="height:3000px"></div>`;
    },
    { more, top },
  );

test("it goes round clockwise, once in the time given", async ({ page }) => {
  await waitForStillScene(page, PAGE);
  await put(page, 'data-light-chase="4"');
  // Its code and its shaders are fetched and compiled in real time.
  for (let i = 0; i < 4; i++) {
    await advance(page, 64);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
    );
    await page.evaluate(
      () => new Promise((r) => new IntersectionObserver(r).observe(document.body)),
    );
  }
  const brightest: number[] = [];
  for (let i = 0; i < 9; i++) {
    await advance(page, 500);
    const sides = (await samplePixels(page, SIDES)).map(luma);
    // (Where it starts depends on when the page did. At a corner two sides
    // share it, and the brighter is 38 to 55 over the darkest; else 80 up.)
    expect(Math.max(...sides)).toBeGreaterThan(Math.min(...sides) + 25);
    brightest.push(sides.indexOf(Math.max(...sides)));
  }
  // Each step is to the same side or the next one, and it comes round.
  for (const [i, side] of brightest.entries())
    if (i > 0) expect([0, 1]).toContain((side - (brightest[i - 1] ?? 0) + 4) % 4);
  expect(new Set(brightest).size).toBe(4);
  expect(brightest[8]).toBe(brightest[0]);
});

test("its face is even, and still", async ({ page }) => {
  await waitForScene(page, PAGE);
  await put(page, 'data-light-chase="1"');
  await page.waitForTimeout(1500);
  const face: [number, number][] = [
    [330, 230],
    [450, 230],
    [570, 300],
    [450, 370],
    [330, 370],
  ];
  const seen: number[] = [];
  for (let i = 0; i < 4; i++) {
    seen.push(...(await samplePixels(page, face)).map(luma));
    await page.waitForTimeout(170);
  }
  expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(6);
});

test("reduced motion: lit all round, and nothing is drawn", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForScene(page, PAGE);
  await put(page, 'data-light-chase="2"');
  // Its code comes with the first such light, sooner or later.
  const sides = async () => (await samplePixels(page, SIDES)).map(luma);
  await expect
    .poll(async () => Math.min(...(await sides())), { timeout: 30_000 })
    .toBeGreaterThan(60);
  await quiet(page);
  const lit = await sides();
  expect(Math.max(...lit) - Math.min(...lit)).toBeLessThan(25);
  expect(Math.min(...lit)).toBeGreaterThan(60);
});

test("off the screen it costs nothing", async ({ page }) => {
  await waitForScene(page, PAGE);
  await put(page, 'data-light-chase="2"');
  await page.waitForTimeout(500);
  const before = await framesDrawn(page);
  await page.waitForTimeout(1500);
  expect(await framesDrawn(page)).toBeGreaterThan(before);
  await page.evaluate(() => window.scrollTo(0, 2000));
  await page.waitForTimeout(500);
  await quiet(page);
  const frames = await framesDrawn(page);
  await page.waitForTimeout(1500);
  expect(await framesDrawn(page)).toBe(frames);
});

test("two coloured lights leave no dark seam where they meet on a dark page", async ({ page }) => {
  await waitForScene(page, PAGE);
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.innerHTML = "";
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    const lamp = (x: number, color: string) => ({
      type: "point",
      x,
      y: 300,
      height: 200,
      radius: 600,
      color,
    });
    penumbra.setLights([
      lamp(200, "#4f8bff"),
      lamp(700, "#ff8a3c"),
      { type: "ambient", strength: 0.2 },
    ]);
  });
  await page.waitForTimeout(300);
  await quiet(page);
  const along = (
    await samplePixels(
      page,
      Array.from({ length: 21 }, (_, i): [number, number] => [200 + 25 * i, 300]),
    )
  ).map((c) => Math.max(...c));
  const ends = Math.min(along[0] ?? 0, along[20] ?? 0);
  test.info().annotations.push({ type: "along", description: along.join(" ") });
  expect(Math.min(...along)).toBeGreaterThan(ends * 0.75);
  expect(Math.max(...along)).toBeLessThan(ends * 1.15); // and no bright patch
});
