import { expect, type Page, test } from "@playwright/test";
import { firstLight } from "penumbra-light/first";
import { type Rgb, samplePixels } from "./pixels.ts";

// Roadmap 98.4: WebGPU draws a moment after the page. firstLight() is CSS for
// the page's head that shows the sun's shadows until then, and leaves in the
// frame that has the real ones.
test.use({ viewport: { width: 1000, height: 640 } });

const GRID = Array.from({ length: 100 * 64 }, (_, i): [number, number] => [
  5 + 10 * (i % 100),
  5 + 10 * Math.floor(i / 100),
]);
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** How far two looks of the page are apart: on average, over the places where `a` and `bare` differ. */
const apart = (a: Rgb[], b: Rgb[], where: boolean[]) => {
  const d = a.flatMap((p, i) => (where[i] ? [Math.abs(luma(p) - luma(b[i] as Rgb))] : []));
  return d.reduce((sum, v) => sum + v, 0) / d.length;
};

/** The fixture page with `css` in its head, and a GPU that comes when told to. */
async function open(page: Page, css: string, query = "") {
  await page.addInitScript(() => {
    if (!navigator.gpu || "go" in window) return;
    const ask = navigator.gpu.requestAdapter.bind(navigator.gpu);
    const told = new Promise<void>((go) => Object.assign(window, { go }));
    navigator.gpu.requestAdapter = async (options) => {
      await told;
      return ask(options);
    };
  });
  await page.route("**/fixture.html*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      "</head>",
      // (The page's own panel of controls changes when its script runs.)
      `<style>.controls{display:none!important}${css}</style></head>`,
    );
    await route.fulfill({ response, body });
  });
  await page.goto(`/fixture.html?quality=medium${query}`);
  await page.waitForFunction(() => "penumbra" in window || document.readyState === "complete");
}
const lit = (page: Page) =>
  page.waitForFunction(() => document.documentElement.hasAttribute("data-penumbra-lit"));
const go = (page: Page) => page.evaluate(() => (window as unknown as { go(): void }).go());

for (const theme of ["light", "dark"] as const)
  test(`shadows with the first paint, and the same ones after it (${theme})`, async ({ page }) => {
    await open(page, "", `&theme=${theme}`);
    const bare = await samplePixels(page, GRID);
    await page.unrouteAll();
    await open(page, firstLight({ theme }), `&theme=${theme}`);
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/${theme}-first.png` });
    const first = await samplePixels(page, GRID);
    await go(page);
    await lit(page);
    await page.waitForTimeout(500);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${theme}-lit.png` });
    const after = await samplePixels(page, GRID);
    // Below the text at the top, which changes when the page is ready.
    const top = (await page.locator("main").boundingBox())?.y ?? 0;
    const shaded = bare.map(
      (p, i) => (GRID[i]?.[1] ?? 0) > top && Math.abs(luma(p) - luma(after[i] as Rgb)) > 4,
    );
    const without = apart(bare, after, shaded);
    const withFirst = apart(first, after, shaded);
    test.info().annotations.push({
      type: "change",
      description: `${shaded.filter(Boolean).length} places: ${without.toFixed(1)} → ${withFirst.toFixed(1)}`,
    });
    if (process.env.SHOTS) console.log(test.info().annotations.at(-1)?.description);
    expect(withFirst).toBeLessThan(without / 5);
    // And they are gone from the page's CSS, not under the lighting.
    const css = await page
      .locator(".card")
      .first()
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(css).toBe("none");
  });

test("without WebGPU they give way to the fallback's", async ({ page }) => {
  await open(page, "", "&theme=light&renderer=css");
  await page.waitForTimeout(500);
  const plain = await samplePixels(page, GRID);
  await page.unrouteAll();
  await open(page, firstLight(), "&theme=light&renderer=css");
  await lit(page);
  await page.waitForTimeout(500);
  const after = await samplePixels(page, GRID);
  expect(after).toEqual(plain);
});

test("heights in the stylesheet, before any script", async ({ page }) => {
  await page.setContent(`<!doctype html><style>
    .card { width: 200px; height: 100px; --lit-depth: 12 }
    .field { height: 20px; --lit-depth: -4 }
    ${firstLight({ elements: ".card, .field" })}</style>
    <div class="card" id="css"><p>text</p><div class="field"></div></div>
    <div class="card" id="attribute" data-depth="20"></div>
    <div class="card" id="own" style="box-shadow: none"></div>`);
  const shadow = (selector: string) =>
    page.locator(selector).evaluate((el) => getComputedStyle(el).boxShadow);
  expect(await shadow("#css")).toMatch(/ 10\.\d+px 10\.\d+px 14\.4px/);
  expect(await shadow("#css p")).toBe("none");
  expect(await shadow("#css .field")).toMatch(/ 0px 0px 0px/);
  expect(await shadow("#attribute")).toMatch(/ 16\.8px 16\.8px 24px/);
  expect(await shadow("#own")).toBe("none");
});

// The page beside a card that is a light, from 2 to 100 px off its edge.
for (const [name, from] of [
  ["a light", 3],
  ["a light with a glare", 4],
  ["a backlight", 6],
] as const)
  for (const theme of ["light", "dark"] as const)
    test(`the glow of ${name} with the first paint (${theme})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const beside = async (renderer: string, css = "") => {
        await page.route("**/standing.html*", async (route) => {
          const response = await route.fetch();
          const style = `<style>body{padding:120px!important}${css}</style></head>`;
          const body = (await response.text()).replace("</head>", style);
          await route.fulfill({ response, body });
        });
        const query = `theme=${theme}&renderer=${renderer}&from=${from}&count=1&quality=medium`;
        await page.goto(`/standing.html?${query}`);
        await page.locator("#status[data-state='ready']").waitFor();
        if (renderer === "webgpu") {
          await lit(page);
          await page.waitForTimeout(500);
        }
        const card = await page.locator(".c").boundingBox();
        if (!card) throw new Error("no card");
        const y = card.y + card.height / 2;
        const off = [2, 6, 12, 20, 30, 45, 60, 80, 100];
        const seen = await samplePixels(
          page,
          off.map((d) => [card.x - d, y]),
        );
        await page.unrouteAll();
        return seen;
      };
      const bare = await beside("off");
      const first = await beside("off", firstLight({ theme }));
      const after = await beside("webgpu");
      const change = (a: Rgb[]) =>
        a.reduce(
          (sum, p, i) => sum + p.reduce((n, v, c) => n + Math.abs(v - (after[i]?.[c] ?? 0)), 0),
          0,
        ) /
        (3 * a.length);
      test.info().annotations.push({
        type: "change",
        description: `${change(bare).toFixed(1)} → ${change(first).toFixed(1)}`,
      });
      expect(change(first)).toBeLessThan(change(bare) / 3);
    });
