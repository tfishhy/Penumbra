import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Projected patterns (roadmap 9.8): a light shines through blinds, a window,
// leaves or water, and the page shows the pattern, blurred with distance.

test.use({ viewport: { width: 1280, height: 800 } });

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// A column of the bare page below the cards, 2 px apart: blinds' slats
// (a 34 px cell on the sheet) cross it several times.
const column = Array.from({ length: 60 }, (_, i) => [1180, 560 + 2 * i] as [number, number]);
// A coarse grid over the whole page, for motion.
const grid = Array.from(
  { length: 120 },
  (_, i) => [40 + (i % 12) * 100, 100 + Math.floor(i / 12) * 66] as [number, number],
);
const range = (px: number[][]) => {
  const l = px.map(lum);
  return Math.max(...l) - Math.min(...l);
};

test("patterns: blinds stripe the page, and nothing does without them", async ({ page }) => {
  await waitForScene(page, "/scenarios.html?s=blinds&pattern=0");
  await page.waitForTimeout(800);
  const plain = range(await samplePixels(page, column));
  await waitForScene(page, "/scenarios.html?s=blinds");
  await page.waitForTimeout(800);
  const striped = range(await samplePixels(page, column));
  test.info().annotations.push({
    type: "blinds",
    description: `luminance range down the column: ${striped.toFixed(1)} (without the pattern ${plain.toFixed(1)})`,
  });
  expect(plain).toBeLessThan(6);
  expect(striped).toBeGreaterThan(40);
});

test("patterns: moving leaves move, and hold still under reduced motion", async ({ page }) => {
  const drift = async () => {
    await waitForScene(page, "/scenarios.html?s=leaves");
    await page.waitForTimeout(800);
    const a = await samplePixels(page, grid);
    await page.waitForTimeout(1000);
    const b = await samplePixels(page, grid);
    return a.reduce((sum, p, i) => sum + Math.abs(lum(p) - lum(b[i] ?? [])), 0) / a.length;
  };
  const moving = await drift();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await drift();
  test.info().annotations.push({
    type: "leaves",
    description: `mean change in 1 s: ${moving.toFixed(1)} (reduced motion ${still.toFixed(1)})`,
  });
  expect(moving).toBeGreaterThan(4);
  expect(still).toBeLessThan(1);
});

test("a pattern shows under the sun as it comes, and a spotlight in the markup is aimed at a place", async ({
  page,
}) => {
  // Roadmap 92.8: hung 300 px up under a sun as wide as the default one, every
  // pattern was blurred into an even grey. And target="600 400" put the light
  // out: it was looked for as a selector.
  await waitForScene(page, "/element.html?quality=medium");
  const place = (light: string) =>
    page.evaluate((light) => {
      const scene = document.querySelector("penumbra-scene");
      for (const old of document.querySelectorAll("penumbra-light")) old.remove();
      scene?.insertAdjacentHTML(
        "beforeend",
        `<penumbra-light type="ambient" strength="0.2"></penumbra-light>${light}`,
      );
    }, light);
  const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  await place(
    '<penumbra-light type="directional" strength="0.5" pattern="blinds"></penumbra-light>',
  );
  const stripes = async () => {
    const column = Array.from({ length: 90 }, (_, i): [number, number] => [1240, 420 + i]);
    const l = (await samplePixels(page, column)).map(luma);
    return Math.max(...l) - Math.min(...l);
  };
  await expect.poll(stripes, { timeout: 30_000 }).toBeGreaterThan(30);
  await place(
    '<penumbra-light type="spot" x="900" y="100" target="1100 560" cone="14" strength="0.8"></penumbra-light>',
  );
  const inside = async () => {
    const [aim = [], beside = []] = await samplePixels(page, [
      [1100, 560],
      [700, 560],
    ]);
    return luma(aim) - luma(beside);
  };
  await expect.poll(inside, { timeout: 30_000 }).toBeGreaterThan(40);
});

test("without WebGPU blinds fall where they do with it, and stay there on a scroll", async ({
  page,
}) => {
  const open = async (renderer: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = '<div style="height:3000px"></div>';
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        {
          type: "directional",
          angle: 150,
          elevation: 40,
          strength: 0.6,
          softness: 0.05,
          pattern: { shape: "blinds", size: 60, distance: 200, angle: 10 },
        },
      ]);
    });
  };
  const column = Array.from({ length: 200 }, (_, i): [number, number] => [640, 300 + i]);
  const read = async () => (await samplePixels(page, column)).map(lum);
  const spread = (l: number[]) => Math.max(...l) - Math.min(...l);
  await open("webgpu");
  await expect.poll(async () => spread(await read()), { timeout: 30_000 }).toBeGreaterThan(50);
  await page.waitForTimeout(500);
  const gpu = await read();
  await open("css");
  await expect.poll(async () => spread(await read()), { timeout: 30_000 }).toBeGreaterThan(50);
  const css = await read();
  const apart = css.reduce((sum, v, i) => sum + Math.abs(v - (gpu[i] ?? 0)), 0) / css.length;
  test.info().annotations.push({ type: "apart", description: `${apart} of ${spread(gpu)}` });
  expect(apart).toBeLessThan(16); // half a slat off, it is over 40
  // 900 px on, past where the layer moves along: the same slats, further up.
  const mark = async () => {
    const l = await read();
    return l.map((v) => v > (Math.max(...l) + Math.min(...l)) / 2);
  };
  const before = await mark();
  // (Down by a whole number of slats, as they lie on the page: 60 / cos 10°.)
  await page.evaluate(() => window.scrollTo(0, Math.round((60 / Math.cos(Math.PI / 18)) * 15)));
  await page.waitForTimeout(600);
  const after = await mark();
  expect(before.filter((b, i) => b !== after[i]).length).toBeLessThan(12);
});

// Roadmap 94.5: the gaps were half again as dark without WebGPU, over light text.
test("on a dark page the gaps are as dark without WebGPU as with it", async ({ page }) => {
  const darkest = async (query: string, night: number) => {
    await waitForScene(page, `/lab.html?light=sun&theme=dark&haze=0${query}`);
    await page.evaluate((night) => {
      const stage = document.querySelector<HTMLElement>(".stage");
      // White on the page, for what is left of light text.
      if (stage)
        stage.innerHTML = `<p style="position:absolute;left:0;top:0;width:100%;height:700px;margin:0;background:#fff"></p>`;
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: object[]): void; setNight(n: number): void };
      };
      const pattern = { shape: "blinds", size: 80, distance: 200 };
      penumbra.setLights([
        { type: "directional", elevation: 45, softness: 0.02, strength: 0.6, pattern },
        { type: "ambient", strength: 0.25 },
      ]);
      penumbra.setNight(night);
    }, night);
    const column = Array.from({ length: 80 }, (_, i): [number, number] => [150, 200 + 2 * i]);
    let last = -1;
    // (Until the pattern's code or shader is here, and nothing changes any more.)
    await expect
      .poll(async () => {
        const l = (await samplePixels(page, column)).map(([r, g, b]) => (r + g + b) / 3);
        const now = Math.min(...l);
        const done = now === last && Math.max(...l) - now > 20;
        last = now;
        return done;
      })
      .toBe(true);
    return last;
  };
  for (const night of [0, 0.7]) {
    const [css, gpu] = [await darkest("&renderer=css", night), await darkest("", night)];
    test.info().annotations.push({ type: `night ${night}`, description: `${css} ${gpu}` });
    expect(Math.abs(css - gpu)).toBeLessThan(16);
  }
});

// Roadmap 109.2: by night the shade of a pattern lay under the night, in the day's
// colour: navy on a white page, and grey on a dark one, where the light added lay over it.
// And a card has the stripes at its own height: they break at its edge.
test("by night a pattern looks the same without WebGPU, on the page and on a card", async ({
  page,
}) => {
  const read = async (query: string, dark: boolean) => {
    await waitForScene(page, `/lab.html?light=sun&theme=${dark ? "dark" : "light"}&haze=0${query}`);
    await page.evaluate((dark) => {
      document.documentElement.style.cssText = `--page:${dark ? "#15171c" : "#f2efe9"}`;
      document.body.innerHTML = `<style>body { margin: 0; background: var(--page) }</style>
        <div data-depth="24" style="position:absolute;left:300px;top:60px;width:400px;height:460px;border-radius:14px;background:${dark ? "#2a2d35" : "#fff"}"></div>`;
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: object[]): void; setNight(n: number): void };
      };
      const pattern = { shape: "blinds", size: 60, distance: 60 };
      penumbra.setLights([
        {
          type: "directional",
          angle: 180,
          elevation: 45,
          softness: 0.05,
          strength: 0.5,
          intensity: 0.9,
          color: "#ffd9a0",
          pattern,
        },
        { type: "ambient", strength: 0.15 },
      ]);
      penumbra.setNight(0.8);
    }, dark);
    const column = (x: number) =>
      Array.from({ length: 60 }, (_, i): [number, number] => [x, 140 + 5 * i]);
    let last = "";
    let now: readonly number[][] = [];
    await expect
      .poll(async () => {
        now = (await samplePixels(page, [...column(120), ...column(500)])) as number[][];
        const same = `${now}` === last;
        last = `${now}`;
        const green = now.slice(0, 60).map((c) => c[1] ?? 0);
        return same && Math.max(...green) - Math.min(...green) > 20;
      })
      .toBe(true);
    return now;
  };
  for (const dark of [false, true]) {
    const [css, gpu] = [await read("&renderer=css", dark), await read("", dark)];
    const off = (from: number) => {
      let sum = 0;
      for (let i = from; i < from + 60; i++)
        for (let c = 0; c < 3; c++) sum += Math.abs((css[i]?.[c] ?? 0) - (gpu[i]?.[c] ?? 0));
      return sum / 180;
    };
    const darkest = css.slice(0, 60).reduce((a, b) => ((b[1] ?? 0) < (a[1] ?? 0) ? b : a));
    test.info().annotations.push({
      type: `${dark ? "dark" : "light"}: off on the page, on the card; darkest`,
      description: `${off(0).toFixed(1)}, ${off(60).toFixed(1)}; ${darkest}`,
    });
    expect(off(0)).toBeLessThan(12);
    expect(off(60)).toBeLessThan(12);
    // Not blue, as the day's shadows are: what is left there is the room's.
    expect((darkest[2] ?? 0) - (darkest[0] ?? 0)).toBeLessThan(12);
  }
});
