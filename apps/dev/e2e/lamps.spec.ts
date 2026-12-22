import { expect, test } from "@playwright/test";
import { LAMPS, lampCode } from "../../../packages/core/src/design-lamps.ts";
import { samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 36.2: the lamps in docs/lamps.md, as they are, on one page.
test("the lamps to copy shine, in a light and a dark theme", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 760 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const theme of ["light", "dark"]) {
    await waitForScene(page, `/lamps.html?theme=${theme}`);
    /** Redder on the left of the sign, bluer on its right, once it has struck. */
    const sides = async () => {
      const b = await page.evaluate(() => {
        const r = (document.querySelector(".sign") as HTMLElement).getBoundingClientRect();
        return { left: r.left, right: r.right, bottom: r.bottom };
      });
      const [l = [0, 0, 0], r = [0, 0, 0]] = await samplePixels(page, [
        [b.left + 14, b.bottom + 9],
        [b.right - 14, b.bottom + 9],
      ]);
      return l[0] - l[2] - (r[0] - r[2]);
    };
    await expect.poll(sides, { timeout: 45_000 }).toBeGreaterThan(20);
    // The picture light: warm under its bar, against the same card beside it.
    await page.locator("#picture-light").scrollIntoViewIfNeeded();
    const card = await page.evaluate(() => {
      const r = (document.querySelector(".picture") as HTMLElement).getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width };
    });
    const warm = async () => {
      const [under = [0, 0, 0], beside = [0, 0, 0]] = await samplePixels(page, [
        [card.left + card.width / 2, card.top + 60],
        [card.left + card.width - 26, card.top + 60],
      ]);
      return under[0] - under[2] - (beside[0] - beside[2]);
    };
    // It waits to be seen, then warms up.
    await expect.poll(warm, { timeout: 45_000 }).toBeGreaterThan(8);
  }
  expect(errors).toEqual([]);
});

test("each lamp's button copies what the command prints", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await waitForScene(page, "/lamps.html?theme=light");
  const buttons = page.getByRole("button", { name: /^Copy the code of/ });
  expect(await buttons.count()).toBe(LAMPS.length);
  for (const [i, lamp] of LAMPS.entries()) {
    await buttons.nth(i).click();
    await expect(buttons.nth(i)).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(lampCode(lamp.id));
  }
});

test("the page of lamps fits a phone, and its theme can be switched", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await waitForScene(page, "/lamps.html?theme=light");
  const wide = () =>
    page.evaluate(() => {
      const nav = document.querySelector(".nav") as HTMLElement;
      return [document.documentElement.scrollWidth, nav.scrollWidth, nav.clientWidth];
    });
  const [doc, nav, room] = await wide();
  expect(doc).toBe(390);
  expect(nav).toBeLessThanOrEqual(room ?? 0);
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe(
    "dark",
  );
  expect(page.url()).toContain("theme=dark");
});
