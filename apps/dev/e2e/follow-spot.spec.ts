import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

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
// its frames takes about a second, so one screenshot waits 8–15 s (measured,
// roadmap 22.1; a still page's takes 0.4 s). 60 s leaves room for 4+ tries.
const PASS = { timeout: 60_000 };

test("a follow-spot's pool follows the pointer", async ({ page }) => {
  test.setTimeout(180_000);
  await waitForScene(page, "/scenarios.html?s=stage");
  await page.mouse.move(...LEFT);
  let left: number[][] = [];
  await expect(async () => {
    left = await samplePixels(page, [LEFT, RIGHT]);
    expect(lum(left[0] ?? []) - lum(left[1] ?? [])).toBeGreaterThan(35);
  }).toPass(PASS);
  await page.mouse.move(...RIGHT, { steps: 5 });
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
  test.setTimeout(180_000);
  await waitForScene(page, "/scenarios.html?s=stage");
  await page.mouse.move(...RIGHT);
  await expect(async () => {
    const [l = [], r = []] = await samplePixels(page, [LEFT, RIGHT]);
    expect(lum(r) - lum(l)).toBeGreaterThan(35);
  }).toPass(PASS);
  await page.dispatchEvent("html", "pointerleave");
  await page.waitForTimeout(600);
  const [l = [], r = []] = await samplePixels(page, [LEFT, RIGHT]);
  expect(lum(r) - lum(l)).toBeGreaterThan(35);
});
