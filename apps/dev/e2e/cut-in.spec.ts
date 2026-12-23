import { expect, type Page, test } from "@playwright/test";
import { box, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 67: an element with a depth below 0 is cut into what it is on.
test.use({ viewport: { width: 900, height: 600 } });

const sun = { type: "directional", angle: 90, elevation: 40, strength: 0.6, softness: 0.2 };
const put = async (page: Page, html: string, lights: object[] = [sun], query = "") => {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
  await page.evaluate(
    ({ html, lights }) => {
      document.querySelector("#toolbar")?.remove();
      const style = document.createElement("style");
      style.textContent = `.box { position: absolute; background: #c8c8c8; width: 300px; height: 200px; top: 100px }
        .box > * { position: absolute; background: #c8c8c8 }
        i { left: 60px; top: 50px; width: 180px; height: 100px } i > b { position: absolute; background: #c8c8c8 }`;
      document.head.append(style);
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = html;
      (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights(
        lights,
      );
    },
    { html, lights },
  );
  await page.waitForTimeout(300);
  if (!query.includes("css")) await quiet(page);
};
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const at = async (page: Page, points: [number, number][]) =>
  (await samplePixels(page, points)).map(lum) as [number, number, number, number, number];

for (const query of ["", "&quality=high", "&renderer=css"]) {
  test(`a wall shades the floor of what is cut in${query && ` (${query.slice(1)})`}`, async ({
    page,
  }) => {
    // The light comes from the left: 12 px deep, 14 px of shadow.
    await put(
      page,
      '<div class="box" style="left:80px" data-depth="20"><i data-depth="-12"></i></div>',
      [sun],
      query,
    );
    const [under, floor, far, card] = await at(page, [
      [146, 200],
      [230, 200],
      [310, 200],
      [110, 200],
    ]);
    expect(under).toBeLessThan(card * 0.6);
    // The card is around the hole, not over it: its floor is as bright.
    expect(Math.abs(floor - card)).toBeLessThan(3);
    expect(Math.abs(far - card)).toBeLessThan(3);
  });
}

test("what is in a hole casts its shadow in there, and is in the wall's", async ({ page }) => {
  await put(
    page,
    `<div class="box" style="left:80px" data-depth="20"><i data-depth="-12">
      <b data-depth="8" style="left:80px;top:30px;width:40px;height:40px"></b>
      <b data-depth="2" style="left:0;top:80px;width:40px;height:20px"></b></i></div>`,
  );
  const [face, beside, floor, low, lowFar] = await at(page, [
    [240, 200],
    [264, 200],
    [290, 200],
    [146, 240],
    [172, 240],
  ]);
  expect(Math.abs(face - floor)).toBeLessThan(3);
  expect(beside).toBeLessThan(floor * 0.7);
  expect(low).toBeLessThan(floor * 0.7); // 10 px below the rim, under the wall
  expect(Math.abs(lowFar - floor)).toBeLessThan(3);
});

test("a hole in the page itself, and a card that hangs over one", async ({ page }) => {
  await put(
    page,
    `<i class="box" style="left:80px;top:100px" data-depth="-12"></i>
     <div class="box" style="left:200px;width:60px;height:60px;top:120px" data-depth="30"></div>`,
  );
  const [under, floor, above, shadow] = await at(page, [
    [86, 180],
    [160, 180],
    [230, 150],
    [290, 150],
  ]);
  expect(under).toBeLessThan(floor * 0.6);
  expect(above).toBeGreaterThan(floor - 3);
  expect(shadow).toBeLessThan(floor * 0.6);
});

test("a button pressed below the face of its panel is in the panel's shadow", async ({ page }) => {
  await put(
    page,
    '<div class="box" style="left:80px" data-depth="20"><i data-depth="6" data-depth-press="-8"></i></div>',
  );
  const points: [number, number][] = [
    [144, 200],
    [230, 200],
  ];
  const [up, face] = await at(page, points);
  expect(Math.abs(up - face)).toBeLessThan(3);
  await page.mouse.move(230, 180);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await quiet(page);
  const [pressed, middle] = await at(page, points);
  expect(pressed).toBeLessThan(middle * 0.7);
  await page.mouse.up();
});

test("a small lamp shades a floor all the way to the wall", async ({ page }) => {
  // Far past the soft edge of the shadow, where nothing is left of the light.
  await put(
    page,
    '<div class="box" style="left:80px" data-depth="20"><i data-depth="-16"></i></div>',
    [{ type: "point", x: 20, y: 200, height: 160, size: 6, strength: 0.6 }],
  );
  const [wall, inside, lit] = await at(page, [
    [146, 200],
    [148, 200],
    [240, 200],
  ]);
  expect(wall).toBeLessThan(lit * 0.65);
  expect(Math.abs(wall - inside)).toBeLessThan(6);
});

test("letters that are cut in are shaded by their own edges", async ({ page }) => {
  await waitForScene(page, "/letters.html");
  await page.evaluate(() => {
    const title = document.querySelector<HTMLElement>("#title");
    if (!title) return;
    title.dataset.depth = "-7";
    title.style.color = "#fbf8f2"; // as the poster: all that shows is light
    // A solid block for a letter: its shape is known.
    title.textContent = "\u2588";
    title.style.font = "120px monospace";
  });
  await page.waitForTimeout(500);
  await page.evaluate(async () => {
    await (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled();
  });
  await quiet(page);
  const b = await box(page, "#title");
  const [left, middle, outside] = await at(page, [
    [b.x + 4, b.cy],
    [b.cx + 6, b.cy + 10],
    [b.x - 6, b.cy],
  ]);
  expect(left).toBeLessThan(middle * 0.75); // the sun is on the upper left
  expect(Math.abs(outside - middle)).toBeLessThan(12);
});

test("what glows in a hole isn't dimmed by its walls, and lights what is around it", async ({
  page,
}) => {
  const card = (material: string) =>
    `<div class="box" style="left:80px" data-depth="20"><i data-depth="-12" ${material} style="background:#ff7a3c"></i></div>`;
  const points: [number, number][] = [
    [146, 200], // under the wall
    [230, 200],
    [230, 270], // the card, below the hole
  ];
  await put(page, card(""));
  const [, , [, , plain = 0] = []] = await samplePixels(page, points);
  await put(page, card('data-material="emissive"'));
  await expect
    .poll(async () => (await samplePixels(page, points))[2]?.[2] ?? 255, { timeout: 30_000 })
    .toBeLessThan(plain - 6); // orange light: less blue
  const [wall, middle] = await at(page, points);
  expect(Math.abs(wall - middle)).toBeLessThan(6);
});

test("without WebGPU an icon is cut in by its own outline", async ({ page }) => {
  // A disc: the corners of its box are the card.
  await put(
    page,
    `<div class="box" style="left:80px" data-depth="20"><svg data-depth="-12" data-depth-shape="alpha" viewBox="0 0 100 100" width="160" height="160" style="position:absolute;left:60px;top:20px;background:none"><circle cx="50" cy="50" r="50" fill="#c8c8c8"/></svg></div>`,
    [sun],
    "&renderer=css",
  );
  const icon = page.locator(".box svg");
  await expect(icon).toHaveAttribute("data-penumbra-cut", /cut/, { timeout: 30_000 });
  const [wall, floor, far, corner] = await at(page, [
    [145, 200],
    [220, 200],
    [294, 200],
    [146, 126],
  ]);
  expect(wall).toBeLessThan(floor * 0.7); // the light is on the left
  expect(Math.abs(far - floor)).toBeLessThan(4);
  expect(Math.abs(corner - floor)).toBeLessThan(4);
  // Raised again, it is a shape like any.
  await icon.evaluate((el) => el.setAttribute("data-depth", "4"));
  await expect(icon).not.toHaveAttribute("data-penumbra-cut", /./);
});

// A carousel in a tray: the card at its end is cut off there, and its shadow
// went on over the page.
test("what a tray clips casts no shadow outside of it", async ({ page }) => {
  await put(
    page,
    `<div class="box" data-depth="-6" style="left: 100px; overflow: hidden; background: #dcdcdc">
       <b data-depth="14" style="left: 30px; top: 40px; width: 120px; height: 110px"></b>
       <b data-depth="14" style="left: 200px; top: 40px; width: 200px; height: 110px"></b></div>`,
  );
  const [outside, page_, inside, tray] = await at(page, [
    [406, 200], // on the page, right of the tray, beside the card
    [500, 420],
    [256, 200], // in the tray, right of the first card
    [256, 285],
  ]);
  expect(Math.abs(outside - page_)).toBeLessThan(3);
  expect(inside).toBeLessThan(tray - 20);
});
