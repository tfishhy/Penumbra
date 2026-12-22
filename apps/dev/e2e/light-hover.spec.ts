import { expect, type Page, test } from "@playwright/test";
import { quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 33.3: an element that is a light only while someone is on it.
async function open(page: Page) {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = `<button id="card" data-depth="8" data-depth-press="1" data-light-hover="#ff7a1f" style="position:absolute;left:100px;top:160px;width:160px;height:100px;border:0;border-radius:12px;background:#24222b;outline:none"></button>`;
  });
  await quiet(page);
}
/** How orange the page is, 40 px beside the card. */
const orange = async (page: Page) => {
  const [c] = (await samplePixels(page, [[300, 210]])) as [Rgb];
  return c[0] - c[2];
};
const becomes = (page: Page, lit: boolean, off: number) =>
  expect
    .poll(async () => (await orange(page)) - off > 12, { timeout: 45_000, message: `lit: ${lit}` })
    .toBe(lit);

test("it lights the page beside it on hover and on focus, and stops after", async ({ page }) => {
  await open(page);
  const off = await orange(page);
  await page.mouse.move(180, 210);
  await becomes(page, true, off);
  await page.mouse.move(600, 500);
  await becomes(page, false, off);
  await page.keyboard.press("Tab");
  await becomes(page, true, off);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await becomes(page, false, off);
});

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });
  test("a tap doesn't leave it on", async ({ page }) => {
    await open(page);
    const off = await orange(page);
    await page.touchscreen.tap(180, 210);
    expect(await page.evaluate(() => document.querySelector("#card")?.matches(":hover"))).toBe(
      true,
    );
    await page.waitForTimeout(600);
    await quiet(page);
    await becomes(page, false, off);
    // Nor pressed down (data-depth-press): its shadow is the resting one.
    const under = async () => {
      const line = Array.from({ length: 12 }, (_, i): [number, number] => [264 + i, 266 + i]);
      return (await samplePixels(page, line)).flat();
    };
    const after = await under();
    await open(page);
    const rest = await under();
    expect(Math.max(...after.map((v, i) => Math.abs(v - (rest[i] ?? 0))))).toBeLessThan(3);
  });
});
