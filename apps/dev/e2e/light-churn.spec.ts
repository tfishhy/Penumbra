import { expect, type Page, test } from "@playwright/test";
import { framesDrawn, quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 38.2: lights and the elements they belong to come and go, at any
// moment, also half way through coming on.
test.use({ viewport: { width: 900, height: 600 } });

const GRID = Array.from({ length: 30 * 20 }, (_, i): [number, number] => [
  15 + 30 * (i % 30),
  15 + 30 * Math.floor(i / 30),
]);
async function open(page: Page) {
  const wrong: string[] = [];
  page.on("pageerror", (e) => wrong.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || (m.type() === "warning" && /penumbra/i.test(m.text())))
      wrong.push(m.text());
  });
  await waitForScene(page, "/lamps.html?theme=dark");
  await page.evaluate(() => {
    (document.querySelector("main") as HTMLElement).innerHTML = "";
  });
  await quiet(page);
  return wrong;
}
const most = (a: Rgb[], b: Rgb[]) =>
  Math.max(...a.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - (b[i]?.[c] ?? 0))))));

test("lights leave nothing behind, however they go", async ({ page }) => {
  const wrong = await open(page);
  const empty = await samplePixels(page, GRID);
  await page.evaluate(async () => {
    const main = document.querySelector("main") as HTMLElement;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const sign = (more: string) =>
      `<b data-depth="8" data-light="#ff4fa0 #4f8bff" data-glare="0.6" ${more} style="position:absolute;left:100px;top:100px;width:200px;height:60px"></b>`;
    const lamp = `<div class="host" style="position:absolute;left:500px;top:200px;width:80px;height:200px"><penumbra-light along="scroll" start-up="bulb" delay="50" glare="0.5" color-end="#fff"></penumbra-light></div>`;
    for (const ms of [0, 16, 60, 200, 500]) {
      main.innerHTML = sign('data-light-start="neon"') + lamp;
      await wait(ms);
      const [el, host] = main.children as unknown as [HTMLElement, HTMLElement];
      el.style.display = "none"; // hidden half way through
      await wait(ms);
      el.style.display = "";
      el.dataset.lightStart = "bulb view"; // another start-up
      await wait(ms);
      document.body.append(host); // to another parent
      host.querySelector("penumbra-light")?.setAttribute("type", "tube");
      await wait(ms);
      delete el.dataset.light;
      host.remove();
      el.remove();
    }
  });
  await quiet(page);
  await expect
    .poll(async () => most(empty, await samplePixels(page, GRID)), { timeout: 30_000 })
    .toBeLessThanOrEqual(2);
  // Then nothing is drawn, for two seconds on end. (A last shader may still
  // have asked for one frame.)
  await expect(async () => {
    const frames = await framesDrawn(page);
    await page.waitForTimeout(2000);
    expect(await framesDrawn(page)).toBe(frames);
  }).toPass({ timeout: 10_000 });
  expect(wrong).toEqual([]);
});

test("a scene destroyed while its lights come on is gone, and a new one works", async ({
  page,
}) => {
  const wrong = await open(page);
  const left = await page.evaluate(async () => {
    const main = document.querySelector("main") as HTMLElement;
    const { penumbra } = window as unknown as { penumbra: { destroy(): void } };
    main.innerHTML = `<b id="s" data-depth="8" data-light="#ff4fa0" data-light-start="neon" style="position:absolute;left:100px;top:100px;width:200px;height:60px"></b>
      <penumbra-light x="600" y="300" start-up="neon" glare="0.5"></penumbra-light>`;
    await new Promise((r) => setTimeout(r, 120));
    penumbra.destroy();
    await new Promise((r) => setTimeout(r, 600));
    return {
      canvases: document.querySelectorAll("canvas").length,
      // Its face isn't left dark.
      faces: (document.querySelector("#s") as HTMLElement).getAnimations().length,
    };
  });
  expect(left).toEqual({ canvases: 0, faces: 0 });
  expect(wrong).toEqual([]);
});
