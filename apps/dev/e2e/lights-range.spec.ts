import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap Phase 2: types of light, in the light lab (lab.html, 1280×800).
// The Tall card spans x 154..413, y 159..292 and stands 48 px up.

test.use({ viewport: { width: 1280, height: 800 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function sample(
  page: import("@playwright/test").Page,
  path: string,
  points: [number, number][],
) {
  await waitForScene(page, path);
  await page.waitForTimeout(800);
  return (await samplePixels(page, points)).map(luma);
}

test("overhead bar: shadows fall straight down, and the light fades down the page", async ({
  page,
}) => {
  const [above, below, belowLeft, belowRight, left, right] = await sample(
    page,
    "/lab.html?light=overhead&haze=0&theme=light",
    [
      [280, 145],
      [280, 310],
      [170, 310],
      [395, 310],
      [140, 225],
      [425, 225],
    ],
  );
  test.info().annotations.push({
    type: "overhead",
    description: `above ${above?.toFixed(0)} below ${below?.toFixed(0)} (left ${belowLeft?.toFixed(0)}, right ${belowRight?.toFixed(0)}), sides ${left?.toFixed(0)}/${right?.toFixed(0)}`,
  });
  // The shadow is under the card, not above or beside it...
  expect((above ?? 0) - (below ?? 0)).toBeGreaterThan(60);
  expect(Math.abs((left ?? 0) - (right ?? 0))).toBeLessThan(8);
  // ...and straight down: its left and right halves match (no sideways slide).
  expect(Math.abs((belowLeft ?? 0) - (belowRight ?? 0))).toBeLessThan(8);

  // In haze the bar's light is visible, brightest near the top of the page.
  const [top, bottom] = await sample(page, "/lab.html?light=overhead&haze=0.6&theme=dark", [
    [1200, 80],
    [1200, 690],
  ]);
  expect((top ?? 0) - (bottom ?? 0)).toBeGreaterThan(40);
});

test("edge (window) light: long grazing shadows away from its side, on either side", async ({
  page,
}) => {
  // Points level with the Tall card (y 225), 90 px beyond its left and
  // right edges. Light from the left throws the shadow right, and long; a
  // right-edge window (placed from the viewport's width) throws them left.
  const points: [number, number][] = [
    [64, 225],
    [503, 225],
  ];
  const [l0, r0] = await sample(page, "/lab.html?light=edge&side=left&haze=0&theme=light", points);
  // A right-edge window and the Clear card (x 947..1098, y 375..485), the
  // element nearest that edge: 40 px beyond each side.
  const [l1, r1] = await sample(page, "/lab.html?light=edge&side=right&haze=0&theme=light", [
    [907, 430],
    [1138, 430],
  ]);
  test.info().annotations.push({
    type: "edge",
    description: `left light: left ${l0?.toFixed(0)} right ${r0?.toFixed(0)}; right light: left ${l1?.toFixed(0)} right ${r1?.toFixed(0)}`,
  });
  expect((l0 ?? 0) - (r0 ?? 0)).toBeGreaterThan(40); // shadow 90 px out on the right
  expect((r1 ?? 0) - (l1 ?? 0)).toBeGreaterThan(20); // and on the left for a right window
});
