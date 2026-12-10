import { expect, type Page, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// The light lab (lab.html): haze (light shafts) and stained-glass shadows.
// Positions are for the default 1280×720 viewport and the lab's layout.

test.use({ viewport: { width: 1280, height: 800 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function sample(page: Page, path: string, points: [number, number][]) {
  await waitForScene(page, path);
  await page.waitForTimeout(800); // a few frames, and bounce light settling
  return samplePixels(page, points);
}

test("haze makes the lamp's light visible, with a shaft behind a tall card", async ({ page }) => {
  // The lamp sits at (0.36, 0.42) of the viewport: (460.8, 336). The tall
  // card is up-left of it; "behind" is past the card, away from the lamp.
  // "Open" is the same distance from the lamp, with nothing in between.
  const behind: [number, number] = [105, 150];
  const open: [number, number] = [275, 692];
  const [b0, o0] = await sample(page, "/lab.html?light=lamp&haze=0", [behind, open]);
  const [b1, o1] = await sample(page, "/lab.html?light=lamp&haze=1", [behind, open]);
  if (!b0 || !o0 || !b1 || !o1) throw new Error("no pixels");
  const gainOpen = luma(o1) - luma(o0);
  const gainBehind = luma(b1) - luma(b0);
  // Haze adds light in the open...
  expect(gainOpen).toBeGreaterThan(8);
  // ...and less of it inside the card's shadow volume: the shaft.
  expect(gainBehind).toBeLessThan(gainOpen * 0.75);
});

test("coloured glass casts coloured light; clear glass a neutral shadow", async ({ page }) => {
  // Under a sun from the top-left, each glass panel's shadow lies just past
  // its bottom-right corner.
  // On the light theme: on a near-black page coloured shadows deliberately
  // carry no colour (they'd add coloured light; see tinted() and 1.15).
  const [red, blue, clear] = await sample(page, "/lab.html?light=sun&haze=0&theme=light", [
    [600, 545],
    [830, 590],
    [1112, 540],
  ]);
  if (!red || !blue || !clear) throw new Error("no pixels");
  expect(red[0] - red[2]).toBeGreaterThan(15);
  expect(blue[2] - blue[0]).toBeGreaterThan(15);
  expect(Math.abs(clear[0] - clear[2])).toBeLessThan(8);
});

test("haze is marched at low resolution but stays smooth, and has its own GPU pass", async ({
  page,
}) => {
  // Haze is marched once per 4×4 CSS px cell (roadmap 1.18) and fetched
  // with a bilinear filter. Along a line through the lamp's glow (open page,
  // no slabs) neighbouring pixels must not step at the cell size.
  const line: [number, number][] = [];
  for (let x = 20; x < 420; x++) line.push([x, 340]);
  const off = await sample(page, "/lab.html?light=lamp&haze=0&theme=dark", line);
  const on = await sample(page, "/lab.html?light=lamp&haze=1&theme=dark", line);
  const gain = on.map((p, i) => luma(p) - luma(off[i] ?? p));
  let step = 0;
  for (let i = 1; i < gain.length; i++)
    step = Math.max(step, Math.abs((gain[i] ?? 0) - (gain[i - 1] ?? 0)));
  test.info().annotations.push({
    type: "haze",
    description: `gain ${Math.min(...gain).toFixed(1)}..${Math.max(...gain).toFixed(1)}, max step ${step.toFixed(1)}`,
  });
  expect(Math.max(...gain)).toBeGreaterThan(8); // the haze is there
  expect(step).toBeLessThanOrEqual(4); // and smooth: no 4 px blocks

  const haze = await page.evaluate(
    () =>
      (
        window as unknown as { penumbra: { stats(): { gpu: { hazeMs: number | null } | null } } }
      ).penumbra.stats().gpu?.hazeMs,
  );
  expect(haze).toBeGreaterThan(0);
});
