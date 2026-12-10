import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// The CSS fallback (what browsers without WebGPU get), forced with
// ?renderer=css: one generated stylesheet of box-shadows, no canvas.

type Penumbra = {
  mode: string;
  setLight(l: { angle: number }): void;
  setBounce(b: false | object): void;
  destroy(): void;
};
const scene = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { penumbra: Penumbra }).penumbra);
const shadowOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).boxShadow);

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/?renderer=css&theme=light");
});

test("the fallback replaces the canvas with box-shadows", async ({ page }) => {
  expect(await (await scene(page)).evaluate((s) => s.mode)).toBe("css");
  await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(0);
  // Sun + sky: two shadows on a lit card; none on unlit elements.
  // In the light theme's shadow colour, a faint navy (theme.ts).
  expect(await shadowOf(page, ".card")).toMatch(/rgba\(10, 18, 38, [\d.]+\).*rgba\(10, 18, 38/);
  expect(await shadowOf(page, "header")).toBe("none");
  // The default sun casts toward the bottom-right: the page there is darker.
  const card = await box(page, ".card");
  const [shade, open] = await samplePixels(page, [
    [card.right + 4, card.cy],
    [card.x - 12, card.cy],
  ]);
  expect((shade?.[0] ?? 0) + 6).toBeLessThan(open?.[0] ?? 0);
});

test("the page's own box-shadow wins over the fallback", async ({ page }) => {
  await page
    .locator(".card")
    .first()
    .evaluate((el) => {
      (el as HTMLElement).style.boxShadow = "0 0 0 3px rgb(255, 0, 0)";
    });
  expect(await shadowOf(page, ".card")).toBe("rgb(255, 0, 0) 0px 0px 0px 3px");
});

test("lights and new elements update the stylesheet", async ({ page }) => {
  const before = await shadowOf(page, ".card");
  await (await scene(page)).evaluate((s) => s.setLight({ angle: 315 })); // toward the top-left
  const after = await shadowOf(page, ".card");
  expect(after).not.toBe(before);
  expect(after).toMatch(/-\d/); // negative offsets now

  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "added";
    el.dataset.depth = "13"; // a depth no other element has
    el.textContent = "added";
    document.querySelector("main")?.append(el);
  });
  await expect.poll(() => shadowOf(page, "#added")).not.toBe("none");
});

test("emissive elements glow in their colour; destroy removes everything", async ({ page }) => {
  await waitForScene(page, "/glow.html?renderer=css");
  // The button's background, #ff7a1a, in the glow shadow.
  expect(await shadowOf(page, "#glow")).toContain("rgb(255, 122, 26)");
  await (await scene(page)).evaluate((s) => s.setBounce(false));
  expect(await shadowOf(page, "#glow")).not.toContain("rgb(255, 122, 26)");

  await (await scene(page)).evaluate((s) => s.destroy());
  expect(await shadowOf(page, "#near")).toBe("none");
  await expect(page.locator("style[data-penumbra-fallback]")).toHaveCount(0);
});

test.describe("without WebGPU", () => {
  test.beforeEach(async ({ page }) => {
    // What a browser with no usable GPU reports: no adapter.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => null } });
    });
  });

  test("renderer auto falls back to CSS", async ({ page }) => {
    await waitForScene(page, "/?theme=light");
    expect(await (await scene(page)).evaluate((s) => s.mode)).toBe("css");
    expect(await shadowOf(page, ".card")).not.toBe("none");
  });

  test('renderer "webgpu" never falls back', async ({ page }) => {
    await waitForScene(page, "/?renderer=webgpu");
    expect(await (await scene(page)).evaluate((s) => s.mode)).toBe("none");
    expect(await shadowOf(page, ".card")).toBe("none");
    await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(0);
  });
});
