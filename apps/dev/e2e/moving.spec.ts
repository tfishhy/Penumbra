import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 97.2: live colour, the aurora preset, blinds and nightfall on the
// home page, as four views of one frame.
const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("each view has a light, a stage and code of its own", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 620 });
  // (The page isn't an output's: it has no #status to wait for.)
  await page.goto("/moving.html?renderer=css");
  const seen = new Set<string>();
  for (const [name, text] of [
    ["Live colour", "data-light-colors"],
    ["Aurora", 'preset: "aurora"'],
    ["Blinds", 'shape: "blinds"'],
    ["Nightfall", "setNight(0,"],
  ] as const) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("#code")).toContainText(text);
    await expect(page.locator(".view:visible")).toHaveCount(1);
    await expect(page.locator(".view:visible")).toHaveAttribute("aria-label", name);
    seen.add((await page.locator("#code").textContent()) ?? "");
  }
  expect(seen.size).toBe(4);
});

test("night falls, and the lamps come on", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 620 });
  await page.emulateMedia({ reducedMotion: "reduce" }); // at once
  await page.goto("/moving.html?view=evening&quality=low&renderer=webgpu");
  const lit = () =>
    page.waitForFunction(() => document.documentElement.hasAttribute("data-penumbra-lit"));
  await lit();
  const card = await page.locator(".tables article").first().boundingBox();
  if (!card) throw new Error("no card");
  // On the wall beside the lamps, and far from them.
  const at: [number, number][] = [
    [card.x + card.width / 2 + 40, card.y - 30],
    [40, 560],
  ];
  const day = (await samplePixels(page, at)).map(luma);
  await page.getByRole("button", { name: "Let night fall" }).click();
  await expect
    .poll(async () => luma((await samplePixels(page, at))[1] ?? []))
    .toBeLessThan((day[1] ?? 0) / 4);
  await expect
    .poll(async () => {
      const [near = 0, far = 0] = (await samplePixels(page, at)).map(luma);
      return near - far;
    })
    .toBeGreaterThan(15);
  await expect(page.locator("#code")).toContainText('startUp: "bulb"');
});

test("the home page's frame fits it, and follows the renderer", async ({ page }) => {
  await waitForScene(page, "/?renderer=css");
  const frame = page.locator("iframe.moving-frame");
  await frame.scrollIntoViewIfNeeded();
  const inside = page.frameLocator("iframe.moving-frame");
  await expect(inside.locator("#stage")).toBeVisible();
  await expect
    .poll(async () => {
      const outer = (await frame.boundingBox())?.height ?? 0;
      const inner = (await inside.locator(".moving").boundingBox())?.height ?? 0;
      return Math.abs(outer - inner);
    })
    .toBeLessThan(2);
  const lights = () => inside.locator("style[data-penumbra-fallback]").count();
  await expect.poll(lights).toBeGreaterThan(0);
  await page.locator('[data-renderer="off"]').click();
  await expect.poll(lights).toBe(0);
});
