import { expect, type Page, test } from "@playwright/test";
import { box, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 88: paper whose corners lift off the page (data-curl).
test.use({ viewport: { width: 900, height: 800 } });
const light = (rgb: number[]) => rgb.reduce((a, b) => a + b, 0) / 3;
const at = async (page: Page, points: [number, number][]) =>
  (await samplePixels(page, points)).map(light) as [number, number, number, number];

for (const query of ["", "?renderer=css"])
  test(`the shadow opens under the corners that are up, and stays close elsewhere${query}`, async ({
    page,
  }) => {
    await waitForScene(page, `/pinboard.html${query}`);
    if (query) await expect(page.locator("[data-penumbra-cutout]")).toHaveCount(3);
    else await quiet(page);
    const list = await box(page, "#list"); // "16 bottom", not turned
    const [middle, corner, top, far] = await at(page, [
      [list.cx, list.bottom + 9],
      [list.right - 6, list.bottom + 9],
      [list.right + 9, list.y + 30],
      [list.right + 9, list.bottom - 8],
    ]);
    expect(corner).toBeLessThan(middle - 40);
    expect(far).toBeLessThan(top - 40);
  });

test("a raised corner is lit by the way it faces", async ({ page }) => {
  await waitForScene(page, "/pinboard.html");
  await quiet(page);
  // White card, light from the upper left: the corner there turns away from
  // it. (Inside of the frame, which is turned by 2.5 degrees.)
  const photo = await box(page, "#photo");
  const [up, middle] = await at(page, [
    [photo.x + 18, photo.y + 10],
    [photo.cx, photo.y + 14],
  ]);
  expect(up).toBeLessThan(middle - 15);
});

test("a corner comes up under the pointer and lies down again", async ({ page }) => {
  await waitForScene(page, "/pinboard.html");
  await quiet(page);
  // Turned by 2 degrees: just below its lower right corner.
  const flat = await box(page, "#flat");
  const under: [number, number][] = [[flat.right - 14, flat.bottom + 6]];
  const [open] = await at(page, under);
  await page.mouse.move(flat.cx, flat.cy);
  await expect
    .poll(async () => (await at(page, under))[0], { timeout: 20_000 })
    .toBeLessThan(open - 40);
  await page.mouse.move(5, 5);
  await expect
    .poll(async () => (await at(page, under))[0], { timeout: 20_000 })
    .toBeGreaterThan(open - 5);
});
