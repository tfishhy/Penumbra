import { expect, type Page, test } from "@playwright/test";
import {
  advance,
  drawn,
  quiet,
  type Rgb,
  samplePixels,
  waitForScene,
  waitForStillScene,
} from "./pixels.ts";

// Roadmap 29.2: what is fixed to the screen is drawn on a canvas of its own,
// fixed too, so its shadow doesn't slide off it between two frames of a scroll.
test.use({ viewport: { width: 1000, height: 640 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Cards on a long page under a rounded bar that is `position` (fixed, or absolute). */
async function open(page: Page, position: string, theme: string, lights: object[]) {
  await waitForScene(page, `/lab.html?light=spot&theme=${theme}&haze=0`);
  await drawn(page, () =>
    page.evaluate(
      ({ position, lights }) => {
        document.querySelector("#toolbar")?.remove();
        const stage = document.querySelector<HTMLElement>(".stage");
        if (!stage) return;
        stage.className = "";
        const card = (x: number, y: number, z: number) =>
          `<div data-depth="${z}" style="position:absolute;left:${x}px;top:${y}px;width:200px;height:120px;border-radius:14px;background:var(--card)"></div>`;
        stage.innerHTML = `<div style="height:3000px"></div>
          ${card(60, 60, 20)}${card(380, 20, 8)}${card(700, 90, 22)}${card(420, 330, 12)}
          <div id="bar" data-depth="26" style="position:${position};left:40px;top:24px;width:900px;height:64px;border-radius:18px;background:var(--card)"></div>`;
        const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
        penumbra.setLights(lights);
      },
      { position, lights },
    ),
  );
}
const grid = Array.from({ length: 200 * 100 }, (_, i): [number, number] => [
  2 + 5 * (i % 200),
  2 + 4 * Math.floor(i / 200),
]);
const SUN = { type: "directional", angle: 160, elevation: 45, softness: 0.3, strength: 0.5 };
const SKY = { type: "ambient", strength: 0.3 };
const LAMP = { type: "point", x: 300, y: 380, height: 420, size: 40, radius: 1200, strength: 0.6 };
const layer = (page: Page) => page.locator("canvas[data-penumbra-fixed]:visible");

for (const [name, theme, lights] of [
  ["a sun and a sky", "light", [SUN, SKY]],
  ["a lamp on a dark page", "dark", [LAMP, SKY]],
] as const)
  test(`at rest the two canvases make the picture one would: ${name}`, async ({ page }) => {
    await open(page, "absolute", theme, [...lights]);
    await expect(layer(page)).toHaveCount(0);
    const one = await samplePixels(page, grid);
    await open(page, "fixed", theme, [...lights]);
    await expect(layer(page)).toHaveCount(1);
    const two = await samplePixels(page, grid);
    const off = two.map((c, i) => Math.max(...c.map((v, k) => Math.abs(v - (one[i]?.[k] ?? 0)))));
    const worst = off.indexOf(Math.max(...off));
    const over = off.filter((v) => v > 2).length;
    test.info().annotations.push({
      type: "difference",
      description: `most ${off[worst]} at ${grid[worst]}: ${one[worst]} → ${two[worst]}; ${over} of ${off.length} over 2`,
    });
    console.log(test.info().annotations.at(-1)?.description);
    // Outlines fall between lighting pixels differently in the two: a few
    // points on one may differ by more.
    expect(over / off.length).toBeLessThan(0.002);
    expect(off[worst]).toBeLessThan(16);
  });

// Roadmap 32.5: a sticky bar is placed on the page until it sticks.
test("a sticky bar's shadow stays with it while it is stuck, and goes when it isn't", async ({
  page,
}) => {
  await open(page, "sticky", "light", [SUN, SKY]);
  await page.evaluate(() => {
    const bar = document.querySelector("#bar") as HTMLElement;
    bar.style.cssText += ";top:10px;left:0;margin:0 40px";
    const stage = document.querySelector(".stage, main") as HTMLElement;
    stage.prepend(bar);
    bar.style.marginTop = "100px"; // on the page at 100, stuck from a scroll of 90
  });
  // (A scroll with nothing stuck may need no new frame: only wait for quiet.)
  const scroll = async (y: number) => {
    await page.evaluate(async (y) => {
      window.scrollTo(0, y);
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    }, y);
    await quiet(page);
  };
  /** Rows from the bar's lower edge to where its shadow is half gone. */
  const edge = async () => {
    const bottom = await page.evaluate(
      () => (document.querySelector("#bar") as HTMLElement).getBoundingClientRect().bottom,
    );
    const line = Array.from({ length: 60 }, (_, i): [number, number] => [660, bottom + 1 + i]);
    const v = (await samplePixels(page, line)).map(luma);
    const [dark, light] = [Math.min(...v), v.at(-1) ?? 0];
    expect(light - dark).toBeGreaterThan(20);
    return v.length - 1 - [...v].reverse().findIndex((l) => l < (dark + light) / 2);
  };
  await scroll(20);
  await expect(layer(page)).toHaveCount(0); // it scrolls with the page
  const loose = await edge();
  await scroll(600);
  await scroll(620);
  await expect(layer(page)).toHaveCount(1); // stuck
  expect(Math.abs((await edge()) - loose)).toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window);
    Object.assign(window, { raf });
    window.requestAnimationFrame = () => 0;
    window.scrollBy(0, 14);
  });
  expect(Math.abs((await edge()) - loose)).toBeLessThanOrEqual(1);
});

test("a fixed bar's shadow stays with it before the page's next frame", async ({ page }) => {
  await open(page, "fixed", "light", [SUN, SKY]);
  // Down a line of open page under the bar: where its shadow is half gone.
  const edge = async () => {
    const line = Array.from({ length: 90 }, (_, i): [number, number] => [340, 90 + i]);
    const v = (await samplePixels(page, line)).map(luma);
    const [dark, light] = [Math.min(...v), v.at(-1) ?? 0];
    expect(light - dark).toBeGreaterThan(25);
    return v.length - 1 - [...v].reverse().findIndex((l) => l < (dark + light) / 2);
  };
  const before = await edge();
  // The page scrolls ahead of its frames, as it does on its own thread:
  // here none runs until the picture is taken.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
    window.scrollTo(0, 14);
  });
  expect(Math.abs((await edge()) - before)).toBeLessThanOrEqual(1);
});

// The page went unlit from when the layer's code arrived to the next frame.
test("the lighting stays on while the layer's code arrives", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let asked = false;
  await page.route(/fixed-layer-.*\.js/, async (route) => {
    asked = true;
    await held;
    await route.continue();
  });
  await waitForStillScene(page, "/lab.html?light=spot&theme=dark&haze=0");
  expect(asked).toBe(false);
  await page.evaluate(() => {
    const card = document.querySelector("[data-depth]") as HTMLElement;
    card.style.position = "fixed";
  });
  await advance(page, 100);
  await expect.poll(() => asked).toBe(true);
  const points = grid.filter((_, i) => i % 40 === 0);
  const before = await samplePixels(page, points);
  // No frame is drawn from here on: the clock is held.
  const arrived = page.waitForResponse(/fixed-layer-.*\.js/);
  release();
  await (await arrived).finished();
  await page.waitForTimeout(500);
  const after = await samplePixels(page, points);
  const off = after.map((c, i) =>
    Math.max(...c.map((v, k) => Math.abs(v - (before[i]?.[k] ?? 0)))),
  );
  expect(Math.max(...off)).toBeLessThanOrEqual(2);
});

// Roadmap 105.2: a bar without a height over lit cards is cut out of the page's
// canvas, but the layer reached only as far as what has a height: it had no light.
test("a sticky bar without a height is lit beside a fixed one that has one", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0");
  await drawn(page, () =>
    page.evaluate(
      (lights) => {
        document.body.innerHTML = `<style>body { margin: 0; height: 2000px; background: #14161c }
          i { position: absolute; top: 160px; width: 260px; height: 200px; background: #2a2d36 }
          header { position: fixed; z-index: 5; top: 0; left: 0; width: 200px; height: 60px; background: #333 }
          b { position: sticky; z-index: 5; top: 0; display: block; margin-left: 500px; height: 60px; background: #333 }</style>
        <header data-depth="16"></header><b></b>
        <i data-depth="10" style="left:380px"></i><i data-depth="10" style="left:700px"></i>`;
        const { penumbra } = window as unknown as {
          penumbra: { setLights(l: object[]): void; setNight(n: number): void };
        };
        penumbra.setNight(1);
        penumbra.setLights(lights);
      },
      [LAMP],
    ),
  );
  await expect(page.locator("b[data-penumbra-cover]")).toHaveCount(1);
  await drawn(page, () => page.evaluate(() => scrollTo(0, 150)));
  await expect(layer(page)).toHaveCount(1);
  await quiet(page);
  // By night, far from the lamp: much darker than its colour, all along.
  const bar = await samplePixels(page, [
    [800, 30],
    [980, 30],
  ]);
  test.info().annotations.push({ type: "the bar", description: bar.join(" / ") });
  for (const c of bar) expect(luma(c)).toBeLessThan(0x33 - 12);
});
