import { expect, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 17.1: the CSS fallback shows a lamp's pool as the GPU does (16.1):
// the page away from the lamp is dimmed by its missing share of the light.
// The tutorial's step 5 with the default sun kept (?sun=1): CSS and GPU
// agree within 10 luma under the lamp and in the far corner, and in CSS
// the pool is brighter than the far corner. Before 17.1 the CSS page had
// no pool: the far corner was as bright as the page under the lamp.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const POOL: [number, number] = [744, 140]; // the page just above the grid, under the lamp
const FAR: [number, number] = [100, 680]; // the page's bottom-left corner

async function sample(page: import("@playwright/test").Page, path: string) {
  await waitForScene(page, path);
  await page.waitForTimeout(800); // no pointer move: the cursor stays off
  return (await samplePixels(page, [POOL, FAR])).map(luma) as [number, number];
}

test("the fallback dims the page away from a lamp as the GPU does", async ({ page }) => {
  const [gpuPool, gpuFar] = await sample(page, "/tutorial.html?step=5&sun=1");
  const [cssPool, cssFar] = await sample(page, "/tutorial.html?step=5&sun=1&renderer=css");
  expect(await page.locator("#status").getAttribute("data-mode")).toBe("css");
  expect(Math.abs(cssPool - gpuPool)).toBeLessThanOrEqual(10);
  expect(Math.abs(cssFar - gpuFar)).toBeLessThanOrEqual(10);
  expect(cssPool - cssFar).toBeGreaterThan(6);
});

test("the fallback adds no layer without a positioned light", async ({ page }) => {
  await waitForScene(page, "/tutorial.html?step=4&renderer=css");
  const rules = await page.evaluate(
    () => document.querySelector("style[data-penumbra-night]")?.textContent ?? "",
  );
  expect(rules).not.toContain('[data-penumbra-layer="pool"]');
});

// Roadmap 25.1: the layers (night, pool, tint) are drawn for document
// positions. Fixed to the viewport they stayed put while the browser
// scrolled the page on its own thread (iPhone Safari), so the pools slid off
// their elements until the next repaint and snapped back. Now they are
// placed in the document and scroll with the page between repaints.
test("the fallback's layers scroll with the page between repaints", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&renderer=css");
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(0.8);
  });
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => {
    const tops = () =>
      ["night", "pool", "tint"].map(
        (n) =>
          document.querySelector(`[data-penumbra-layer="${n}"]`)?.getBoundingClientRect().top ??
          null,
      );
    const before = tops();
    // The same task: no repaint can run between the scroll and the read.
    window.scrollBy(0, 100);
    const rules = document.querySelector("style[data-penumbra-night]")?.textContent;
    return { before, during: tops(), scrolled: window.scrollY, rules };
  });
  test.info().annotations.push({ type: "tops", description: JSON.stringify(r) });
  expect(r.scrolled).toBe(100);
  // Night and the lamp's pool are on; with no light fixed to the viewport
  // the layers reach 320 px past it, and moved up with the page.
  for (const i of [0, 1]) {
    expect(r.before[i]).toBeCloseTo(-320, 0);
    expect(r.during[i]).toBeCloseTo(-420, 0);
  }
  // The next repaint leaves them there (the viewport is still inside
  // them) with the same rules: nothing to restyle or repaint.
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({
    top: document.querySelector('[data-penumbra-layer="night"]')?.getBoundingClientRect().top,
    rules: document.querySelector("style[data-penumbra-night]")?.textContent,
  }));
  expect(after.top).toBeCloseTo(-420, 0);
  expect(after.rules).toBe(r.rules);
});

// Roadmap 20.2: a coloured lamp tints the page in the fallback too, where
// its pool lands, as the GPU's hue veil does. The tutorial's warm 3200 K
// lamp: blue minus red on the page under it, CSS within 6 of the GPU's.
// Before 20.2 the fallback's page kept its own cool hue (b − r +6.7 against
// the GPU's −6.3; after, −7).
test("a warm lamp warms the fallback's page as it does the GPU's", async ({ page }) => {
  const warmth = async (path: string) => {
    await waitForScene(page, path);
    await page.waitForTimeout(800);
    const s = await samplePixels(page, [POOL, [744, 120], [700, 140]]);
    return s.reduce((sum, [r, , b]) => sum + b - r, 0) / s.length;
  };
  const unlit = await warmth("/tutorial.html?step=5&sun=1&lamp=0");
  const gpu = await warmth("/tutorial.html?step=5&sun=1");
  const css = await warmth("/tutorial.html?step=5&sun=1&renderer=css");
  test
    .info()
    .annotations.push({ type: "b-r", description: `gpu ${gpu} css ${css} unlit ${unlit}` });
  expect(gpu - unlit).toBeLessThan(-8); // the premise: the lamp warms the GPU's page there
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(6);
});

// Roadmap 21.2: a coloured sun warms the whole page on the GPU (its hue veil
// with E = 1 wherever it isn't shadowed); before 21.2 the fallback drew
// lamps' tints only, so a setting sun left its page the page's own colour.
// Open page in the lab under sunAt(17.5) (late afternoon: 18.5, as first
// planned, is after sunset and gives the cool moon), light theme, no haze.
test("a setting sun warms the fallback's page as it does the GPU's", async ({ page }) => {
  const OPEN: [number, number][] = [
    [40, 700],
    [640, 760],
    [1240, 700],
    [1240, 300],
  ];
  const warmth = async (path: string) => {
    await waitForScene(page, path);
    await page.waitForTimeout(800);
    const s = await samplePixels(page, OPEN);
    return s.reduce((sum, [r, , b]) => sum + b - r, 0) / s.length;
  };
  const noon = await warmth("/lab.html?light=time&time=12.5&haze=0&theme=light");
  const gpu = await warmth("/lab.html?light=time&time=17.5&haze=0&theme=light");
  const css = await warmth("/lab.html?light=time&time=17.5&haze=0&theme=light&renderer=css");
  test.info().annotations.push({ type: "b-r", description: `gpu ${gpu} css ${css} noon ${noon}` });
  expect(gpu - noon).toBeLessThan(-8); // the premise: the setting sun warms the GPU's page
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(6);
});

// Roadmap 22.2: on the GPU the hue veil goes with the light, so where a card
// blocks a warm lamp its shadow is neutral (the warm lamp shadows it as a
// white one would). Before 22.2 the fallback's veil covered the shadow too.
// Lab candle (low, warm, hard shadows; no flicker or haze), light theme;
// three points in the tall card's shadow (up-left of it, off the card).
// Each renderer's warm − white shift of b − r there, so the two renderers'
// different shadow colours don't count, only the tint.
test("a warm lamp's shadows stay neutral in the fallback as on the GPU", async ({ page }) => {
  const SHADOW: [number, number][] = [
    [120, 200],
    [200, 150],
    [300, 140],
  ];
  const OPEN: [number, number] = [450, 330];
  const read = async (q: string) => {
    await waitForScene(page, `/lab.html?light=candle&flicker=0&haze=0&theme=light${q}`);
    await page.waitForTimeout(800);
    const s = await samplePixels(page, [...SHADOW, OPEN]);
    const br = s.map(([r, , b]) => b - r);
    return { shadow: ((br[0] ?? 0) + (br[1] ?? 0) + (br[2] ?? 0)) / 3, open: br[3] ?? 0 };
  };
  const gpuWarm = await read("");
  const gpuWhite = await read("&color=%23ffffff");
  const cssWarm = await read("&renderer=css");
  const cssWhite = await read("&renderer=css&color=%23ffffff");
  const gpu = gpuWarm.shadow - gpuWhite.shadow;
  const css = cssWarm.shadow - cssWhite.shadow;
  test.info().annotations.push({
    type: "shadow b-r shift",
    description: `gpu ${gpu.toFixed(1)} css ${css.toFixed(1)}; open gpu ${gpuWarm.open - gpuWhite.open} css ${cssWarm.open - cssWhite.open}`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  // The premise: the lamp warms the open page on both.
  expect(gpuWarm.open - gpuWhite.open).toBeLessThan(-8);
  expect(cssWarm.open - cssWhite.open).toBeLessThan(-8);
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(4);
});

// Roadmap 23.1: on a dark page the fallback's pool layer leaves each raised
// element's box unlit (19.1), and those holes were square: outside a rounded
// card's corner a dark notch of unlit page showed. The lab candle, dark
// theme: 2 px outside the tall card's top-right corner along its diagonal,
// against the page just right of the card at the same height. Before 23.1:
// 14 darker; after: within 1.
test("the fallback's dark-page pool holes follow rounded corners", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=candle&flicker=0&haze=0&theme=dark&renderer=css");
  await page.waitForTimeout(800);
  const card = await page.locator(".card.tall").boundingBox();
  if (!card) throw new Error("no tall card");
  const radius = 18;
  const d = (radius + 2) * Math.SQRT1_2;
  const right = card.x + card.width;
  const corner: [number, number] = [
    Math.round(right - radius + d),
    Math.round(card.y + radius - d),
  ];
  const beside: [number, number] = [Math.round(right + 4), corner[1]];
  const [notch, open] = (await samplePixels(page, [corner, beside])).map(luma);
  test.info().annotations.push({ type: "luma", description: `corner ${notch} beside ${open}` });
  expect(Math.abs((open ?? 0) - (notch ?? 0))).toBeLessThan(4);
});

// Roadmap 23.2: a coloured sun's shadows stay neutral in the fallback, as on
// the GPU (where the hue veil goes with the light). The lab's late sun
// (sunAt(17.5), light theme) throws the tall card's shadow ~300 px left;
// warm − white shift of b − r there (?color= whitens the sun), CSS within 4
// of the GPU's. Before 23.2 the fallback's flat sun veil covered it: CSS
// −18 against the GPU's −7.
test("a setting sun's shadows stay neutral in the fallback as on the GPU", async ({ page }) => {
  const SHADOW: [number, number][] = [
    [20, 300],
    [20, 340],
    [50, 340],
    [20, 380],
    [50, 300],
  ];
  const OPEN: [number, number] = [1240, 300];
  const read = async (q: string) => {
    await waitForScene(page, `/lab.html?light=time&time=17.5&haze=0&theme=light${q}`);
    await page.waitForTimeout(800);
    const s = await samplePixels(page, [...SHADOW, OPEN]);
    const br = s.map(([r, , b]) => b - r);
    const shadow = br.slice(0, SHADOW.length).reduce((a, v) => a + v, 0) / SHADOW.length;
    return { shadow, open: br[SHADOW.length] ?? 0 };
  };
  const gpuWarm = await read("");
  const gpuWhite = await read("&color=%23ffffff");
  const cssWarm = await read("&renderer=css");
  const cssWhite = await read("&renderer=css&color=%23ffffff");
  const gpu = gpuWarm.shadow - gpuWhite.shadow;
  const css = cssWarm.shadow - cssWhite.shadow;
  test.info().annotations.push({
    type: "shadow b-r shift",
    description: `gpu ${gpu.toFixed(1)} css ${css.toFixed(1)}; open gpu ${gpuWarm.open - gpuWhite.open} css ${cssWarm.open - cssWhite.open}`,
  });
  // The premise: the sun warms the open page on both, less in the shadow on the GPU.
  expect(gpuWarm.open - gpuWhite.open).toBeLessThan(-8);
  expect(cssWarm.open - cssWhite.open).toBeLessThan(-8);
  expect(gpu).toBeGreaterThan(gpuWarm.open - gpuWhite.open + 4);
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(4);
});

// Roadmap 24.1: on the GPU coloured glass filters the light it lets through
// (stained glass), so the red glass card's shadow is red; the fallback drew
// it grey. The lab lamp, light theme: the hue (r − b) in the red glass's
// shadow, below and right of the card, away from the lamp. Before 24.1:
// GPU ~63, CSS ~2; after: within 8.
test("coloured glass casts a coloured shadow in the fallback as on the GPU", async ({ page }) => {
  const read = async (q: string) => {
    await waitForScene(page, `/lab.html?light=lamp&flicker=0&haze=0&theme=light${q}`);
    await page.waitForTimeout(800);
    const card = await box(page, ".glass.red");
    // Just below the card's bottom edge, and just past its right edge.
    const points: [number, number][] = [
      [card.cx, card.bottom + 18],
      [card.x + card.width * 0.3, card.bottom + 18],
      [card.right + 8, card.bottom - 16],
    ];
    const s = await samplePixels(page, points);
    return s.reduce((sum, [r, , b]) => sum + r - b, 0) / s.length;
  };
  const gpu = await read("");
  const css = await read("&renderer=css");
  test.info().annotations.push({
    type: "red glass shadow r-b",
    description: `gpu ${gpu.toFixed(1)} css ${css.toFixed(1)}`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  expect(gpu).toBeGreaterThan(30); // the premise: a red shadow on the GPU
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(8);
});

// Roadmap 25.2: data-transmission sets an element's own light-through on
// the GPU (opacityOf); the fallback read only its material's. The lab's red
// glass set to 0.2 casts a near-opaque shadow on the GPU, and in CSS (before)
// the material's light one (0.65 through).
test("data-transmission sets a glass element's shadow in the fallback too", async ({ page }) => {
  const read = async (q: string) => {
    await waitForScene(page, `/lab.html?light=lamp&flicker=0&haze=0&theme=light${q}`);
    await page.evaluate(() => {
      document.querySelector<HTMLElement>(".glass.red")?.setAttribute("data-transmission", "0.2");
    });
    await page.waitForTimeout(1200);
    const card = await box(page, ".glass.red");
    const points: [number, number][] = [
      [card.cx, card.bottom + 18],
      [card.x + card.width * 0.3, card.bottom + 18],
      [card.right + 8, card.bottom - 16],
    ];
    const s = await samplePixels(page, points);
    return s.reduce((sum, [r, g, b]) => sum + 0.2126 * r + 0.7152 * g + 0.0722 * b, 0) / s.length;
  };
  const gpu = await read("");
  const css = await read("&renderer=css");
  test.info().annotations.push({
    type: "red glass at 0.2 shadow luma",
    description: `gpu ${gpu.toFixed(1)} css ${css.toFixed(1)}`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  expect(Math.abs(css - gpu)).toBeLessThanOrEqual(10);
});

// Roadmap 26.1: a light fixed to the viewport has its pool in a fixed part
// of the layers. Between a scroll and the next repaint the layer moves with
// the page and the pool stays under the pointer; and the page is as bright
// as the GPU draws it, before and after scrolling, in daylight.
test("the cursor's pool stays with the viewport while its layer scrolls", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=cursor&haze=0&renderer=css");
  await page.mouse.move(640, 560);
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
  });
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const layer = document.querySelector('[data-penumbra-layer="pool"]');
    const tops = () => [layer, layer?.firstElementChild].map((e) => e?.getBoundingClientRect().top);
    const before = tops();
    window.scrollBy(0, 100);
    return { before, during: tops() };
  });
  expect(r.during[0]).toBe((r.before[0] ?? 0) - 100);
  expect(r.before[1]).toBe(-48); // the fixed part, LAYER_MARGIN past the edge
  expect(r.during[1]).toBe(-48);
});

test("the cursor's pool is as bright as on the GPU after scrolling", async ({ page }) => {
  const lumas = async (renderer: string) => {
    await waitForScene(page, `/lab.html?light=cursor&haze=0&theme=light${renderer}`);
    await page.evaluate(() => {
      document.body.style.minHeight = "3000px";
      window.scrollTo(0, 150);
    });
    await page.mouse.move(600, 620);
    await page.mouse.move(640, 620);
    await page.waitForTimeout(renderer ? 600 : 4000);
    // Bare page: beside the pointer, and the bottom corners.
    return (
      await samplePixels(page, [
        [640, 600],
        [20, 700],
        [1240, 700],
      ])
    ).map(luma);
  };
  const css = await lumas("&renderer=css");
  const gpu = await lumas("");
  console.log(`cursor pool luma css ${css.map(Math.round)} gpu ${gpu.map(Math.round)}`);
  css.forEach((v, i) => {
    expect(Math.abs(v - (gpu[i] ?? 0))).toBeLessThanOrEqual(10);
  });
  expect((css[0] ?? 0) - (css[2] ?? 0)).toBeGreaterThan(4);
});

test("a spotlight without WebGPU falls where it does with it, and the page beside it is in its shade", async ({
  page,
}) => {
  // Roadmap 93.1: by day it left no trace but the shadows of cards.
  const points = Array.from({ length: 24 * 14 }, (_, i): [number, number] => [
    30 + 52 * (i % 24),
    30 + 52 * Math.floor(i / 24),
  ]);
  const read = async (renderer: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = "";
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        {
          type: "spot",
          x: 150,
          y: -40,
          height: 420,
          target: { x: 620, y: 330 },
          cone: 24,
          strength: 0.7,
        },
      ]);
    });
    const at = async () =>
      (await samplePixels(page, points)).map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
    const spread = async () => {
      const l = await at();
      return Math.max(...l) - Math.min(...l);
    };
    await expect.poll(spread, { timeout: 30_000 }).toBeGreaterThan(80);
    await page.waitForTimeout(500);
    return at();
  };
  const gpu = await read("webgpu");
  const css = await read("css");
  const middle = (l: number[]) => (Math.max(...l) + Math.min(...l)) / 2;
  const [a, b] = [middle(gpu), middle(css)];
  const wrong = gpu.filter((v, i) => v > a !== (css[i] ?? 0) > b).length;
  test.info().annotations.push({ type: "wrong", description: `${wrong} of ${gpu.length}` });
  // Lit and unlit in the same places, but for a few on the soft edge.
  expect(wrong).toBeLessThan(gpu.length * 0.05);
  expect(Math.abs(a - b)).toBeLessThan(25);
});

test("on a dark page a spotlight's cone shows without WebGPU as well", async ({ page }) => {
  // Roadmap 93.4: the fallback only added light there, and shaded nothing.
  for (const renderer of ["webgpu", "css"]) {
    await waitForScene(page, `/lab.html?light=sun&theme=dark&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<div data-depth="8" style="position:absolute;left:60px;top:420px;width:900px;height:120px;background:#50545e"></div>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        { type: "ambient", strength: 0.2 },
        {
          type: "spot",
          x: 520,
          y: 200,
          height: 420,
          target: { x: 520, y: 480 },
          cone: 18,
          strength: 0.8,
        },
      ]);
    });
    // On the card: in the cone, and out of it at both ends.
    const read = async () =>
      (
        await samplePixels(page, [
          [520, 480],
          [90, 480],
          [930, 480],
        ])
      ).map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
    const edge = async () => {
      const [aim = 0, left = 0] = await read();
      return aim - left;
    };
    await expect.poll(edge, { timeout: 30_000, message: renderer }).toBeGreaterThan(12);
    const [aim = 0, left = 0, right = 0] = await read();
    expect(Math.abs(left - right)).toBeLessThan(6);
    expect(left).toBeGreaterThan(aim * 0.5); // a shadow keeps what text needs
  }
});

// The light's colour is cut out where a shadow falls: for a word in the shape of
// its box, a dark rectangle behind the letters.
test("a coloured lamp lights the page behind a word", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 600 });
  const behind = async (shape: string) => {
    await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0&renderer=css");
    await page.evaluate((shape) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<h2 ${shape} style="position:absolute;left:300px;top:200px;width:300px;height:150px;margin:0;font-size:30px">Hi</h2>`;
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: object[]): void; setNight(n: number): void };
      };
      const lamp = { type: "point", x: 450, y: 120, height: 90, radius: 420, color: "#3a9bff" };
      penumbra.setLights([lamp]);
      penumbra.setNight(0.7);
    }, shape);
    await page.waitForTimeout(400);
    return (await samplePixels(page, [
      [450, 330],
      [450, 365],
    ])) as Rgb[];
  };
  const none = await behind("");
  const word = await behind('data-depth="10" data-depth-shape="text"');
  for (const [i, colour] of word.entries())
    colour.forEach((v, c) => {
      expect(Math.abs(v - (none[i]?.[c] ?? 0))).toBeLessThan(4);
    });
});
