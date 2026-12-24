import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 112.4 to 112.8: light through things, the same with WebGPU and without.
const PAGE = `<style>body { margin: 0; background: #f2efe9 }
    div { position: absolute; box-sizing: border-box; border-radius: 12px; background: #fff }</style>
  <div data-depth="14" style="left:120px;top:160px;width:300px;height:220px"></div>`;

async function open(page: Page, css: boolean, lights: object[], body = PAGE, night = 0) {
  await waitForScene(
    page,
    `/lab.html?light=lamp&theme=light&haze=0&night=${night}${css ? "&renderer=css" : ""}`,
  );
  await page.evaluate(
    ([body, lights]) => {
      document.documentElement.style.cssText = "";
      document.body.innerHTML = body;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    },
    [body, lights] as const,
  );
  if (css) await page.waitForTimeout(1200);
  else await quiet(page);
}
const grey = ([r = 0, g = 0, b = 0]: readonly number[] = []) => (r + g + b) / 3;
const sun = (pattern: object) => ({
  ...{ type: "directional", angle: 180, elevation: 45, softness: 0.01 },
  ...{ intensity: 0.9, strength: 0.5, pattern },
});

for (const css of [false, true]) {
  const by = css ? " without WebGPU" : "";
  test(`light shines through holes of an outline${by}`, async ({ page }) => {
    // Squares 40 px wide, 80 px apart. The sheet hangs 80 px up: 80 px further down the page.
    const pattern = { outline: "M0 0H10V10H0Z", open: 0.5, size: 80, distance: 80 };
    await open(page, css, [sun(pattern)]);
    const [hole, between, below, card, shut, shadow] = (
      await samplePixels(page, [
        [600, 520], // the middle of a cell
        [640, 520], // between two
        [600, 480],
        [280, 266], // the card is 14 px up: there it lies 14 px higher
        [320, 266],
        [320, 386], // under the card's edge, between two holes
      ])
    ).map(grey);
    test.info().annotations.push({
      type: "hole, between, below; on the card: hole, between; its shadow",
      description: [hole, between, below, card, shut, shadow].join(" | "),
    });
    expect(hole).toBeGreaterThan(225);
    expect(between).toBeLessThan(150);
    expect(below).toBeLessThan(150);
    expect(card).toBeGreaterThan(240);
    expect(shut).toBeLessThan(160);
    // (Without WebGPU it was dark there twice, 64: the light is missing once.)
    expect(Math.abs((shadow ?? 0) - (between ?? 0))).toBeLessThan(12);
  });
}

test("leaves are in the same places with WebGPU and without", async ({ page }) => {
  const lights = [sun({ shape: "leaves", size: 90, distance: 60 })];
  const points: [number, number][] = Array.from({ length: 60 }, (_, i) => [
    470 + (i % 10) * 40,
    60 + Math.floor(i / 10) * 90,
  ]);
  await open(page, false, lights);
  const gpu = (await samplePixels(page, points)).map(grey);
  await open(page, true, lights);
  const css = (await samplePixels(page, points)).map(grey);
  const off = gpu.map((v, i) => Math.abs(v - (css[i] ?? 0)));
  const mean = off.reduce((a, b) => a + b, 0) / off.length;
  test.info().annotations.push({ type: "levels off on average", description: mean.toFixed(1) });
  expect(Math.max(...gpu) - Math.min(...gpu)).toBeGreaterThan(80);
  // (Each had leaves of its own: 40 and more.)
  expect(mean).toBeLessThan(9);
});

test("a patterned spotlight has no pale ring along its cone, without WebGPU", async ({ page }) => {
  // Along the middle of a slat, 336 px wide: in the cone, at its edge and beside it the page
  // misses the same light.
  const pattern = { shape: "blinds", size: 600, distance: 100 };
  const spot = { type: "spot", x: 640, y: 600, height: 300, target: { x: 640, y: 600 }, cone: 40 };
  await open(page, true, [
    { ...spot, feather: 0.5, size: 2, radius: 0, strength: 0.6, intensity: 1.4, pattern },
  ]);
  const row = Array.from({ length: 24 }, (_, i): [number, number] => [640 + i * 16, 600]);
  const all = (await samplePixels(page, row)).map(grey);
  test.info().annotations.push({ type: "from its middle out", description: all.join(" ") });
  // (At its edge it was 27 brighter than in its middle; 5 now, as each layer is drawn in steps.)
  expect(Math.max(...all) - (all[0] ?? 0)).toBeLessThan(10);
});

test("a backlight in a list isn't on the row before it, without WebGPU", async ({ page }) => {
  const row = (y: number, more = "") =>
    `<div data-depth="8" ${more} style="left:480px;top:${y}px;width:300px;height:80px"></div>`;
  const body = `${PAGE}${row(200)}${row(294, `data-backlight="#ff2f90"`)}${row(388)}`;
  await open(page, true, [{ type: "directional", angle: 180, elevation: 60 }], body);
  const [before, after, beside] = await samplePixels(page, [
    [630, 270],
    [630, 398],
    [468, 334],
  ]);
  test.info().annotations.push({
    type: "the row before, after, the page beside",
    description: [before, after, beside].join(" | "),
  });
  const pink = ([r = 0, g = 0]: readonly number[] = []) => r - g;
  expect(pink(before)).toBeLessThan(6); // (It was 60.)
  expect(pink(after)).toBeLessThan(6);
  expect(pink(beside)).toBeGreaterThan(20);
});
