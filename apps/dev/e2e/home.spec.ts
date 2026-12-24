import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// The product page (owner request, 2026-12-13): Penumbra's landing page,
// lit by Penumbra, with a bar to compare WebGPU, the CSS fallback and no
// lighting, and three moods. Each choice changes what the page shows, and
// the page raises no errors.
test("the product page switches renderer and mood", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await waitForScene(page, "/?renderer=webgpu&mood=day");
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
  // Just below the playground's card: its shadow, or the bare page. The
  // playground has its own scene in a frame and follows the page's bar.
  const record = page.frameLocator("iframe.record");
  await page.locator("iframe.record").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const card = await record.locator("#subject").boundingBox();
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

  // The playground shows the code for its light.
  await record.getByRole("button", { name: "Candle", exact: true }).click();
  await expect(record.locator("#code")).toContainText("flicker: 0.6");
  expect(errors).toEqual([]);
});

// Owner request (2026-12-16): the playground's controls light the example,
// never the page around it.
test("the playground's controls leave the page's lighting alone", async ({ page }) => {
  await waitForScene(page, "/?renderer=css&mood=lamp");
  const pageLights = () =>
    page.evaluate(() =>
      JSON.stringify((window as unknown as { penumbra: { lights: unknown } }).penumbra.lights),
    );
  const before = await pageLights();
  const record = page.frameLocator("iframe.record");
  await page.locator("iframe.record").scrollIntoViewIfNeeded();
  await record.getByRole("button", { name: "neon", exact: true }).click();
  await record.locator("#k-shadows").fill("10");
  await page.waitForTimeout(400);
  await expect(record.locator("html")).not.toHaveClass(/night/);
  await expect(page.locator("html")).not.toHaveClass(/night/);
  expect(await pageLights()).toBe(before);
});

// The hero's light (owner review, 2026-12-13: a handle, not a drawing):
// drag it and the card's shadow swings to the other side; at night the
// page itself turns dark.
test("the hero's light moves the shadows, and night darkens the page", async ({ page }) => {
  // The hero alone: the page's framed demos each draw a scene of their own,
  // and one software GPU for all three takes minutes (their tests are above).
  await page.route(/play\.html|record\.html|moving-frame/, (route) => route.abort());
  await waitForScene(page, "/?renderer=webgpu&mood=night&quality=low");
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
    // Few steps: in software each one is a redraw of the whole page.
    await page.mouse.move(x, card.y - 60, { steps: 2 });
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

test("the CSS divider reveals the unlit layout and Off clears the comparison", async ({ page }) => {
  await page.goto("/?renderer=css");
  await page.locator("iframe.materials").scrollIntoViewIfNeeded();
  const frame = page.frameLocator("iframe.materials");
  const handle = frame.getByRole("slider", { name: /Compare without/ });
  await expect(frame.locator(".unlit")).toHaveCount(1);
  await expect(page.locator("iframe.materials")).toHaveCSS("opacity", "1");
  await handle.press("Home");
  const note = await frame.locator("#grid .pnote").boundingBox();
  if (!note) throw new Error("missing comparison note");
  const point: [number, number] = [note.x + note.width / 2, note.y + note.height + 6];
  const [lit] = await samplePixels(page, [point]);
  await handle.press("End");
  const [plain] = await samplePixels(page, [point]);
  expect(Math.abs(plain![1] - lit![1])).toBeGreaterThan(4);
  await page.locator('[data-renderer="off"]').click();
  await expect(handle).toBeHidden();
  await expect(frame.locator(".unlit")).toHaveCount(0);
});

// Owner review, 2026-12-24: the page opens on the day, and the evening is one:
// its paper and its light change, not only the shadows.
test("the page opens on the day, and evening changes its light", async ({ page }) => {
  await page.route(/play\.html|record\.html|moving-frame/, (route) => route.abort());
  await waitForScene(page, "/?renderer=webgpu&quality=low");
  const day = page.locator('.moods [data-mood="day"]');
  await expect(day).toHaveAttribute("aria-pressed", "true");
  const paper = async () => {
    const [rgb = [0, 0, 0]] = await samplePixels(page, [[24, 300]]);
    return rgb;
  };
  const before = await paper();
  await page.locator('.moods [data-mood="lamp"]').click();
  await expect(page.locator("html")).toHaveClass(/evening/);
  // Darker, and much warmer.
  await expect
    .poll(async () => (await paper())[2], { timeout: 30_000 })
    .toBeLessThan(before[2] - 40);
  const [r, , b] = await paper();
  expect(r - b).toBeGreaterThan(before[0] - before[2] + 25);
});
