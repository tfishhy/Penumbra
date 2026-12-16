import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// M3.4: themes and the reader's preferences. Playwright's emulateMedia
// changes what the media queries report, live, as an OS setting would.

type Penumbra = {
  theme: string;
  setLights(l: unknown[]): void;
};

const theme = (page: Page) =>
  page.evaluate(() => (window as unknown as { penumbra: Penumbra }).penumbra.theme);

async function setLights(page: Page, lights: Record<string, unknown>[]) {
  await page.evaluate((lights) => {
    (window as unknown as { penumbra: Penumbra }).penumbra.setLights(lights);
  }, lights);
}

/** Green channel just right of the tall card (where a light from its left casts). */
async function rightOfCard(page: Page) {
  const card = await box(page, ".card.tall");
  const [px] = await samplePixels(page, [[card.right + 6, card.cy]]);
  return px?.[1] ?? Number.NaN;
}

test("theme auto follows the OS colour scheme, live", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await waitForScene(page, "/fixture.html?theme=auto");
  expect(await theme(page)).toBe("dark");
  await page.screenshot({ path: test.info().outputPath("dark.png") });
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(() => theme(page)).toBe("light");
  // A forced theme ignores the OS setting.
  await waitForScene(page, "/fixture.html?theme=dark");
  expect(await theme(page)).toBe("dark");
});

test("reduced motion: the cursor light stays off, and returns when allowed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForScene(page);
  const card = await box(page, ".card.tall");
  const background = async () =>
    (await samplePixels(page, [[card.right + 200, card.cy]]))[0]?.[1] ?? 0;
  await setLights(page, [{ type: "cursor", height: 200, size: 20, radius: 0, strength: 0.6 }]);
  await page.mouse.move(card.x - 16, card.cy);
  // Give it time to (wrongly) draw a shadow, then check none appeared.
  await page.waitForTimeout(500);
  const lit = await background();
  expect(Math.abs((await rightOfCard(page)) - lit)).toBeLessThanOrEqual(4);

  // The media-query change event arrives asynchronously; the pointer is
  // tracked from then on, so keep moving it until the light is back.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let x = card.x - 12;
  await expect(async () => {
    x = x === card.x - 12 ? card.x - 14 : card.x - 12;
    await page.mouse.move(x, card.cy);
    expect(await rightOfCard(page)).toBeLessThan(lit - 15);
  }).toPass();
});

test("more contrast tones shadows down to half", async ({ page }) => {
  const sun = { type: "directional", angle: 90, elevation: 30, softness: 0.2, strength: 0.6 };
  const depth = async () => {
    // Shadow depth: page background minus the shadowed pixel.
    const card = await box(page, ".card.tall");
    const [bg, shadow] = await samplePixels(page, [
      [card.right + 200, card.cy],
      [card.right + 6, card.cy],
    ]);
    return (bg?.[1] ?? 0) - (shadow?.[1] ?? 0);
  };
  await waitForScene(page);
  await setLights(page, [sun]);
  let full = 0;
  await expect(async () => {
    full = await depth();
    expect(full).toBeGreaterThan(30);
  }).toPass();
  await page.emulateMedia({ contrast: "more" });
  await expect(async () => {
    const reduced = await depth();
    expect(reduced / full).toBeGreaterThan(0.35);
    expect(reduced / full).toBeLessThan(0.65);
  }).toPass();
});
