import { expect, type Page, test } from "@playwright/test";
import { advance, framesDrawn, type Rgb, samplePixels, waitForStillScene } from "./pixels.ts";

// Roadmap 34.1: how a light comes on.
test.use({ viewport: { width: 900, height: 600 } });

const PAGE = "/lab.html?light=lamp&haze=0&theme=dark";
const AT: [number, number][] = [
  [450, 560],
  [520, 560],
  [380, 560],
];
const SKY = { type: "ambient", strength: 0.2 };
const lamp = (more: object = {}) => ({
  ...{ type: "point", x: 450, y: 560, height: 200, radius: 500, color: "#ffd9a0", glare: 0.6 },
  ...more,
});

/** Sets the lights, and waits for the code and shaders they need: in real time, the clock is held. */
const set = (page: Page, lights: object[]) =>
  page.evaluate(async (l) => {
    const { penumbra } = window as unknown as {
      penumbra: { setLights(l: object[]): void; settled(): Promise<void> };
    };
    penumbra.setLights(l);
    await penumbra.settled();
  }, lights);
const light = async (page: Page) => {
  const px = await samplePixels(page, AT);
  return px.reduce((a, [r, g, b]: Rgb) => a + r + g + b, 0) / (3 * px.length);
};

for (const [kind, ms] of [
  ["fade", 800],
  ["bulb", 900],
  ["neon", 1000],
] as const)
  test(`a light comes on: ${kind}`, async ({ page }) => {
    await waitForStillScene(page, PAGE);
    await set(page, [SKY]);
    await advance(page, 100);
    const out = await light(page);
    await set(page, [SKY, lamp({ startUp: kind, delay: 200 })]);
    const levels: number[] = [];
    for (let t = 0; t < ms + 400; t += 80) {
      levels.push(await light(page));
      await advance(page, 80);
    }
    const on = await light(page);
    test.info().annotations.push({
      type: "levels",
      description: `${out.toFixed(0)} | ${levels.map((l) => l.toFixed(0)).join(" ")} | ${on.toFixed(0)}`,
    });
    console.log(test.info().annotations.at(-1)?.description);
    expect(on).toBeGreaterThan(out + 40);
    expect(Math.abs((levels[0] ?? 0) - out)).toBeLessThan(3); // it waits its delay
    const between = levels.filter((l) => l > out + 6 && l < on - 6);
    expect(between.length).toBeGreaterThan(2);
    // Only the neon goes back down.
    const falls = levels.filter((l, i) => i > 0 && l < (levels[i - 1] ?? 0) - 4).length;
    expect(falls > 0).toBe(kind === "neon");
    // On, it costs nothing more: no frame is drawn for it.
    // (Past the one that draws the whole canvas once an animation rests.)
    await advance(page, 400);
    const frames = await framesDrawn(page);
    await advance(page, 1000);
    expect(await framesDrawn(page)).toBe(frames);
  });

test("taken away and put back, it comes on again; sent again, it doesn't", async ({ page }) => {
  await waitForStillScene(page, PAGE);
  const list = [SKY, lamp({ startUp: "fade", glare: 0 })];
  await set(page, list);
  await advance(page, 64); // begins; a jump would run its first frame at the end
  await advance(page, 1200);
  await set(page, list); // (waits for the shader of coloured light, asked for by the frame before)
  await advance(page, 64);
  const on = await light(page);
  await set(page, list);
  await advance(page, 64);
  expect(Math.abs((await light(page)) - on)).toBeLessThan(2);
  await set(page, [SKY]);
  await advance(page, 64);
  await set(page, list);
  await advance(page, 64);
  expect(await light(page)).toBeLessThan(on - 20);
  await advance(page, 1200);
  expect(Math.abs((await light(page)) - on)).toBeLessThan(2);
});

test("reduced motion: on at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForStillScene(page, PAGE);
  await set(page, [SKY, lamp({ glare: 0 })]);
  await advance(page, 100);
  const on = await light(page);
  await set(page, [SKY]);
  await advance(page, 100);
  expect(await light(page)).toBeLessThan(on - 20);
  await set(page, [SKY, lamp({ glare: 0, startUp: "neon", delay: 5000 })]);
  await advance(page, 100);
  expect(Math.abs((await light(page)) - on)).toBeLessThan(2);
});

// Roadmap 34.2: `when: "view"`.
test("a light waits until its element is on screen, and stays on", async ({ page }) => {
  await waitForStillScene(page, PAGE);
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = `<div style="height:3000px"></div>
      <i id="low" style="position:absolute;left:440px;top:1500px;width:20px;height:20px"></i>`;
  });
  /** Beside the lamp at document y, with it 300 px down the screen. */
  const beside = async (y: number) => {
    await page.evaluate((y) => window.scrollTo(0, y - 300), y);
    await advance(page, 100);
    const now = await samplePixels(page, [
      [480, 320],
      [420, 320],
    ]);
    return now.reduce((a, [r, g, b]) => a + r + g + b, 0) / 6;
  };
  // The same lamp, waiting for nothing.
  const low = { at: "#low", x: 0, y: 0, glare: 0 };
  await set(page, [SKY, lamp(low)]);
  const lit = await beside(1510);
  await beside(400);
  await set(page, [SKY]);
  await advance(page, 100);
  await set(page, [SKY, lamp({ ...low, startUp: "fade", when: "view" })]);
  await advance(page, 2000);
  // Its time has passed, had it not waited to be seen.
  expect(await beside(1510)).toBeLessThan(lit * 0.6);
  // The browser says what is in view when it next draws, not by the held clock.
  await expect(async () => {
    await advance(page, 300);
    expect(Math.abs((await beside(1510)) - lit)).toBeLessThan(2);
  }).toPass({ timeout: 30_000 });
  // Away and back: still on, at once.
  await beside(400);
  expect(Math.abs((await beside(1510)) - lit)).toBeLessThan(2);
});

test("a page's first lights come on once it has faded in", async ({ page }) => {
  // The clock held from the first, and moved on only until the scene is
  // ready: on a fast machine the sign was on before a test that let the page
  // load at its own pace had begun to look.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.goto("/recipes.html?r=opening-time");
  await expect(async () => {
    await page.clock.runFor(32);
    expect(await page.locator('#status[data-state="ready"]').count()).toBe(1);
  }).toPass({ timeout: 60_000, intervals: [30] });
  const sign: [number, number][] = [
    [420, 174],
    [300, 174],
  ];
  const levels: number[] = [];
  for (let i = 0; i < 16; i++) {
    const px = await samplePixels(page, sign);
    levels.push(px.reduce((a, [r, g, b]) => a + r + g + b, 0) / 6);
    await advance(page, 100);
  }
  console.log(levels.map((l) => l.toFixed(0)).join(" "));
  const on = levels.at(-1) ?? 0;
  expect(on).toBeGreaterThan(150);
  expect(levels[0]).toBeLessThan(on / 2);
  // It struck: up, and down again, before it held.
  const peak = levels.findIndex((l) => l > on * 0.6);
  expect(Math.min(...levels.slice(peak))).toBeLessThan(on * 0.6);
});

// The margin it used to need kept anything at the top or the end of a page out for good.
test("a light at the very top of a page, and one at its end, come on too", async ({ page }) => {
  await waitForStillScene(page, PAGE);
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.className = "";
    const spot = (id: string, y: number) =>
      `<i id="${id}" style="position:absolute;left:440px;top:${y}px;width:20px;height:20px"></i>`;
    if (stage)
      stage.innerHTML = `${spot("top", 4)}<div style="height:2000px"></div>${spot("end", 1970)}`;
    document.body.style.margin = "0";
  });
  const at = (id: string) => lamp({ at: `#${id}`, x: 0, y: 0, glare: 0, when: "view" });
  const by = async (y: number) => {
    await advance(page, 64);
    const [[r, g, b] = [0, 0, 0]] = await samplePixels(page, [[490, y]]);
    return r + g + b;
  };
  await set(page, [SKY]);
  const dark = await by(24);
  await set(page, [SKY, at("top"), at("end")]);
  await expect.poll(() => by(24), { timeout: 20_000 }).toBeGreaterThan(dark + 30);
  await page.evaluate(() => window.scrollTo(0, 9999));
  await expect.poll(() => by(580), { timeout: 20_000 }).toBeGreaterThan(dark + 30);
});
