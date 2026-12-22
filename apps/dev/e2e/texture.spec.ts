import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 70: surfaces with a grain that the light shows (data-texture).
test.use({ viewport: { width: 900, height: 500 } });

const setLights = async (page: Page, angle: number, elevation: number) => {
  await page.evaluate(
    ({ angle, elevation }) =>
      (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights([
        { type: "directional", angle, elevation, strength: 0.4, softness: 0.2 },
      ]),
    { angle, elevation },
  );
  await page.waitForTimeout(200);
  await quiet(page);
};
const put = async (page: Page, textures: string[]) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate((textures) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = textures
      .map(
        (t, i) =>
          `<div data-depth="12" ${t && `data-texture="${t}"`} style="position:absolute;top:150px;left:${40 + i * 210}px;width:180px;height:180px;background:#808080"></div>`,
      )
      .join("");
  }, textures);
};
/** The levels along a row and a column inside card i. */
const levels = async (page: Page, i: number, down = false) => {
  const points = Array.from({ length: 120 }, (_, k): [number, number] =>
    down ? [130.5 + i * 210, 180.5 + k] : [70.5 + i * 210 + k, 240.5],
  );
  return (await samplePixels(page, points)).map(([r]) => r);
};
const spread = (v: number[]) => {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
};

test("a grain is seen by light from the side, and not from above", async ({ page }) => {
  await put(page, ["", "leather", "hammered", "coarse linen"]);
  await setLights(page, 90, 35);
  expect(spread(await levels(page, 0))).toBeLessThan(1);
  for (const i of [1, 2, 3]) expect(spread(await levels(page, i))).toBeGreaterThan(2.5);
  // On average the card is as bright as a smooth one.
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const smooth = mean(await levels(page, 0));
  expect(Math.abs(mean(await levels(page, 1)) - smooth)).toBeLessThan(6);
  await setLights(page, 90, 89);
  const above = await levels(page, 1);
  expect(spread(above)).toBeLessThan(3);
});

test("ribs show across the light and not along it, and turn with it", async ({ page }) => {
  await put(page, ["ribbed"]);
  await setLights(page, 90, 35); // from the left, across them
  const left = await levels(page, 0);
  expect(spread(left)).toBeGreaterThan(2.5);
  expect(spread(await levels(page, 0, true))).toBeLessThan(1);
  await setLights(page, 270, 35); // from the right: bright where it was dark
  const right = await levels(page, 0);
  const m = [left, right].map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  const together = left.reduce(
    (a, l, k) => a + (l - (m[0] ?? 0)) * ((right[k] ?? 0) - (m[1] ?? 0)),
    0,
  );
  expect(together).toBeLessThan(0);
  await setLights(page, 180, 35); // from above, along them
  expect(spread(await levels(page, 0))).toBeLessThan(1.5);
});
