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
