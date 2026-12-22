import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 92.2: data-depth-shape="frame". An element that is only a border (an
// outlined button, a spinner's ring) cast the shadow of a whole box, so that
// one could look into it and see the shade of something that isn't there.
test.use({ viewport: { width: 900, height: 600 } });

type Penumbra = { penumbra: { setLights(l: object[]): void } };

async function open(page: Page, renderer: string, html: string) {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
  await page.evaluate((html) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = html;
    (window as unknown as Penumbra).penumbra.setLights([
      { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.1 },
    ]);
  }, html);
}

const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** How much darker each point is than the page at (850, 550). */
async function shade(page: Page, points: [number, number][]) {
  const [bare, ...rest] = await samplePixels(page, [[850, 550], ...points]);
  return rest.map((c) => luma(bare ?? []) - luma(c));
}

for (const renderer of ["webgpu", "css"]) {
  test(`a border's shadow is a border (${renderer})`, async ({ page }) => {
    await open(
      page,
      renderer,
      `<div data-depth="24" data-depth-shape="frame" style="position:absolute;left:100px;top:150px;
        width:240px;height:160px;border:10px solid #36c"></div>`,
    );
    // The sun is on the left, half way up: all of it is thrown 24 px right.
    // The left side's (100 to 110) falls inside, the right side's (330 to 340) outside.
    const at = () =>
      shade(page, [
        [129, 230],
        [359, 230],
        [220, 230],
        [345, 230],
      ]);
    await expect.poll(async () => (await at())[0], { timeout: 30_000 }).toBeGreaterThan(40);
    await quiet(page).catch(() => {});
    const [left = 0, right = 0, middle = 0, beside = 0] = await at();
    expect(left).toBeGreaterThan(40);
    expect(right).toBeGreaterThan(40);
    expect(middle).toBeLessThan(8); // nothing there to cast one
    expect(beside).toBeLessThan(right / 2); // light between the side and its shadow
  });

  test(`a side that isn't there casts nothing (${renderer})`, async ({ page }) => {
    await open(
      page,
      renderer,
      `<div data-depth="24" data-depth-shape="frame" style="position:absolute;left:100px;top:150px;box-sizing:border-box;
        width:160px;height:160px;border:14px solid #36c;border-right-color:transparent;border-radius:50%"></div>`,
    );
    const at = () =>
      shade(page, [
        [131, 230],
        [277, 230],
      ]);
    await expect.poll(async () => (await at())[0], { timeout: 30_000 }).toBeGreaterThan(40);
    const [, gap = 0] = await at();
    expect(gap).toBeLessThan(8);
  });
}

test("an element becomes a frame when it is told to", async ({ page }) => {
  await open(
    page,
    "webgpu",
    `<div id="box" data-depth="24" style="position:absolute;left:100px;top:150px;
      width:240px;height:160px;border:10px solid #36c"></div>`,
  );
  const inside = async () => (await shade(page, [[356, 230]]))[0] ?? 0;
  await expect.poll(inside, { timeout: 30_000 }).toBeGreaterThan(40);
  await page.evaluate(() =>
    document.querySelector("#box")?.setAttribute("data-depth-shape", "frame"),
  );
  const lit = async () => (await shade(page, [[129, 230]]))[0] ?? 0;
  await expect.poll(lit, { timeout: 30_000 }).toBeGreaterThan(40);
});
