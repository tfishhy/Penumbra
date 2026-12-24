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
  // Down to the last, and round to the first.
  for (const name of [
    "Bookbinder's bench",
    "Instrument panel",
    "Northern lights",
    "Late-night blinds",
  ]) {
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio", { name })).toHaveAttribute("aria-checked", "true");
  }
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

// Roadmap 29.5: someone's own page in place of the example.
test("a pasted page is lit, and nothing in it runs", async ({ page }) => {
  const errors = errorsOf(page);
  await waitForScene(page, "/directions.html?d=raking-light&renderer=css");
  await page.getByText("Try it on your page").click();
  await page.locator("#html").fill(`<!doctype html><html><head>
    <style>body{margin:0;background:#dfe3e0} .card{margin:80px;padding:60px;background:#fff}</style>
    <script>parent.ran = "head"; document.title = "ran"</script></head>
    <body onload="parent.ran = 'onload'"><script>parent.ran = "body"</script>
    <div class="card"><h1>Mine</h1><img src="x" onerror="parent.ran = 'onerror'"></div></body></html>`);
  await page.getByRole("button", { name: "Light my page" }).click();
  await expect(page.locator("#status")).toHaveText("1 element raised.");
  const card = page.frameLocator("#own-page").locator(".card");
  await expect(card).toHaveAttribute("data-depth", "8");
  expect(await card.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  // A move reaches it, and the code is its scene.
  const before = await page.locator("#code").textContent();
  await page.getByRole("button", { name: "bolder" }).click();
  await expect(page.locator("#code")).not.toHaveText(before ?? "");
  expect(await page.evaluate(() => (window as unknown as { ran?: string }).ran)).toBeUndefined();
  await page.getByRole("button", { name: "Back to the example" }).click();
  await expect(page.locator("#hero")).toBeVisible();
  expect(errors).toEqual([]);
});

// Roadmap 30.2: a direction in a colour of one's own.
test("your own colour goes to the sign, and sunlight stays its own", async ({ page }) => {
  const errors = errorsOf(page);
  const colors = () =>
    page.evaluate(() =>
      (window as unknown as { penumbra: { lights: { color: string }[] } }).penumbra.lights.map(
        (l) => l.color,
      ),
    );
  await waitForScene(page, "/directions.html?d=wet-street&accent=1f3fff&renderer=css");
  const blue = (c = "") => Number.parseInt(c.slice(5), 16) - Number.parseInt(c.slice(1, 3), 16);
  expect(blue((await colors())[0])).toBeGreaterThan(60);
  // The button that glows with the sign takes it too.
  expect(blue((await page.locator("#cta").getAttribute("data-emission")) ?? "")).toBeGreaterThan(
    60,
  );
  // Switched off, the sign is orange again, and the link says so.
  await page.getByLabel("In your colour").uncheck();
  await expect.poll(async () => blue((await colors())[0])).toBeLessThan(-60);
  expect(page.url()).not.toContain("accent");
  // Choosing a colour switches it on. The sun through the leaves keeps its own.
  await page.getByRole("radio", { name: "Under the trees" }).click();
  const [sun, sky] = await colors();
  await page.getByLabel("Your colour", { exact: true }).fill("#1f3fff");
  await expect.poll(async () => (await colors())[1]).not.toBe(sky);
  expect((await colors())[0]).toBe(sun);
  expect(page.url()).toContain("accent=1f3fff");
  expect(errors).toEqual([]);
});
