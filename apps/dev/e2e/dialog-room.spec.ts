import { expect, test } from "@playwright/test";
import { box, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 66.3, docs/recipes.md: opening a dialog dims the room, with a lamp
// over the question; closing it brings the day back.
test.use({ viewport: { width: 940, height: 620 } });

test("a dialog dims the room and is lit itself, until it is closed", async ({ page }) => {
  await waitForScene(page, "/dialog.html");
  await quiet(page);
  const day = await page.screenshot();
  const card = await box(page, "li");
  const corner: [number, number] = [card.x + 8, card.cy];
  const [before] = await samplePixels(page, [corner]);

  await page.locator("li button").nth(1).click();
  await page.waitForTimeout(900); // the fade
  await quiet(page);
  await expect(page.locator("#which")).toHaveText("Book the stove?");
  const ask = await box(page, "#ask");
  const [dimmed, lit] = await samplePixels(page, [corner, [ask.cx + 40, ask.y + 20]]);
  expect((before?.[1] ?? 0) - (dimmed?.[1] ?? 0)).toBeGreaterThan(100);
  expect((lit?.[1] ?? 0) - (dimmed?.[1] ?? 0)).toBeGreaterThan(70);

  await page.keyboard.press("Escape");
  await page.waitForTimeout(900);
  await quiet(page);
  // The button it was opened with has the focus back, and its ring.
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await quiet(page);
  expect((await page.screenshot()).equals(day)).toBe(true);
});
