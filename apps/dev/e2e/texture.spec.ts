import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 70: surfaces with a grain that the light shows (data-texture).
test.use({ viewport: { width: 900, height: 500 } });

const setLights = async (page: Page, angle: number, elevation: number) => {
  await page.evaluate(
    ({ angle, elevation }) =>
      (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights([
        { type: "directional", angle, elevation, strength: 0.4, softness: 0.2 },
      ]),
    { angle, elevation },
  );
  await page.waitForTimeout(200);
  await quiet(page);
};
const put = async (page: Page, textures: string[]) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate((textures) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = textures
      .map(
        (t, i) =>
          `<div data-depth="12" ${t && `data-texture="${t}"`} style="position:absolute;top:150px;left:${40 + i * 210}px;width:180px;height:180px;background:#808080"></div>`,
      )
      .join("");
  }, textures);
};
/** The levels along a row and a column inside card i. */
const levels = async (page: Page, i: number, down = false) => {
  const points = Array.from({ length: 120 }, (_, k): [number, number] =>
    down ? [130.5 + i * 210, 180.5 + k] : [70.5 + i * 210 + k, 240.5],
  );
  return (await samplePixels(page, points)).map(([r]) => r);
};
const spread = (v: number[]) => {
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
};

test("a grain is seen by light from the side, and not from above", async ({ page }) => {
  await put(page, ["", "leather", "hammered", "coarse linen"]);
  await setLights(page, 90, 35);
  expect(spread(await levels(page, 0))).toBeLessThan(1);
  for (const i of [1, 2, 3]) expect(spread(await levels(page, i))).toBeGreaterThan(2.5);
  // On average the card is as bright as a smooth one.
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const smooth = mean(await levels(page, 0));
  expect(Math.abs(mean(await levels(page, 1)) - smooth)).toBeLessThan(6);
  await setLights(page, 90, 89);
  const above = await levels(page, 1);
  expect(spread(above)).toBeLessThan(3);
});

test("ribs show across the light and not along it, and turn with it", async ({ page }) => {
  await put(page, ["ribbed"]);
  await setLights(page, 90, 35); // from the left, across them
  const left = await levels(page, 0);
  expect(spread(left)).toBeGreaterThan(2.5);
  expect(spread(await levels(page, 0, true))).toBeLessThan(1);
  await setLights(page, 270, 35); // from the right: bright where it was dark
  const right = await levels(page, 0);
  const m = [left, right].map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  const together = left.reduce(
    (a, l, k) => a + (l - (m[0] ?? 0)) * ((right[k] ?? 0) - (m[1] ?? 0)),
    0,
  );
  expect(together).toBeLessThan(0);
  await setLights(page, 180, 35); // from above, along them
  expect(spread(await levels(page, 0))).toBeLessThan(1.5);
});

test("without WebGPU a texture is behind the text, lit from where the light is", async ({
  page,
}) => {
  await waitForScene(page, "/notebook.html?renderer=css");
  const cover = page.locator(".cover");
  await expect(cover).toHaveAttribute("data-penumbra-grain", /\d/, { timeout: 30_000 });
  const image = () => cover.evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(await image()).toContain("data:image/png");
  // On the leather it varies; on the paper that lies on it, it doesn't.
  const b = await page.evaluate(() => {
    const c = (document.querySelector(".cover") as HTMLElement).getBoundingClientRect();
    const l = (document.querySelector(".label") as HTMLElement).getBoundingClientRect();
    return { x: c.left, y: c.top, lx: l.left, ly: l.top };
  });
  const row = async (x: number, y: number, n: number) =>
    spread(
      (
        await samplePixels(
          page,
          Array.from({ length: n }, (_, k): [number, number] => [x + k, y]),
        )
      ).map(([r]) => r),
    );
  expect(await row(b.x + 60, b.y + 220, 120)).toBeGreaterThan(2);
  expect(await row(b.lx + 60, b.ly + 8, 60)).toBeLessThan(1.5);
  // One with a picture of its own keeps it.
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "own";
    el.dataset.depth = "4";
    el.dataset.texture = "linen";
    el.style.cssText = "background: linear-gradient(red, blue); width: 80px; height: 80px";
    document.querySelector(".desk")?.append(el);
  });
  await page.waitForTimeout(300);
  await expect(page.locator("#own")).not.toHaveAttribute("data-penumbra-grain", /./);
  // Gone with the scene.
  await page.evaluate(() =>
    (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
  );
  await expect(cover).not.toHaveAttribute("data-penumbra-grain", /./);
  expect(await image()).toBe("none");
});

for (const query of ["", "&renderer=css"])
  test(`the page itself takes a grain, and gives it back${query}`, async ({ page }) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
    const floor = (texture?: string) =>
      page.evaluate((texture) => {
        document.querySelector(".stage")?.replaceChildren(); // nothing raised: the page alone
        document.querySelector("#toolbar")?.remove();
        (
          window as unknown as { penumbra: { setFloor(f: { texture?: string }): void } }
        ).penumbra.setFloor(texture ? { texture } : {});
      }, texture);
    const row = async () =>
      spread(
        (
          await samplePixels(
            page,
            Array.from({ length: 160 }, (_, k): [number, number] => [300 + k, 300]),
          )
        ).map(([r]) => r),
      );
    await floor();
    await expect.poll(row).toBeLessThan(1);
    await floor("coarse linen");
    await expect.poll(row, { timeout: 30_000 }).toBeGreaterThan(1.5);
    await floor();
    await expect.poll(row, { timeout: 30_000 }).toBeLessThan(1);
  });

test("a reader's settings: half the grain for more contrast, none in forced colours", async ({
  page,
}) => {
  await put(page, ["leather"]);
  await setLights(page, 90, 35);
  const full = spread(await levels(page, 0));
  await page.emulateMedia({ contrast: "more" });
  await page.waitForTimeout(300);
  await quiet(page);
  const calm = spread(await levels(page, 0));
  expect(calm).toBeLessThan(full * 0.65);
  expect(calm).toBeGreaterThan(full * 0.3);
  await page.emulateMedia({ contrast: null });
  await waitForScene(page, "/notebook.html?renderer=css");
  const cover = page.locator(".cover");
  await expect(cover).toHaveAttribute("data-penumbra-grain", /\d/, { timeout: 30_000 });
  await page.emulateMedia({ forcedColors: "active" });
  expect(await cover.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
});

test("without WebGPU a lamp leaves a soft bright patch on a glossy card (roadmap 94.1)", async ({
  page,
}) => {
  await waitForScene(page, "/fixture.html?renderer=css");
  await page.evaluate(() => {
    for (const [id, material] of [
      ["shiny", "plastic"],
      ["dull", "matte"],
    ]) {
      const el = document.createElement("div");
      el.id = id as string;
      el.dataset.depth = "12";
      el.dataset.material = material;
      const top = id === "shiny" ? 40 : 240;
      el.style.cssText = `position:fixed;left:40px;top:${top}px;width:400px;height:160px;background:#31507c`;
      document.body.append(el);
    }
    const scene = (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra;
    scene.setLights([
      { type: "ambient", strength: 0.3 },
      { type: "point", x: 400, y: 220, height: 120, radius: 600, strength: 0.8 },
    ]);
  });
  await expect(page.locator("#shiny")).toHaveAttribute("data-penumbra-grain", /\d/);
  await expect(page.locator("#dull")).not.toHaveAttribute("data-penumbra-grain");
  await page.waitForTimeout(300);
  // Each at the near and the far end of the card.
  const [near = [0], far = [0], dullNear = [0], dullFar = [0]] = await samplePixels(page, [
    [380, 180],
    [80, 80],
    [380, 260],
    [80, 360],
  ]);
  const gain = (a: ArrayLike<number>, b: ArrayLike<number>) => (a[0] ?? 0) - (b[0] ?? 0);
  expect(gain(near, far)).toBeGreaterThan(gain(dullNear, dullFar) + 12);
});

test("without WebGPU a tube is seen in polished metal as long as it is (roadmap 94.2)", async ({
  page,
}) => {
  await waitForScene(page, "/fixture.html?renderer=css");
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "chrome";
    el.dataset.depth = "12";
    el.dataset.material = "chrome";
    el.style.cssText =
      "position:fixed;left:40px;top:40px;width:500px;height:160px;background:#806a40";
    document.body.append(el);
    const scene = (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra;
    scene.setLights([
      { type: "ambient", strength: 0.3 },
      { type: "tube", x1: 140, y1: 120, x2: 400, y2: 120, height: 100, radius: 600, strength: 0.8 },
    ]);
  });
  await expect(page.locator("#chrome")).toHaveAttribute("data-penumbra-grain", /\d/);
  await page.waitForTimeout(300);
  const on = await samplePixels(page, [
    [145, 120],
    [270, 120],
    [395, 120],
  ]);
  const off = await samplePixels(page, [
    [145, 150],
    [270, 150],
    [395, 150],
    [470, 120], // past its end
  ]);
  const darkest = Math.min(...on.map((p) => p[0] ?? 0));
  expect(darkest).toBeGreaterThan(Math.max(...off.map((p) => p[0] ?? 0)) + 40);
});
