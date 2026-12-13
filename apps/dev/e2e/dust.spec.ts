import { expect, type Page, test } from "@playwright/test";
import { advance, samplePixels, waitForScene, waitForStillScene } from "./pixels.ts";

// Dust in beams (roadmap 10.3): `dust` on a hazy light sets motes drifting
// through its beam, lit only where the beam reaches them; under reduced
// motion they stay put.

const W = 1280;
const H = 800;
test.use({ viewport: { width: W, height: H } });

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// Bare page in the follow-spot's pool (the pointer at AIM), 3 px apart.
const AIM: [number, number] = [640, 700];
const POOL = Array.from(
  { length: 120 * 50 },
  (_, i) => [460 + 3 * (i % 120), 640 + 3 * Math.floor(i / 120)] as [number, number],
);
// Dark page well outside the pool.
const DARK = Array.from(
  { length: 60 * 30 },
  (_, i) => [40 + 3 * (i % 60), 600 + 3 * Math.floor(i / 60)] as [number, number],
);

// Specks: points of a grid `cols` wide brighter than the mean of their four
// neighbours by more than 3 (a smooth gradient, like a pool's falloff,
// makes none).
const specks = (px: number[][], cols: number) => {
  const l = px.map(lum);
  let n = 0;
  for (let i = cols; i < l.length - cols; i++) {
    if (i % cols === 0 || i % cols === cols - 1) continue;
    const around =
      ((l[i - 1] ?? 0) + (l[i + 1] ?? 0) + (l[i - cols] ?? 0) + (l[i + cols] ?? 0)) / 4;
    if ((l[i] ?? 0) - around > 3) n++;
  }
  return n;
};
// How many points changed by more than 4 between two frames.
const changed = (a: number[][], b: number[][]) =>
  a.filter((p, i) => Math.abs(lum(p) - lum(b[i] ?? [])) > 4).length;

const open = async (page: Page, query: string) => {
  // Held still (roadmap 22.1): frames only when the test moves time on.
  await waitForStillScene(page, `/scenarios.html?s=stage${query}`);
  await page.mouse.move(...AIM);
  await advance(page, 100);
  // The pool has arrived once its centre is lit.
  await expect(async () => {
    const [c = []] = await samplePixels(page, [[AIM[0], AIM[1] + 40]]);
    expect(lum(c)).toBeGreaterThan(40);
  }).toPass({ timeout: 120_000 }); // the first screenshot can take 70 s in software
};

test("dust: motes in the beam that drift, and none outside it", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "&dust=0");
  const clean = await samplePixels(page, POOL);
  await open(page, "");
  const first = await samplePixels(page, POOL);
  const dark = await samplePixels(page, DARK);
  await advance(page, 1500);
  const later = await samplePixels(page, POOL);
  const [on, off, outside] = [specks(first, 120), specks(clean, 120), specks(dark, 60)];
  test.info().annotations.push({
    type: "dust",
    description: `specks: ${on} with dust, ${off} without, ${outside} outside the beam; ${changed(first, later)} of ${POOL.length} points moved in 1.5 s`,
  });
  expect(on).toBeGreaterThan(off + 10);
  expect(outside).toBeLessThan(5);
  expect(changed(first, later)).toBeGreaterThan(20);
});

test("dust holds still under reduced motion (but is still there)", async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Reduced motion also stills the follow-spot (it points straight down),
  // so use the lab's fixed spotlight, aimed down through the haze.
  const cols = 100;
  const patch = Array.from(
    { length: cols * 64 },
    (_, i) =>
      [Math.round(0.08 * W) + 3 * (i % cols), Math.round(0.42 * H) + 3 * Math.floor(i / cols)] as [
        number,
        number,
      ],
  );
  await waitForScene(page, "/lab.html?light=spot");
  await page.waitForTimeout(1500);
  const clean = await samplePixels(page, patch);
  await waitForScene(page, "/lab.html?light=spot&dust=0.7");
  await page.waitForTimeout(1500);
  const first = await samplePixels(page, patch);
  await page.waitForTimeout(1500);
  const later = await samplePixels(page, patch);
  const [on, off] = [specks(first, cols), specks(clean, cols)];
  test.info().annotations.push({
    type: "still",
    description: `specks: ${on} with dust, ${off} without; ${changed(first, later)} points changed`,
  });
  expect(on).toBeGreaterThan(off + 10);
  expect(changed(first, later)).toBe(0);
});
