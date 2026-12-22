import { expect, type Page, test } from "@playwright/test";
import { framesDrawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 47.1: `switch` on <penumbra-light>.
test.use({ viewport: { width: 900, height: 600 } });

const lamp = (by: string) =>
  `<penumbra-light x="450" y="300" height="120" radius="500" intensity="1.4" switch="${by}"></penumbra-light>`;

async function open(page: Page, markup: string, query = "") {
  await waitForScene(page, `/lab.html?light=sun&theme=dark&haze=0${query}`);
  await page.evaluate((markup) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.innerHTML = "";
    document.body.insertAdjacentHTML("beforeend", `${markup}`);
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([{ type: "ambient", strength: 0.2 }]);
  }, markup);
}
/** How bright the page is beside the lamp. */
const light = async (page: Page) => {
  await page.waitForTimeout(200);
  await quiet(page);
  const [c = [0, 0, 0]] = await samplePixels(page, [[470, 330]]);
  return c[0] + c[1] + c[2];
};

for (const query of ["", "&renderer=css"])
  test(`a checkbox switches a lamp and a slider dims it ${query}`, async ({ page }) => {
    await open(
      page,
      `<input type="checkbox" id="on" style="position:absolute;left:20px;top:20px">
       <input type="range" id="dim" value="100" style="position:absolute;left:60px;top:20px">${lamp("#on, #dim")}`,
      query,
    );
    const off = await light(page);
    await page.locator("#on").check();
    const on = await light(page);
    expect(on).toBeGreaterThan(off + 15);
    await page.locator("#dim").fill("40");
    const dim = await light(page);
    expect(dim).toBeGreaterThan(off + 3);
    expect(dim).toBeLessThan(on - 3);
    await page.locator("#on").uncheck();
    expect(Math.abs((await light(page)) - off)).toBeLessThanOrEqual(3);
    // Nothing is drawn for a switch nobody touches.
    const frames = await framesDrawn(page);
    await page.waitForTimeout(1000);
    expect(await framesDrawn(page)).toBe(frames);
  });

test("so do a pressed button and a <details>, one that comes later too", async ({ page }) => {
  await open(page, lamp("#later"));
  const on = await light(page); // no such control: on
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<button id="later" aria-pressed="false" style="position:absolute;left:20px;top:20px"
         onclick="this.ariaPressed = this.ariaPressed !== 'true'">Lamp</button>`,
    );
  });
  const off = await light(page);
  expect(off).toBeLessThan(on - 15);
  await page.locator("#later").click();
  expect(Math.abs((await light(page)) - on)).toBeLessThanOrEqual(3);
  await page.evaluate(() => {
    const d = document.createElement("details");
    d.id = "later";
    d.style.cssText = "position:absolute;left:20px;top:20px";
    d.innerHTML = "<summary>More</summary>Text";
    document.querySelector("#later")?.replaceWith(d);
  });
  expect(Math.abs((await light(page)) - off)).toBeLessThanOrEqual(3);
  await page.locator("#later summary").click();
  expect(Math.abs((await light(page)) - on)).toBeLessThanOrEqual(3);
});

for (const query of ["", "&renderer=css"])
  test(`a sign on a switch goes dark with its light, and strikes again ${query}`, async ({
    page,
  }) => {
    await open(
      page,
      `<input type="checkbox" id="open" style="position:absolute;left:20px;top:20px">
       <b id="sign" data-depth="8" data-light="#ff4fa0" data-glare="0.6" data-light-start="neon"
          data-light-switch="#open" style="position:absolute;left:350px;top:250px;width:200px;height:60px;background:#ff4fa0"></b>`,
      query,
    );
    const seen = async () => {
      await page.waitForTimeout(1300);
      await quiet(page);
      const [face = [0, 0, 0], beside = [0, 0, 0]] = await samplePixels(page, [
        [450, 280],
        [450, 240],
      ]);
      return { face: face[0], beside: beside[0] };
    };
    const off = await seen();
    await page.locator("#open").check();
    const on = await seen();
    expect(on.face).toBeGreaterThan(off.face + 60);
    expect(on.beside).toBeGreaterThan(off.beside + 15);
    await page.locator("#open").uncheck();
    const again = await seen();
    expect(Math.abs(again.face - off.face)).toBeLessThanOrEqual(3);
    expect(Math.abs(again.beside - off.beside)).toBeLessThanOrEqual(3);
    // Switched on again it strikes: dark once more before it holds. Read from
    // the animation that plays: a slow machine can miss it by the clock.
    const levels = await page.evaluate(async () => {
      document.querySelector<HTMLElement>("#open")?.click();
      const el = document.querySelector("#sign");
      let playing: Animation[] = [];
      for (let i = 0; i < 100 && !playing.length; i++) {
        await new Promise((r) => setTimeout(r, 5));
        playing = (el?.getAnimations() ?? []).filter(
          (a) => ((a.effect as KeyframeEffect).getKeyframes().length ?? 0) > 2,
        );
      }
      return ((playing[0]?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? []).map((k) =>
        Number(/brightness\(([\d.]+)\)/.exec(String(k.filter))?.[1] ?? 1),
      );
    });
    expect(Math.max(0, ...levels)).toBeGreaterThan(0.8);
    expect(levels.some((v, i) => i > 0 && v < (levels[i - 1] ?? 0) - 0.05)).toBe(true);
    expect((await seen()).face).toBeGreaterThan(off.face + 60);
  });
