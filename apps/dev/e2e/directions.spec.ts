import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// The directions page: pick a source of light, push it with moves, copy it.
test.use({ viewport: { width: 1000, height: 640 } });
const luma = ([r = 0, g = 0, b = 0]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const errorsOf = (page: import("@playwright/test").Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

test("a direction lights its page and the panel stays unlit", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = errorsOf(page);
  await waitForScene(page, "/directions.html?d=blinds");
  // Down a strip of open page the slats alternate: light, dark, light.
  const column = Array.from({ length: 60 }, (_, i) => [312, 40 + i * 5] as [number, number]);
  await expect
    .poll(
      async () => {
        const l = (await samplePixels(page, column)).map(luma);
        return Math.max(...l) - Math.min(...l);
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(12);
  const [panel] = await samplePixels(page, [[285, 300]]);
  expect(panel).toEqual([255, 255, 255]);
  expect(errors).toEqual([]);
});

test("moves change the scene, show in the code and the link, and start over", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = errorsOf(page);
  await waitForScene(page, "/directions.html?d=raking-light&renderer=css");
  const strength = () =>
    page.evaluate(
      () =>
        (window as unknown as { penumbra: { lights: { strength: number }[] } }).penumbra.lights[0]
          ?.strength,
    );
  const before = (await strength()) ?? 0;
  await page.getByRole("button", { name: "bolder" }).click();
  await expect.poll(strength).toBeGreaterThan(before);
  await expect(page.locator("#trail")).toHaveText("Raking light, bolder");
  expect(page.url()).toContain("moves=bolder");
  expect(await page.locator("#code").textContent()).toMatch(/^createScene\(\{/);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect.poll(strength).toBeCloseTo(before);
  // One tab stop; the arrows choose.
  await page.getByRole("radio", { name: "Raking light" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Morning window" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  expect(errors).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("fits, and the panel stays above the lighting", async ({ page }) => {
    await waitForScene(page, "/directions.html?d=candle-table&renderer=css");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const [panel] = await samplePixels(page, [[380, 60]]);
    expect(panel).toEqual([255, 255, 255]);
    await expect(page.getByRole("radio", { name: "Candle on the table" })).toBeInViewport();
  });
});
