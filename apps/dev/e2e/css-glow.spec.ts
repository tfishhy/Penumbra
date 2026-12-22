import { expect, type Page, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 40: elements that are lights, in a browser without WebGPU.
test.use({ viewport: { width: 900, height: 600 } });

async function open(page: Page, attrs: string, css = "") {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0&renderer=css");
  await page.evaluate(
    ([attrs, css]) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (stage) stage.className = "";
      if (stage)
        stage.innerHTML = `<button id="sign" data-depth="8" ${attrs} style="position:absolute;left:300px;top:200px;width:200px;height:80px;border:0;border-radius:12px;background:#222;outline:none;${css}"></button>`;
    },
    [attrs, css] as const,
  );
}
const warm = ([r, , b]: Rgb) => r - b;
/** How much more red than blue the page is, left and right of the sign. */
async function sides(page: Page) {
  const [l = [0, 0, 0], r = [0, 0, 0]] = await samplePixels(page, [
    [288, 240],
    [512, 240],
  ]);
  return [warm(l), warm(r)] as const;
}

test("a light glows in its colours, each on its side", async ({ page }) => {
  await open(page, 'data-light="#ff3030 #3060ff" data-glare="0.6 50"');
  await expect.poll(async () => (await sides(page))[0]).toBeGreaterThan(20);
  expect((await sides(page))[1]).toBeLessThan(-20);
  // Taken away, so is its halo.
  await page.evaluate(() => document.querySelector("#sign")?.removeAttribute("data-light"));
  await expect.poll(async () => Math.abs((await sides(page))[0])).toBeLessThan(10);
  expect(
    await page.evaluate(() =>
      (document.querySelector("#sign") as HTMLElement).style.getPropertyValue("--penumbra-light"),
    ),
  ).toBe("");
});

test("a page's own shadow wins", async ({ page }) => {
  await open(page, 'data-light="#ff3030"', "box-shadow:none");
  await page.waitForTimeout(500);
  expect(Math.abs((await sides(page))[0])).toBeLessThan(10);
});

test("the halo comes on with the light's start-up", async ({ page }) => {
  await open(page, 'data-light="#ff3030" data-glare="0.8 50" data-light-start="bulb 1500"');
  await page.waitForTimeout(700);
  expect(Math.abs((await sides(page))[0])).toBeLessThan(10);
  await expect.poll(async () => (await sides(page))[0], { timeout: 10_000 }).toBeGreaterThan(20);
});

test("a light on hover glows while hovered or focused", async ({ page }) => {
  await open(page, 'data-light-hover="#ff3030" data-glare="0.8 50"');
  await page.waitForTimeout(500);
  const lit = async () => (await sides(page))[0] > 20;
  expect(await lit()).toBe(false);
  await page.mouse.move(400, 240);
  await expect.poll(lit).toBe(true);
  await page.mouse.move(800, 560);
  await expect.poll(lit).toBe(false);
  await page.keyboard.press("Tab");
  await expect.poll(lit).toBe(true);
});
