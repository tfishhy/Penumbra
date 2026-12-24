import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 110.1: shadows by day are where a light is missing, in both renderers.
const PAGE = `<style>body { margin: 0; background: #f2efe9 }
    div { position: absolute; box-sizing: border-box; border-radius: 14px; background: #fff }</style>
  <div data-depth="12" style="left:60px;top:240px;width:800px;height:180px"></div>`;

async function open(page: Page, css: boolean, lights: object | object[], body = PAGE) {
  await waitForScene(page, `/lab.html?light=lamp&theme=light&haze=0${css ? "&renderer=css" : ""}`);
  await page.evaluate(
    ([body, lights]) => {
      document.documentElement.style.cssText = "";
      document.body.innerHTML = body;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    },
    [body, [lights].flat()] as const,
  );
  await page.mouse.move(440, 300);
  await page.mouse.move(460, 330);
  if (css) await page.waitForTimeout(1200);
  else await quiet(page);
}
const CUT = `<style>body { margin: 0; background: #f2efe9 }</style>
  <div data-depth="14" style="position:absolute;left:380px;top:360px;width:160px;height:90px;background:#e0a030;clip-path:polygon(0 0,100% 0,100% 100%,0 100%)"></div>
  <div data-depth="14" style="position:absolute;left:60px;top:360px;width:160px;height:90px;background:#e0a030;clip-path:polygon(0 0,100% 0,100% 100%,0 100%)"></div>`;
const grey = ([r = 0, g = 0, b = 0]: readonly number[] = []) => (r + g + b) / 3;

for (const css of [false, true]) {
  const by = css ? " without WebGPU" : "";
  test(`a card half in a spotlight has its shadow in the light only${by}`, async ({ page }) => {
    await open(page, css, {
      ...{ type: "spot", x: 460, y: -60, height: 260, target: { x: 460, y: 330 } },
      ...{ cone: 24, strength: 0.5, intensity: 1.4 },
    });
    const [lit, inside, beside, shade] = (
      await samplePixels(page, [
        [460, 470], // in the cone, past the shadow
        [460, 427], // the shadow in it
        [130, 427], // under the card's edge, out of the cone
        [30, 520], // the page out there
      ])
    ).map(grey);
    test.info().annotations.push({
      type: "lit, shadow, shadow beside the cone, page beside it",
      description: [lit, inside, beside, shade].join(" | "),
    });
    expect((lit ?? 0) - (inside ?? 0)).toBeGreaterThan(60);
    // (It was 45 darker without WebGPU, a second shadow where no light was left to miss.)
    expect(Math.abs((beside ?? 0) - (shade ?? 0))).toBeLessThan(8);
    expect(Math.abs((inside ?? 0) - (shade ?? 0))).toBeLessThan(20);
  });

  test(`the cursor's light throws no shadow where it ends${by}`, async ({ page }) => {
    await open(page, css, {
      ...{ type: "cursor", height: 160, radius: 340, strength: 0.5, intensity: 1.2 },
    });
    // The card's far end is 400 px from the pointer, 60 px beyond the light.
    const [end, off, near, below] = (
      await samplePixels(page, [
        [864, 330],
        [890, 330],
        [460, 424],
        [460, 470],
      ])
    ).map(grey);
    test.info().annotations.push({
      type: "at the far end, off it; under the pointer, below",
      description: [end, off, near, below].join(" | "),
    });
    expect((off ?? 0) - (end ?? 0)).toBeLessThan(css ? 26 : 6);
    expect((below ?? 0) - (near ?? 0)).toBeGreaterThan(8);
  });

  test(`a tube's shadow is as dark at its end as at the card${by}`, async ({ page }) => {
    await open(page, css, {
      ...{ type: "tube", x1: 80, y1: 200, x2: 840, y2: 200, height: 110, size: 8 },
      ...{ strength: 0.4, color: "#fff" },
    });
    const [near, far, off] = (
      await samplePixels(page, [
        [460, 424],
        [460, 438],
        [460, 460],
      ])
    ).map(grey);
    test.info().annotations.push({
      type: "at the card, at its end, off it",
      description: [near, far, off].join(" | "),
    });
    expect((off ?? 0) - (far ?? 0)).toBeGreaterThan(50);
    expect(Math.abs((far ?? 0) - (near ?? 0))).toBeLessThan(10);
  });

  test(`a cut-out has a shadow by the cursor and by a tube${by}`, async ({ page }) => {
    const under: [number, number][] = [
      [460, 455],
      [460, 520],
    ];
    const got: number[] = [];
    for (const light of [
      { type: "cursor", height: 120, radius: 0, strength: 0.5, size: 10 },
      { type: "tube", x1: 300, y1: 260, x2: 620, y2: 260, height: 110, size: 8, strength: 0.5 },
    ]) {
      await open(page, css, light, CUT);
      const [shadow, off] = (await samplePixels(page, under)).map(grey);
      got.push((off ?? 0) - (shadow ?? 0));
    }
    test.info().annotations.push({ type: "darker by: cursor, tube", description: got.join(" | ") });
    // (Without WebGPU only lamps with a place of their own gave it one.)
    for (const darker of got) expect(darker).toBeGreaterThan(50);
  });

  test(`a cut-out beside a spotlight has no shadow${by}`, async ({ page }) => {
    const spot = {
      ...{ type: "spot", x: 460, y: -60, height: 260, target: { x: 460, y: 400 } },
      ...{ cone: 14, strength: 0.5, intensity: 1.4 },
    };
    await open(page, css, spot, CUT);
    const [inside, lit, beside, shade] = (
      await samplePixels(page, [
        [460, 460], // under the one in its light
        [460, 510],
        [140, 460], // and under the one beside it
        [140, 540],
      ])
    ).map(grey);
    test.info().annotations.push({
      type: "shadow, lit; beside: shadow, page",
      description: [inside, lit, beside, shade].join(" | "),
    });
    expect((lit ?? 0) - (inside ?? 0)).toBeGreaterThan(60);
    expect(Math.abs((beside ?? 0) - (shade ?? 0))).toBeLessThan(8);
  });

  test(`a second light fills the shadow of the first${by}`, async ({ page }) => {
    // (Both of strength 0.5: w = 1 each, so a third of the light is missing, not a half.)
    const lamp = (x: number) => ({
      ...{ type: "point", x, y: 120, height: 220, size: 10 },
      ...{ radius: 0, strength: 0.5, intensity: 1 },
    });
    const body = PAGE.replace("width:800px", "width:200px").replace("left:60px", "left:360px");
    await open(page, css, [lamp(160), lamp(760)], body);
    const [one, open_] = (
      await samplePixels(page, [
        [565, 330], // to the right: the left lamp's shadow, and the right one shines there
        [640, 330],
      ])
    ).map(grey);
    const missing = 1 - (one ?? 0) / (open_ || 1);
    test.info().annotations.push({ type: "missing", description: `${missing}` });
    expect(missing).toBeGreaterThan(0.25);
    expect(missing).toBeLessThan(0.4);
  });
}

for (const css of [false, true])
  test(`what stands in hazy light leaves a shaft behind it${css ? " without WebGPU" : ""}`, async ({
    page,
  }) => {
    // On black only the air shows: no shadow, no pool.
    const body = `<style>body { margin: 0; background: #000 }
        div { position: absolute; width: 160px; height: 90px; background: #000 }</style>
      <div data-depth="40" style="left:200px;top:300px"></div>`;
    const lamp = { type: "point", x: 460, y: 120, height: 260, size: 10, radius: 0 };
    await open(page, css, { ...lamp, strength: 0.5, haze: 1, color: "#ffffff" }, body);
    const [behind, open_] = (
      await samplePixels(page, [
        [130, 455], // past its shadow, in line with the lamp and it
        [790, 455], // as far to the other side
      ])
    ).map(grey);
    const left = (behind ?? 0) / (open_ || 1);
    test.info().annotations.push({ type: "of the air's light", description: `${left}` });
    expect(open_).toBeGreaterThan(20);
    expect(left).toBeLessThan(0.85);
    expect(left).toBeGreaterThan(0.4);
  });

for (const night of [0, 1])
  test(`shadows end with the light under a header that stays, and none is on it${night ? ", by night" : ""}`, async ({
    page,
  }) => {
    const body = `<style>body { margin: 0; height: 2400px; background: #f2efe9 }
        header { position: sticky; top: 0; z-index: 5; height: 90px; background: #fff }
        div { position: absolute; width: 700px; height: 200px; border-radius: 14px; background: #fff }</style>
      <header></header>
      <div data-depth="14" style="left:100px;top:260px"></div>
      <div data-depth="14" style="left:100px;top:620px"></div>`;
    const spot = { type: "spot", x: 450, y: 60, height: 300, target: { x: 450, y: 560 } };
    await open(page, true, { ...spot, cone: 22, strength: 0.5, intensity: 1.4 }, body);
    await page.evaluate((n) => {
      (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(n);
      scrollTo(0, 410); // the first card's lower edge, and its shadow, are under the header
    }, night);
    await page.waitForTimeout(900);
    const [edge, face, inside, lit, beside, shade, end] = (
      await samplePixels(page, [
        [450, 56], // on the header, over the shadow, and over the card
        [450, 40],
        [450, 426], // the second card's shadow in the cone, and past it
        [450, 480],
        [130, 426], // and out of the cone
        [40, 480],
        [1200, 40], // the header where the light doesn't reach
      ])
    ).map(grey);
    expect(Math.abs((end ?? 0) - (shade ?? 0))).toBeLessThan(20);
    test.info().annotations.push({
      type: "header: over the shadow, the card; shadow, lit; beside: shadow, page",
      description: [edge, face, inside, lit, beside, shade].join(" | "),
    });
    expect(Math.abs((edge ?? 0) - (face ?? 0))).toBeLessThan(8);
    expect((lit ?? 0) - (inside ?? 0)).toBeGreaterThan(night ? 15 : 60);
    expect(Math.abs((beside ?? 0) - (shade ?? 0))).toBeLessThan(8);
  });

test("beside a spotlight it gets as dark towards the evening as with WebGPU", async ({ page }) => {
  const spot = { type: "spot", x: 460, y: -60, height: 260, target: { x: 460, y: 330 } };
  const got: number[] = [];
  for (const css of [false, true]) {
    await open(page, css, { ...spot, cone: 24, strength: 0.5, intensity: 1.4 });
    await page.evaluate(() =>
      (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(0.4),
    );
    if (css) await page.waitForTimeout(900);
    else await quiet(page);
    got.push(...(await samplePixels(page, [[30, 520]])).map(grey));
  }
  test.info().annotations.push({ type: "with, without", description: got.join(" | ") });
  expect(Math.abs((got[0] ?? 0) - (got[1] ?? 0))).toBeLessThan(10);
});

for (const [theme, page_] of [
  ["light", "#f2efe9"],
  ["dark", "#15171c"],
])
  test(`a card in one of three spotlights misses the other two, ${theme}`, async ({ page }) => {
    const spot = (x: number) => ({
      ...{ type: "spot", x, y: -60, height: 300, target: { x, y: 330 } },
      ...{ cone: 18, strength: 0.4, intensity: 1, radius: 0 },
    });
    const card = theme === "dark" ? "#5a5d65" : "#fff";
    const body = `<style>body { margin: 0; background: ${page_} }</style>
      <div data-depth="6" style="position:absolute;left:100px;top:200px;width:1080px;height:300px;background:${card}"></div>`;
    const got: number[][] = [];
    for (const css of [false, true]) {
      await open(page, css, [spot(200), spot(640), spot(1080)], body);
      const points: [number, number][] = [
        [200, 330], // in one
        [420, 215], // in none
      ];
      got.push((await samplePixels(page, points)).map(grey));
    }
    const [gpu = [], css = []] = got;
    test.info().annotations.push({
      type: "with, without WebGPU: in one, none",
      description: got.join(" | "),
    });
    for (const i of [0, 1]) expect(Math.abs((gpu[i] ?? 0) - (css[i] ?? 0))).toBeLessThan(5);
  });

test("shadows in a layer are where the light is, and under what stands higher", async ({
  page,
}) => {
  const box = (more: string, inner = "") =>
    `<div style="position:absolute;background:#fff;${more}"${inner}></div>`;
  const lamp = { type: "point", y: 300, height: 160, size: 8, strength: 0.5, intensity: 1 };
  const at = async (points: [number, number][]) => (await samplePixels(page, points)).map(grey);

  // A card that is turned: the lamp to its left throws its shadow to the right.
  const turned = box(
    "left:400px;top:250px;width:300px;height:100px;rotate:90deg",
    ' data-depth="14"',
  );
  await open(page, true, { ...lamp, x: 330, radius: 450 }, turned);
  const [toward, away] = await at([
    [496, 300],
    [605, 300],
  ]);
  expect((toward ?? 0) - (away ?? 0)).toBeGreaterThan(20);

  // One that stays with the screen keeps its shadow when the page scrolls.
  const fixed = `<div style="height:2400px"></div>${box("position:fixed;left:200px;top:260px;width:500px;height:120px", ' data-depth="14"')}`;
  await open(page, true, { ...lamp, x: 450, y: 420, radius: 700 }, fixed);
  await page.evaluate(() => scrollTo(0, 200));
  await page.waitForTimeout(500);
  const [above, page_] = await at([
    [450, 254],
    [450, 60],
  ]);
  expect((page_ ?? 0) - (above ?? 0)).toBeGreaterThan(40);

  // What is higher, and cut out or a dialog, isn't in the shadow of what is under it.
  const pile =
    box("left:100px;top:200px;width:700px;height:200px", ' data-depth="30"') +
    box("left:200px;top:370px;width:120px;height:120px;clip-path:circle(50%)", ' data-depth="40"') +
    '<dialog open data-depth="50" style="position:absolute;margin:0;left:500px;top:380px;width:120px;height:90px;border:0;background:#fff"></dialog>';
  await open(page, true, { ...lamp, x: 450, y: 250, height: 200, radius: 700 }, pile);
  const [shade, circle, dialog, corner, beside] = await at([
    [420, 408],
    [260, 412],
    [560, 412],
    [204, 403], // in the cut-out's box, out of its circle: as next to that box
    [194, 403],
  ]);
  // (No lighter: a sheet as large as its box took the shadow off there. Its own may darken it.)
  expect((corner ?? 0) - (beside ?? 0)).toBeLessThan(6);
  test.info().annotations.push({ type: "corner, beside", description: `${corner} | ${beside}` });
  test.info().annotations.push({
    type: "turned: near, far; fixed: over it, page; shadow, cut-out, dialog",
    description: [toward, away, above, page_, shade, circle, dialog].join(" | "),
  });
  expect(shade).toBeLessThan(190);
  expect(circle).toBeGreaterThan(235);
  expect(dialog).toBeGreaterThan(235);
});

test("what shines isn't in the shade beside two spotlights, and a lamp that is out casts none", async ({
  page,
}) => {
  const spot = (x: number, intensity = 1.4) => ({
    ...{ type: "spot", x, y: -60, height: 260, target: { x, y: 200 }, cone: 14, radius: 0 },
    ...{ strength: 0.5, intensity },
  });
  const body = `<style>body { margin: 0; background: #f2efe9 }</style>
    <div data-depth="8" data-material="emissive" style="position:absolute;left:560px;top:460px;width:120px;height:80px;background:#ff7a3d"></div>`;
  const points: [number, number][] = [
    [620, 500],
    [620, 320],
  ];
  await open(page, true, [spot(200), spot(1040)], body);
  const [shines, two] = (await samplePixels(page, points)).map(grey);
  expect(shines).toBeGreaterThan(140); // (255 + 122 + 61) / 3 = 146
  await open(page, true, [spot(200), spot(1040, 0)], body);
  const [, out] = (await samplePixels(page, points)).map(grey);
  test.info().annotations.push({
    type: "emissive; page beside two, beside one and one that is out",
    description: [shines, two, out].join(" | "),
  });
  // (The shade was drawn twice there, once for each way to count them.)
  expect(Math.abs((two ?? 0) - (out ?? 0))).toBeLessThan(12);
});

test("a low sun's shadows are on the page, not on the next card", async ({ page }) => {
  const card = (x: number) =>
    `<div data-depth="14" style="position:absolute;left:${x}px;top:240px;width:220px;height:160px;border-radius:12px;background:#fff"></div>`;
  const sun = { type: "directional", angle: 270, elevation: 18, softness: 0.2, strength: 0.5 };
  await open(
    page,
    true,
    sun,
    `<style>body { margin: 0; background: #f2efe9 }</style>${card(200)}${card(440)}`,
  );
  const [face, gap, page_] = (
    await samplePixels(page, [
      [405, 320], // the left card, where the shadow of the right one would reach
      [430, 320],
      [320, 520],
    ])
  ).map(grey);
  test
    .info()
    .annotations.push({ type: "card, gap, page", description: `${face} | ${gap} | ${page_}` });
  expect(face).toBeGreaterThan(245);
  expect((page_ ?? 0) - (gap ?? 0)).toBeGreaterThan(70);
});

test("a card that a script fixes to the screen takes its shadow along", async ({ page }) => {
  const lamp = { type: "point", x: 450, y: 420, height: 160, size: 8, radius: 700 };
  const body = `<style>.held { position: fixed !important }</style><div style="height:2400px"></div>
    <div id="card" data-depth="14" style="position:absolute;left:200px;top:260px;width:500px;height:120px;background:#fff"></div>`;
  await open(page, true, { ...lamp, strength: 0.5, intensity: 1 }, body);
  await page.locator("#card").evaluate((el) => el.classList.add("held"));
  await page.waitForTimeout(500);
  await page.evaluate(() => scrollTo(0, 200));
  await page.waitForTimeout(500);
  const [over, far] = (
    await samplePixels(page, [
      [450, 254],
      [450, 60],
    ])
  ).map(grey);
  test.info().annotations.push({ type: "over it, page", description: `${over} | ${far}` });
  expect((far ?? 0) - (over ?? 0)).toBeGreaterThan(40);
});

test("a lamp under its own pattern still casts shadows", async ({ page }) => {
  const lamp = { type: "point", x: 460, y: 150, height: 200, size: 8, radius: 0, strength: 0.5 };
  await open(page, true, { ...lamp, pattern: { shape: "blinds", distance: 400 } });
  const [shadow, off] = (
    await samplePixels(page, [
      [460, 424],
      [460, 480],
    ])
  ).map(grey);
  expect((off ?? 0) - (shadow ?? 0)).toBeGreaterThan(50);
});
