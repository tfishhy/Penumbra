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

for (const query of ["", "&renderer=css"])
  test(`a ticket curls, and keeps the shade in its notch${query}`, async ({ page }) => {
    await waitForScene(page, `/cut-outs.html?cut=ticket&theme=light${query}`);
    await page.locator(".ticket").scrollIntoViewIfNeeded();
    const points = async (): Promise<number[]> => {
      const t = await box(page, ".ticket");
      return (
        await samplePixels(page, [
          [t.right - 109, t.bottom - 8], // in the lower notch, just under its arc
          [t.right - 5, t.bottom + 12], // under the corner that is up
          [t.x + 60, t.bottom + 12], // under the side that lies
          [t.x + 60, t.y - 40],
        ])
      ).map(lum);
    };
    await page.evaluate(() => {
      const t = document.querySelector<HTMLElement>(".ticket");
      if (!t) return;
      t.dataset.depth = "4";
      t.dataset.curl = "18 bottom right";
    });
    await expect(async () => {
      const [notch = 0, up = 0, lies = 0, open = 0] = await points();
      expect(notch).toBeLessThan(open - 15);
      expect(up).toBeLessThan(open - 40);
      expect(lies).toBeGreaterThan(open - 15);
    }).toPass({ timeout: 30_000 });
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
