import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// M3 lights: point and cursor lights cast shadows *away from the light's
// position*, so moving the light to the other side flips the shadow.
// Measured on the tall card (depth 24), which has empty page on its right.

const BACKGROUND = 238; // green channel of the page background
const LIT_TOLERANCE = 4;
const SHADOW_MARGIN = 15;

type LightSpec = Record<string, unknown> & { type: string };

async function setLights(page: Page, lights: LightSpec[]) {
  await page.evaluate((lights) => {
    const w = window as unknown as { penumbra: { setLights(l: unknown[]): void } };
    w.penumbra.setLights(lights);
  }, lights);
}

/** Green channel just left and just right of the tall card, at mid-height. */
async function sides(page: Page) {
  const card = await box(page, ".card.tall");
  const [left, right] = await samplePixels(page, [
    [card.x - 6, card.cy],
    [card.right + 6, card.cy],
  ]);
  return { left: left?.[1] ?? Number.NaN, right: right?.[1] ?? Number.NaN };
}

async function expectShadowOn(page: Page, side: "left" | "right" | "none") {
  await expect(async () => {
    const s = await sides(page);
    for (const k of ["left", "right"] as const) {
      if (k === side) expect(s[k]).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
      else expect(s[k]).toBeGreaterThanOrEqual(BACKGROUND - LIT_TOLERANCE);
    }
    // A SwiftShader frame takes ~1 s alone and a screenshot under a loaded
    // run waits 8–20 s for the busy GPU (22.1): 5 s timed out (25.4).
  }).toPass({ timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await waitForScene(page);
});

test("a point light casts shadows away from itself", async ({ page }) => {
  const card = await box(page, ".card.tall");
  const lamp = { type: "point", height: 200, size: 20, strength: 0.6, y: card.cy };
  // In the gap left of the card: its shadow grows to the right.
  await setLights(page, [{ ...lamp, x: card.x - 16 }]);
  await expectShadowOn(page, "right");
  // Right of the card: the shadow flips to the left.
  await setLights(page, [{ ...lamp, x: card.right + 16 }]);
  await expectShadowOn(page, "left");
  await page.screenshot({
    path: test.info().outputPath("point-light.png"),
    clip: { x: card.x - 80, y: card.y - 20, width: card.width + 160, height: card.height + 40 },
  });
});

test("a cursor light follows the pointer, and is off until the pointer arrives", async ({
  page,
}) => {
  const card = await box(page, ".card.tall");
  await setLights(page, [{ type: "cursor", height: 200, size: 20, radius: 0, strength: 0.6 }]);
  await expectShadowOn(page, "none"); // no pointer position yet
  await page.mouse.move(card.x - 16, card.cy);
  await expectShadowOn(page, "right");
  await page.mouse.move(card.right + 16, card.cy);
  await expectShadowOn(page, "left");
});

test("a point light's shadows fade out beyond its radius", async ({ page }) => {
  const card = await box(page, ".card.tall");
  // 200 px left of the card: with radius 100, the light doesn't reach it.
  // Intensity 0: by day a lamp also dims the page outside its pool (16.1),
  // which would darken the lit side too; this test is about its shadow,
  // which depends on strength only.
  const lamp = {
    type: "point",
    height: 200,
    size: 20,
    strength: 0.6,
    intensity: 0,
    x: card.x - 200,
    y: card.cy,
  };
  await setLights(page, [{ ...lamp, radius: 100 }]);
  await expectShadowOn(page, "none");
  await setLights(page, [{ ...lamp, radius: 0 }]); // unlimited reach
  await expectShadowOn(page, "right");
});

test("several lights each cast their own shadow", async ({ page }) => {
  const sun = { type: "directional", elevation: 30, softness: 0.2, strength: 0.5 };
  await setLights(page, [
    { ...sun, angle: 90 }, // shadows toward the right
    { ...sun, angle: 270 }, // and toward the left
  ]);
  await expect(async () => {
    const s = await sides(page);
    expect(s.left).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
    expect(s.right).toBeLessThan(BACKGROUND - SHADOW_MARGIN);
    // A SwiftShader frame takes ~1 s alone and a screenshot under a loaded
    // run waits 8–20 s for the busy GPU (22.1): 5 s timed out (25.4).
  }).toPass({ timeout: 30_000 });
});
