import { expect, test } from "@playwright/test";
import { CUTS, cutCode } from "../../../packages/core/src/design-cuts.ts";
import { box, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 86: the cut-outs in docs/cut-outs.md, as they are, on one page.
test.use({ viewport: { width: 1000, height: 800 } });
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("a receipt's shadow has its teeth", async ({ page }) => {
  await waitForScene(page, "/cut-outs.html?cut=receipt&theme=light");
  await page.locator(".receipt").scrollIntoViewIfNeeded();
  await quiet(page);
  const r = await box(page, ".receipt");
  // Between two teeth the page is in the receipt's shade; far off it isn't.
  const [gap = 0, open = 0] = (
    await samplePixels(page, [
      [r.cx + 8, r.bottom - 2],
      [r.right + 60, r.bottom - 2],
    ])
  ).map(lum);
  expect(gap).toBeLessThan(open - 25);
});

test("a shape of paper glows at its edge and not all over", async ({ page }) => {
  await waitForScene(page, "/cut-outs.html?cut=stamp&theme=light");
  await page.locator(".stamp").scrollIntoViewIfNeeded();
  await quiet(page);
  const s = await box(page, ".stamp");
  const [ink = []] = await samplePixels(page, [[s.cx + 20, s.y + 60]]);
  // Its blue is rgb(36, 85, 122). It was (117, 148, 170).
  expect(ink[0]).toBeLessThan(55);
});

test("each one's button copies what the command prints, and the page fits a phone", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 390, height: 800 });
  await waitForScene(page, "/cut-outs.html?theme=dark");
  const buttons = page.getByRole("button", { name: /^Copy the code of/ });
  expect(await buttons.count()).toBe(CUTS.length);
  for (const [i, c] of CUTS.entries()) {
    await buttons.nth(i).click();
    await expect(buttons.nth(i)).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(cutCode(c.id));
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
