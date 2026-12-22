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
  await open(page, 'data-light="#ff3030"', "box-shadow:0 0 0 1px #999");
  await page.waitForTimeout(500);
  expect(Math.abs((await sides(page))[0])).toBeLessThan(10);
  // `none` is not one: it is how a library draws a card flat.
  await open(page, 'data-light="#ff3030"', "box-shadow:none");
  await page.waitForTimeout(500);
  expect(Math.abs((await sides(page))[0])).toBeGreaterThan(15);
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

// Roadmap 41: a mark glows from its own outline, with WebGPU and without.
for (const renderer of ["webgpu", "css"])
  test(`an icon glows from its shape, not its box (${renderer})`, async ({ page }) => {
    await waitForScene(page, `/lab.html?light=sun&theme=dark&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (stage) stage.className = "";
      // A disc: its box's corners are empty.
      if (stage)
        stage.innerHTML = `<svg data-depth="8" data-depth-shape="alpha" data-light="#ff3030" data-glare="0.9 40" viewBox="0 0 24 24" style="position:absolute;left:300px;top:200px;width:200px;height:200px;fill:#ffdcdc"><circle cx="12" cy="12" r="6"/></svg>`;
      (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights([
        { type: "ambient", strength: 0.2 },
      ]);
    });
    // The disc's edge is 50 px from its middle, the box's 100.
    const at = async () => {
      const px = await samplePixels(page, [
        [400 + 54, 300],
        [400 + 85, 300],
        [310, 210],
      ]);
      return px.map(warm) as [number, number, number];
    };
    await expect
      .poll(async () => (await at())[0] - (await at())[1], { timeout: 45_000 })
      .toBeGreaterThan(20);
    const [beside, away, corner] = await at();
    test.info().annotations.push({ type: "red", description: `${beside} ${away} ${corner}` });
    // No square: the box's corner is like the page beside it.
    expect(corner).toBeLessThan(away + 6);
  });

test("so does one in a cascade layer (Tailwind's utilities)", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&renderer=css");
  const shadows = await page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent = "@layer utilities { .ring { box-shadow: 0 0 0 4px rgb(1, 2, 3) } }";
    document.head.append(style);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<i id="own" class="ring" data-depth="8"></i><i id="ours" data-depth="8"></i>`,
    );
    return new Promise<string[]>((resolve) =>
      setTimeout(
        () =>
          resolve(
            ["own", "ours"].map(
              (id) => getComputedStyle(document.getElementById(id) as Element).boxShadow,
            ),
          ),
        300,
      ),
    );
  });
  expect(shadows[0]).toBe("rgb(1, 2, 3) 0px 0px 0px 4px");
  expect(shadows[1]).not.toContain("rgb(1, 2, 3)");
  expect(shadows[1]).not.toBe("none");
});

test("a neon tube without WebGPU glows along its length, in both its colours", async ({ page }) => {
  // Roadmap 93.2: a light with a glare lit the page and wasn't there itself.
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0&renderer=css");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.innerHTML = "";
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      {
        type: "tube",
        x1: 300,
        y1: 300,
        x2: 800,
        y2: 400,
        height: 70,
        color: "#ff3080",
        colorEnd: "#30a0ff",
        glare: 0.8,
      },
    ]);
  });
  // On it at both ends and between, 30 px beside each end, and far off.
  const read = () =>
    samplePixels(page, [
      [310, 302],
      [550, 350],
      [790, 398],
      [322, 272],
      [796, 368],
      [600, 690],
    ]);
  await expect
    .poll(async () => (await read())[1]?.[1] ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(150);
  const [start, , end, byStart, byEnd, far] = await read();
  for (const c of [start, end]) expect(Math.min(...(c ?? [0]))).toBeGreaterThan(110); // white-hot
  // Pink beside one end, blue beside the other (the page itself is bluish).
  const warm = (c: number[] | undefined) => (c?.[0] ?? 0) - (c?.[2] ?? 0);
  expect(warm(byStart) - warm(byEnd)).toBeGreaterThan(30);
  expect(Math.max(...(far ?? [255]))).toBeLessThan(80);
});
