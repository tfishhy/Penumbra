import { expect, test } from "@playwright/test";
import { advance, samplePixels, waitForStillScene } from "./pixels.ts";

// Follow-spots (roadmap 10.2): a spotlight with target "cursor" turns to
// follow the pointer, cone and all, from where it stands.

const W = 1280;
const H = 800;
test.use({ viewport: { width: W, height: H } });

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// Two spots on the bare page below the cards, far apart.
const LEFT: [number, number] = [Math.round(0.12 * W), Math.round(0.92 * H)];
const RIGHT: [number, number] = [Math.round(0.88 * W), Math.round(0.92 * H)];

// The stage's dust redraws every frame, and in software (SwiftShader) one of
// its frames takes about a second, so one screenshot waits 8–20 s (measured,
// roadmap 22.1). The page's clock is held still (waitForStillScene) and moved
// on 100 ms after each pointer move (advance): frames drawn with the new aim.
// The first screenshot after the pointer moves can take 70 s in software
// (the compositor catching up after the load fade); then 0.25 s.
const PASS = { timeout: 120_000 };

test("a follow-spot's pool follows the pointer", async ({ page }) => {
  test.setTimeout(300_000);
  await waitForStillScene(page, "/scenarios.html?s=stage");
  await page.mouse.move(...LEFT);
  await advance(page, 100);
  let left: number[][] = [];
  await expect(async () => {
    left = await samplePixels(page, [LEFT, RIGHT]);
    expect(lum(left[0] ?? []) - lum(left[1] ?? [])).toBeGreaterThan(35);
  }).toPass(PASS);
  await page.mouse.move(...RIGHT, { steps: 5 });
  await advance(page, 100);
  let right: number[][] = [];
  await expect(async () => {
    right = await samplePixels(page, [LEFT, RIGHT]);
    expect(lum(right[1] ?? []) - lum(right[0] ?? [])).toBeGreaterThan(35);
  }).toPass(PASS);
  test.info().annotations.push({
    type: "follow",
    description: `pointer left: left ${lum(left[0] ?? []).toFixed(0)} right ${lum(left[1] ?? []).toFixed(0)}; pointer right: left ${lum(right[0] ?? []).toFixed(0)} right ${lum(right[1] ?? []).toFixed(0)}`,
  });
});

test("it keeps its aim when the pointer leaves the page", async ({ page }) => {
  test.setTimeout(300_000);
  await waitForStillScene(page, "/scenarios.html?s=stage");
  await page.mouse.move(...RIGHT);
  await advance(page, 100);
  await expect(async () => {
    const [l = [], r = []] = await samplePixels(page, [LEFT, RIGHT]);
    expect(lum(r) - lum(l)).toBeGreaterThan(35);
  }).toPass(PASS);
  await page.dispatchEvent("html", "pointerleave");
  await advance(page, 600);
  const [l = [], r = []] = await samplePixels(page, [LEFT, RIGHT]);
  expect(lum(r) - lum(l)).toBeGreaterThan(35);
});
