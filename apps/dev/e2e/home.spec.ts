import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// The product page (owner request, 2026-12-13): Penumbra's landing page,
// lit by Penumbra, with a bar to compare WebGPU, the CSS fallback and no
// lighting, and three moods. Each choice changes what the page shows, and
// the page raises no errors.
test("the product page switches renderer and mood", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await waitForScene(page, "/home.html?renderer=webgpu&mood=day");
  const status = page.locator("#status");
  await expect(status).toHaveText("Lit by WebGPU");
  // zIndex: the lighting sits under the page's nav and compare bar, which
  // are drawn over it and never lag behind a scroll.
  expect(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("canvas[data-penumbra-overlay]") as Element).zIndex,
    ),
  ).toBe("2000000000");
  // Just below the first feature card: its shadow, or the bare page.
  await page.locator("#difference").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const card = await page.locator(".card").first().boundingBox();
  if (!card) throw new Error("no card");
  const below: [number, number] = [card.x + card.width / 2, card.y + card.height + 6];
  const luma = async () => {
    const [[r = 0, g = 0, b = 0] = []] = await samplePixels(page, [below]);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const lit = await luma();

  await page.getByRole("button", { name: "Off", exact: true }).click();
  await expect(status).toHaveText("Unlit: the plain page");
  await page.waitForTimeout(500);
  const off = await luma();
  expect(await page.locator("canvas[data-penumbra-overlay]").count()).toBe(0);

  await page.getByRole("button", { name: "CSS", exact: true }).click();
  await expect(status).toHaveText("Lit by the CSS fallback");
  await page.waitForTimeout(800);
  const css = await luma();
  test
    .info()
    .annotations.push({ type: "luma", description: `webgpu ${lit} off ${off} css ${css}` });
  // Both renderers shadow the page below the card; off leaves it bare.
  expect(lit).toBeLessThan(off - 4);
  expect(css).toBeLessThan(off - 4);

  // Night darkens the room (eased over 0.6 s).
  await page.getByRole("button", { name: "Night", exact: true }).click();
  await page.waitForTimeout(1500);
  expect(await luma()).toBeLessThan(css - 20);
  expect(new URL(page.url()).searchParams.get("mood")).toBe("night");

  // The playground lights the page with its own light, and shows its code.
  await page.locator("#room").scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Candle", exact: true }).click();
  await expect(page.locator("#code")).toContainText("flicker: 0.6");
  expect(errors).toEqual([]);
});

// The hero's light (owner review, 2026-12-13: a handle, not a drawing):
// drag it and the card's shadow swings to the other side; at night the
// page itself turns dark.
test("the hero's light moves the shadows, and night darkens the page", async ({ page }) => {
  test.setTimeout(120_000);
  await waitForScene(page, "/home.html?renderer=webgpu&mood=night");
  expect(await page.evaluate(() => document.documentElement.classList.contains("night"))).toBe(
    true,
  );
  const card = await page.locator(".release").boundingBox();
  const orb = await page.locator("#orb").boundingBox();
  if (!card || !orb) throw new Error("no card or light");
  // Just outside the card's left and right edges, near its bottom.
  const y = card.y + card.height - 10;
  const sides: [number, number][] = [
    [card.x - 8, y],
    [card.x + card.width + 8, y],
  ];
  const luma = async () =>
    (await samplePixels(page, sides)).map(
      ([r = 0, g = 0, b = 0]) => 0.2126 * r + 0.7152 * g + 0.0722 * b,
    );
  const drag = async (x: number) => {
    await page.mouse.move(orb.x + orb.width / 2, orb.y + orb.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, card.y - 60, { steps: 8 });
    await page.mouse.up();
    orb.x = x - orb.width / 2;
    orb.y = card.y - 60 - orb.height / 2;
    await page.waitForTimeout(800);
  };
  await drag(card.x - 20); // up and to the left: the shadow falls right
  const [leftA = 0, rightA = 0] = await luma();
  await drag(card.x + card.width + 20); // up and to the right: it falls left
  const [leftB = 0, rightB = 0] = await luma();
  test.info().annotations.push({
    type: "luma",
    description: `light left: ${leftA}/${rightA}; light right: ${leftB}/${rightB}`,
  });
  expect(rightA).toBeLessThan(leftA - 4);
  expect(leftB).toBeLessThan(rightB - 4);
});
