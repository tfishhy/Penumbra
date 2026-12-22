import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 68: edges rounded over some px (data-bevel).
test.use({ viewport: { width: 900, height: 500 } });

const put = async (page: Page, html: string, query = "") => {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
  await page.evaluate((html) => {
    document.querySelector("#toolbar")?.remove();
    const style = document.createElement("style");
    style.textContent =
      ".box { position: absolute; top: 150px; width: 160px; height: 160px; background: #909090 }";
    document.head.append(style);
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = html;
    // From the left.
    (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights([
      { type: "directional", angle: 90, elevation: 40, strength: 0.4, softness: 0.2 },
    ]);
  }, html);
  await page.waitForTimeout(300);
  if (!query.includes("css")) await quiet(page);
};
const red = async (page: Page, points: [number, number][]) =>
  (await samplePixels(page, points)).map(([r]) => r) as [number, number, number];

for (const query of ["", "&renderer=css"]) {
  test(`a round edge is bright towards the light and dark away from it${query}`, async ({
    page,
  }) => {
    await put(
      page,
      `<div class="box" data-depth="12" data-bevel="30" style="left:60px"></div>
       <div class="box" data-depth="12" style="left:320px"></div>
       <div class="box" data-depth="-2" data-bevel="30" style="left:600px"></div>`,
      query,
    );
    const across = (x: number) =>
      red(page, [
        [x + 7, 230],
        [x + 80, 230],
        [x + 153, 230],
      ]);
    const [near, middle, far] = await across(60);
    expect(near).toBeGreaterThan(middle + 8);
    expect(far).toBeLessThan(middle - 8);
    const [flatNear, flat, flatFar] = await across(320);
    expect(Math.abs(flatNear - flat) + Math.abs(flatFar - flat)).toBeLessThan(5);
    expect(Math.abs(middle - flat)).toBeLessThan(3); // its flat part is as it was
    const [, bowl, bowlFar] = await across(600);
    expect(bowlFar).toBeGreaterThan(bowl + 8); // cut in, the far side faces the light
  });
}

test("a round element that is all edge is a ball", async ({ page }) => {
  await put(
    page,
    '<div class="box" data-depth="12" data-bevel="60" style="left:60px;width:120px;height:120px;border-radius:50%"></div>',
  );
  // Evenly brighter the nearer the light, with no flat part.
  const across = await red(page, [
    [75, 210],
    [95, 210],
    [120, 210],
  ]);
  const beyond = await red(page, [
    [120, 210],
    [145, 210],
    [165, 210],
  ]);
  const all = [...across, ...beyond.slice(1)];
  for (let i = 1; i < all.length; i++) expect(all[i]).toBeLessThan((all[i - 1] ?? 0) - 2);
});

test("letters and icons are round by their own outline, not by their box", async ({ page }) => {
  await put(
    page,
    // A ring: an outline inside as well, and a middle that isn't there.
    `<svg data-depth="12" data-depth-shape="alpha" data-bevel="16" width="200" height="200" viewBox="0 0 200 200" style="position:absolute;left:100px;top:120px"><path fill="#909090" fill-rule="evenodd" d="M100 0a100 100 0 1 0 0 200a100 100 0 1 0 0-200zM100 56a44 44 0 1 1 0 88a44 44 0 1 1 0-88z"/></svg>`,
  );
  const row = (x: number) => red(page, [[x, 220]]).then(([r]) => r);
  // The light is on the left. Of each side of the ring the left edge is
  // bright and the right one dark: also on the edges of the hole.
  await expect
    .poll(async () => (await row(105)) - (await row(150)), { timeout: 30_000 })
    .toBeGreaterThan(12);
  expect((await row(249)) - (await row(294))).toBeGreaterThan(12);
});

test("without WebGPU a shape has a round edge and its shadow", async ({ page }) => {
  await put(
    page,
    `<svg data-depth="12" data-depth-shape="alpha" data-bevel="20" width="160" height="160" viewBox="0 0 100 100" style="position:absolute;left:100px;top:120px"><circle cx="50" cy="50" r="50" fill="#909090"/></svg>
     <h1 data-depth="8" data-depth-shape="text" data-bevel="4" style="position:absolute;left:340px;top:120px;margin:0;font:700 90px Georgia;color:#909090">Mark</h1>`,
    "&renderer=css",
  );
  await expect(page.locator("svg[data-bevel]")).toHaveAttribute("data-penumbra-cut", /cut/, {
    timeout: 30_000,
  });
  const [near, middle, far] = await red(page, [
    [107, 200],
    [180, 200],
    [253, 200],
  ]);
  expect(near).toBeGreaterThan(middle + 8);
  expect(far).toBeLessThan(middle - 8);
  expect(Math.abs(middle - 0x90)).toBeLessThan(4);
  // Its shadow is on the right, and a word's is from the filter as well: a
  // text-shadow would be taken for a part of its letters.
  const [shadow, page_] = await red(page, [
    [266, 200],
    [90, 200],
  ]);
  expect(shadow).toBeLessThan(page_ - 25);
  const word = await page.locator("h1[data-bevel]").evaluate((el) => {
    const { filter, textShadow } = getComputedStyle(el);
    return `${filter} ${textShadow}`;
  });
  expect(word).toMatch(/url\(.*drop-shadow\(.* none$/);
});
