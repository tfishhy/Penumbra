import { expect, test } from "@playwright/test";
import { advance, box, type Rgb, samplePixels, waitForScene, waitForStillScene } from "./pixels.ts";

// Roadmap Phase 2: types of light, in the light lab (lab.html, 1280×800).
// The Tall card spans x 154..413, y 159..292 and stands 48 px up.

test.use({ viewport: { width: 1280, height: 800 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function sample(
  page: import("@playwright/test").Page,
  path: string,
  points: [number, number][],
) {
  await waitForScene(page, path);
  await page.waitForTimeout(800);
  return (await samplePixels(page, points)).map(luma);
}

// Width of an edge in a profile that rises from dark to light: px from 20%
// to 80% of the way from its darkest to its brightest.
function edgeWidth(profile: number[]) {
  const lo = Math.min(...profile);
  const hi = Math.max(...profile);
  const from = profile.findIndex((v) => v >= lo + 0.2 * (hi - lo));
  const to = profile.findIndex((v) => v >= lo + 0.8 * (hi - lo));
  return to - from;
}

test("overhead bar: shadows fall straight down, and the light fades down the page", async ({
  page,
}) => {
  const [above, below, belowLeft, belowRight, left, right] = await sample(
    page,
    "/lab.html?light=overhead&haze=0&theme=light",
    [
      [280, 145],
      [280, 310],
      [170, 310],
      [395, 310],
      [140, 225],
      [425, 225],
    ],
  );
  test.info().annotations.push({
    type: "overhead",
    description: `above ${above?.toFixed(0)} below ${below?.toFixed(0)} (left ${belowLeft?.toFixed(0)}, right ${belowRight?.toFixed(0)}), sides ${left?.toFixed(0)}/${right?.toFixed(0)}`,
  });
  // The shadow is under the card, not above or beside it...
  expect((above ?? 0) - (below ?? 0)).toBeGreaterThan(60);
  expect(Math.abs((left ?? 0) - (right ?? 0))).toBeLessThan(8);
  // ...and straight down: its left and right halves match (no sideways slide).
  expect(Math.abs((belowLeft ?? 0) - (belowRight ?? 0))).toBeLessThan(8);

  // In haze the bar's light is visible, brightest near the top of the page.
  const [top, bottom] = await sample(page, "/lab.html?light=overhead&haze=0.6&theme=dark", [
    [1200, 80],
    [1200, 690],
  ]);
  expect((top ?? 0) - (bottom ?? 0)).toBeGreaterThan(40);
});

test("edge (window) light: long grazing shadows away from its side, on either side", async ({
  page,
}) => {
  // Points level with the Tall card (y 225), 90 px beyond its left and
  // right edges. Light from the left throws the shadow right, and long; a
  // right-edge window (placed from the viewport's width) throws them left.
  const points: [number, number][] = [
    [64, 225],
    [503, 225],
  ];
  const [l0, r0] = await sample(page, "/lab.html?light=edge&side=left&haze=0&theme=light", points);
  // A right-edge window and the Clear card (x 947..1098, y 375..485), the
  // element nearest that edge: 40 px beyond each side.
  const [l1, r1] = await sample(page, "/lab.html?light=edge&side=right&haze=0&theme=light", [
    [907, 430],
    [1138, 430],
  ]);
  test.info().annotations.push({
    type: "edge",
    description: `left light: left ${l0?.toFixed(0)} right ${r0?.toFixed(0)}; right light: left ${l1?.toFixed(0)} right ${r1?.toFixed(0)}`,
  });
  expect((l0 ?? 0) - (r0 ?? 0)).toBeGreaterThan(40); // shadow 90 px out on the right
  expect((r1 ?? 0) - (l1 ?? 0)).toBeGreaterThan(20); // and on the left for a right window
});

test("area (softbox) light: low elements keep crisp shadows, high ones soft (contact hardening)", async ({
  page,
}) => {
  // Profiles out from each card's far edge (away from the softbox): Low
  // (14 px up) to the right of its right edge, Tall (48 px up) to the left
  // of its left edge. Width of the shadow's edge: from 20% to 80% of the way
  // from its darkest to the page.
  const lowLine: [number, number][] = [];
  for (let x = 1056; x < 1200; x++) lowLine.push([x, 160]);
  const tallLine: [number, number][] = [];
  for (let x = 151; x > 10; x--) tallLine.push([x, 225]);
  const all = await sample(page, "/lab.html?light=area&haze=0&theme=light", [
    ...lowLine,
    ...tallLine,
  ]);
  const low = edgeWidth(all.slice(0, lowLine.length));
  const tall = edgeWidth(all.slice(lowLine.length));
  test
    .info()
    .annotations.push({ type: "area", description: `edge width: low ${low} px, tall ${tall} px` });
  expect(low).toBeGreaterThan(2); // soft, not a hard cut
  expect(tall).toBeGreaterThan(low * 2.5); // much softer for the higher element
});

test("spotlight: a pool of light with a soft edge, hard shadows inside it", async ({ page }) => {
  // The lab's spot hangs above the top middle, aimed at (461, 336).
  const pool: [number, number][] = [];
  for (let x = 740; x > 600; x--) pool.push([x, 360]); // out of the pool, inward
  const shadow: [number, number][] = [];
  for (let y = 330; y < 352; y++) shadow.push([300, y]); // out of Tall's shadow, down
  const all = await sample(page, "/lab.html?light=spot&haze=0&theme=light", [
    [461, 336],
    [1180, 700],
    ...pool,
    ...shadow,
  ]);
  const [aim = 0, far = 0] = all;
  const poolEdge = edgeWidth(all.slice(2, 2 + pool.length));
  const shadowEdge = edgeWidth(all.slice(2 + pool.length));
  test.info().annotations.push({
    type: "spot",
    description: `aim ${aim.toFixed(0)}, far ${far.toFixed(0)}; edges: pool ${poolEdge} px, shadow ${shadowEdge} px`,
  });
  expect(aim - far).toBeGreaterThan(80); // a lit pool on a page in the spot's shadow
  expect(poolEdge).toBeGreaterThan(12); // the pool's edge is feathered
  expect(shadowEdge).toBeLessThan(8); // a small lamp: crisp shadows inside it
});

test("neon tube: shadows fall away from it on both sides, and it tints the page", async ({
  page,
}) => {
  // The lab's magenta tube stands at x 640, y 160..680, between the glass
  // cards: Red glass (x 436..586) to its left, Blue glass (x 666..817) right.
  await waitForScene(page, "/lab.html?light=tube&haze=0&theme=light");
  await page.waitForTimeout(800);
  const px = await samplePixels(page, [
    [380, 470], // left of Red glass (away from the tube)
    [615, 470], // between Red glass and the tube
    [645, 530], // between the tube and Blue glass
    [880, 530], // right of Blue glass (away)
    [640, 700], // under the tube
    [40, 700], // far from it
  ]);
  const [redAway = 0, redToward = 0, blueToward = 0, blueAway = 0] = px.map(luma);
  const magenta = ([r, g]: Rgb) => r - g;
  const near = magenta(px[4] ?? [0, 0, 0]);
  const far = magenta(px[5] ?? [0, 0, 0]);
  test.info().annotations.push({
    type: "tube",
    description: `red ${redAway.toFixed(0)}/${redToward.toFixed(0)}, blue ${blueToward.toFixed(0)}/${blueAway.toFixed(0)}, r−g near ${near} far ${far}`,
  });
  expect(redToward - redAway).toBeGreaterThan(30); // Red glass's shadow falls left
  expect(blueToward - blueAway).toBeGreaterThan(30); // Blue glass's falls right
  expect(near - far).toBeGreaterThan(12); // magenta light near the tube
});

test("element as a light: a data-light element tints and shadows its neighbours, not itself", async ({
  page,
}) => {
  // "element" mode: the orange orb (x 230..300, y 545..614, 18 px up) has
  // data-light, with a low chip (10 px up) at x 340..384, y 560..604.
  await waitForScene(page, "/lab.html?light=element&haze=0&theme=light");
  // An opaque light (not emissive: emitters cast no shadow at all), so it
  // would shadow the page around it if it weren't left out of its own light.
  await page.evaluate(() => document.querySelector(".orb")?.removeAttribute("data-material"));
  await page.waitForTimeout(800);
  const points: [number, number][] = [
    [392, 582], // just past the chip, away from the orb
    [305, 580], // the page right beside the orb
  ];
  const on = await samplePixels(page, points);
  await page.evaluate(() => document.querySelector(".orb")?.removeAttribute("data-light"));
  await page.waitForTimeout(800);
  const off = await samplePixels(page, points);
  const [chipOn = 0, chipOff = 0] = [luma(on[0] ?? [0, 0, 0]), luma(off[0] ?? [0, 0, 0])];
  const [besideOn, besideOff] = [on[1] ?? [0, 0, 0], off[1] ?? [0, 0, 0]];
  test.info().annotations.push({
    type: "element",
    description: `past the chip ${chipOn.toFixed(0)} (off ${chipOff.toFixed(0)}); beside the orb ${besideOn} (off ${besideOff})`,
  });
  expect(chipOff - chipOn).toBeGreaterThan(40); // the chip's shadow, cast away from the orb
  const [onR = 0, , onB = 0] = besideOn;
  const [offR = 0, , offB = 0] = besideOff;
  expect(onR).toBeGreaterThanOrEqual(offR - 3); // no shadow of its own
  expect(onR - onB).toBeGreaterThan(offR - offB + 15); // warmer
});

test("light from behind: a data-backlight element glows around its edges, not on its top", async ({
  page,
}) => {
  // "backlight" mode (roadmap 12.1): a magenta light hides under the orb
  // (x 230..300, y 545..614, 18 px up). Dark theme, where light shows.
  await waitForScene(page, "/lab.html?light=backlight&haze=0&theme=dark");
  await page.waitForTimeout(800);
  const points: [number, number][] = [
    [312, 580], // the page just right of the orb
    [265, 520], // the page just above it
    [265, 580], // the orb's own top
    [620, 380], // far away
  ];
  const on = await samplePixels(page, points);
  await page.evaluate(() => document.querySelector(".orb")?.removeAttribute("data-backlight"));
  await page.waitForTimeout(800);
  const off = await samplePixels(page, points);
  const pink = ([r, g, b]: [number, number, number]) => r + b - 2 * g;
  const [right, above, top, far] = points.map((_, i) => ({
    on: on[i] ?? [0, 0, 0],
    off: off[i] ?? [0, 0, 0],
  }));
  test.info().annotations.push({
    type: "backlight",
    description: JSON.stringify({ right, above, top, far }),
  });
  for (const edge of [right, above]) {
    expect(luma(edge?.on ?? [0, 0, 0])).toBeGreaterThan(luma(edge?.off ?? [0, 0, 0]) + 12);
    expect(pink(edge?.on ?? [0, 0, 0])).toBeGreaterThan(pink(edge?.off ?? [0, 0, 0]) + 20);
  }
  expect(Math.abs(luma(top?.on ?? [0, 0, 0]) - luma(top?.off ?? [0, 0, 0]))).toBeLessThan(4);
  expect(Math.abs(luma(far?.on ?? [0, 0, 0]) - luma(far?.off ?? [0, 0, 0]))).toBeLessThan(3);
});

test("media as light: a canvas with data-light shines in what it shows, and follows it", async ({
  page,
}) => {
  // "screen" mode (roadmap 12.2): a 160 × 100 canvas, 12 px up, with a bare
  // data-light. Dark theme. Painted red, then blue without touching the DOM:
  // the page beside it follows within a few samples (250 ms each).
  await waitForScene(page, "/lab.html?light=screen&haze=0&theme=dark&screen=%23ff2020");
  await page.waitForTimeout(1200);
  const b = await box(page, ".screen");
  const points: [number, number][] = [
    [b.right + 14, b.cy],
    [b.cx, b.bottom + 14],
  ];
  const red = await samplePixels(page, points);
  await page.evaluate(() =>
    (window as unknown as { paintScreen(c: string): void }).paintScreen("#2050ff"),
  );
  await page.waitForTimeout(1200);
  const blue = await samplePixels(page, points);
  test.info().annotations.push({ type: "screen", description: JSON.stringify({ red, blue }) });
  for (let i = 0; i < points.length; i++) {
    const [rr = 0, , rb = 0] = red[i] ?? [];
    const [br = 0, , bb = 0] = blue[i] ?? [];
    expect(rr - rb).toBeGreaterThan(25); // lit red by the red picture
    expect(bb - br).toBeGreaterThan(25); // then blue by the blue one
  }
});

test("sky gradient: brighter above, so shadows slide down and undersides darken", async ({
  page,
}) => {
  // Sky only, even (gradient 0) vs brighter above (1). Tall's top is at
  // y 176, its bottom at y 310 (x 283 is its middle).
  const points: [number, number][] = [
    [283, 150], // the page above Tall
    [283, 320], // the page below it
  ];
  for (let y = 304; y < 310; y++) points.push([283, y]); // its bottom bevel
  const even = await sample(page, "/lab.html?light=sky&gradient=0&haze=0&theme=light", points);
  const lit = await sample(page, "/lab.html?light=sky&gradient=1&haze=0&theme=light", points);
  const [aboveEven = 0, belowEven = 0, ...bevelEven] = even;
  const [aboveLit = 0, belowLit = 0, ...bevelLit] = lit;
  const underEven = Math.min(...bevelEven);
  const underLit = Math.min(...bevelLit);
  test.info().annotations.push({
    type: "sky",
    description: `above ${aboveEven.toFixed(0)}→${aboveLit.toFixed(0)}, below ${belowEven.toFixed(0)}→${belowLit.toFixed(0)}, underside ${underEven.toFixed(0)}→${underLit.toFixed(0)}`,
  });
  expect(aboveLit - aboveEven).toBeGreaterThan(5); // less shadow above
  expect(belowEven - belowLit).toBeGreaterThan(6); // more below
  expect(underEven - underLit).toBeGreaterThan(15); // the bottom bevel is shaded
});

test("time of day: shadows sweep from right to down to left, and dusk is warm", async ({
  page,
}) => {
  // sunAt(7), sunAt(12), sunAt(17.5) as the sun, with the sky. Tall spans
  // x 154..413, y 176..310.
  const at = async (time: number) => {
    await waitForScene(page, `/lab.html?light=time&time=${time}&haze=0&theme=light`);
    await page.waitForTimeout(800);
    const px = await samplePixels(page, [
      [100, 280], // left of Tall
      [470, 280], // right of it
      [283, 335], // below it
      [283, 160], // above it
      [1200, 750], // open page
    ]);
    const [left = 0, right = 0, below = 0, above = 0] = px.map(luma);
    const [r = 0, , b = 0] = px[4] ?? [];
    return { left, right, below, above, warmth: r - b };
  };
  const morning = await at(7);
  const noon = await at(12);
  const dusk = await at(17.5);
  test.info().annotations.push({
    type: "time",
    description: JSON.stringify({ morning, noon, dusk }),
  });
  expect(morning.left - morning.right).toBeGreaterThan(30); // falls right
  expect(noon.above - noon.below).toBeGreaterThan(20); // falls down
  expect(Math.abs(noon.left - noon.right)).toBeLessThan(10);
  expect(dusk.right - dusk.left).toBeGreaterThan(12); // falls left
  expect(dusk.warmth - noon.warmth).toBeGreaterThan(8); // orange light
});

test("flicker: a candle's light and shadows waver, and hold still under reduced motion", async ({
  page,
}) => {
  // Up to 12 screenshots: slower than the default 30 s allows under a busy
  // software rasteriser.
  // Two page loads, each compiling its shaders in software first.
  test.setTimeout(240_000);
  // A warm lamp at (461, 336), 160 px up, flicker 0.6. Points in and around
  // Tall's shadow and on the lit page near the lamp.
  const points: [number, number][] = [
    [150, 170],
    [130, 150],
    [100, 250],
    [160, 310],
    [500, 400],
    [420, 300],
  ];
  // The largest change of any channel at any point across up to `count`
  // frames 400 ms apart on the page's held clock (roadmap 23.3: the candle
  // redraws every frame, and in software a screenshot then waits behind the
  // GPU; held, only the frames at the sampled times are drawn). Stop early
  // once past `enough`.
  const variation = async (count: number, enough: number) => {
    await waitForStillScene(page, "/lab.html?light=candle&haze=0&theme=light");
    await advance(page, 800);
    const frames: Rgb[][] = [];
    let most = 0;
    for (let i = 0; i < count && most <= enough; i++) {
      frames.push(await samplePixels(page, points));
      for (const [p] of points.entries()) {
        for (let c = 0; c < 3; c++) {
          const values = frames.map((f) => f[p]?.[c] ?? 0);
          most = Math.max(most, Math.max(...values) - Math.min(...values));
        }
      }
      await advance(page, 400);
    }
    return most;
  };
  const moving = await variation(8, 6);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await variation(4, 255);
  test
    .info()
    .annotations.push({ type: "flicker", description: `moving ${moving}, still ${still}` });
  expect(moving).toBeGreaterThan(6);
  expect(still).toBeLessThanOrEqual(1);
});

test("red, green and blue lamps: coloured shadows, and white where all three reach", async ({
  page,
}) => {
  // Red lamp bottom-left, green top-middle, blue bottom-right, each with
  // its complement as shadow colour (a red shadow lacks red: cyan).
  await waitForScene(page, "/lab.html?light=rgb&haze=0&theme=light");
  await page.waitForTimeout(800);
  const [open, noGreen, noBlue, noRed, greenOnly] = (await samplePixels(page, [
    [1200, 750], // all three lights
    [200, 340], // below Tall: green blocked → magenta
    [30, 150], // blue blocked → yellow
    [350, 100], // red blocked → cyan
    [200, 100], // red and blue blocked → green
  ])) as [Rgb, Rgb, Rgb, Rgb, Rgb];
  test.info().annotations.push({
    type: "rgb",
    description: JSON.stringify({ open, noGreen, noBlue, noRed, greenOnly }),
  });
  // Red + green + blue is white light: the page keeps its own colour (the
  // stacked hue veils used to grey it to ~205). This corner is outside the
  // lamps' pools, so by day it dims a little, grey (16.1: ~226).
  expect(luma(open)).toBeGreaterThan(220);
  expect(Math.max(...open) - Math.min(...open)).toBeLessThan(20);
  const lacks = (c: Rgb, i: number) => Math.min(...c.filter((_, j) => j !== i)) - (c[i] ?? 0);
  expect(lacks(noGreen, 1)).toBeGreaterThan(40);
  expect(lacks(noBlue, 2)).toBeGreaterThan(40);
  expect(lacks(noRed, 0)).toBeGreaterThan(40);
  expect(greenOnly[1] - Math.max(greenOnly[0], greenOnly[2])).toBeGreaterThan(40);
});

test("presets: sunset warms a light page; neon-night lights a dark one magenta and cyan from its sides", async ({
  page,
}) => {
  const open = (x: number, y: number) => [x, y] as [number, number];
  await waitForScene(page, "/lab.html?theme=light&haze=0&light=sun&preset=sunset");
  await page.waitForTimeout(800);
  const [sunset = [0, 0, 0]] = await samplePixels(page, [open(640, 40)]);
  await waitForScene(page, "/lab.html?theme=light&haze=0&light=sun");
  await page.waitForTimeout(800);
  const [plain = [0, 0, 0]] = await samplePixels(page, [open(640, 40)]);
  await waitForScene(page, "/lab.html?theme=dark&haze=0&light=sun&preset=neon-night");
  await page.waitForTimeout(800);
  const [left = [0, 0, 0], right = [0, 0, 0]] = await samplePixels(page, [
    open(140, 420),
    open(1140, 420),
  ]);
  test.info().annotations.push({
    type: "presets",
    description: `sunset ${sunset.join(",")} vs plain sun ${plain.join(",")}; neon left ${left.join(",")}, right ${right.join(",")}`,
  });
  const warmth = ([r, , b]: number[]) => (r ?? 0) - (b ?? 0);
  expect(warmth(sunset) - warmth(plain)).toBeGreaterThan(8);
  // Magenta (red and blue over green) on the left, cyan (green and blue over red) on the right.
  expect((left[0] ?? 0) - (left[1] ?? 0)).toBeGreaterThan(6);
  expect((right[1] ?? 0) - (right[0] ?? 0)).toBeGreaterThan(6);
});

test("a glowing shape lights the page round it at night, not in a rectangle", async ({ page }) => {
  // Roadmap 93.5: the page was as bright all over the shape's box as in its
  // middle, and the box showed.
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = `<svg data-depth="8" data-depth-shape="alpha" data-light="#ffb03a" width="160" height="160"
      viewBox="0 0 24 24" fill="#ffd9a0" style="position:absolute;left:400px;top:220px"><circle cx="12" cy="12" r="5"/></svg>`;
    const { penumbra } = window as unknown as {
      penumbra: { setLights(l: object[]): void; setNight(n: number): void };
    };
    penumbra.setLights([{ type: "ambient", strength: 0.1 }]);
    penumbra.setNight(1);
  });
  // 78 px from the middle to the right, where the box ends, and as far as its
  // corner: as bright as each other they were.
  const read = async () => {
    const px = await samplePixels(page, [
      [478, 300],
      [473, 227],
      [900, 600],
    ]);
    return px.map(([r = 0, g = 0, b = 0]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
  };
  await expect
    .poll(async () => ((await read())[0] ?? 0) - ((await read())[2] ?? 0), { timeout: 30_000 })
    .toBeGreaterThan(12);
  await page.waitForTimeout(800);
  const [side = 0, corner = 0, far = 0] = await read();
  test.info().annotations.push({ type: "pool", description: `${side} ${corner} ${far}` });
  expect(corner - far).toBeLessThan(0.8 * (side - far));
});

test("live colours: a tube's colours change, and flow from one end to the other (roadmap 95.1)", async ({
  page,
}) => {
  await waitForStillScene(page, "/lab.html?light=tube&haze=0&theme=dark");
  await page.evaluate(() => {
    const scene = (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra;
    const tube = { type: "tube", x1: 200, y1: 740, x2: 1080, y2: 740, height: 40, radius: 300 };
    scene.setLights([
      { type: "ambient", strength: 0.2 },
      { ...tube, strength: 0.8, intensity: 1, colors: "#ff2020, #2020ff", colorsPeriod: 14 },
    ]);
  });
  // How red, less how blue, the page is at the tube's two ends.
  const ends = async () =>
    (
      await samplePixels(page, [
        [210, 770],
        [1070, 770],
      ])
    ).map(([r, , b]) => r - b) as [number, number];
  // The code and the shaders for it come in real time; the clock is held, as
  // a sample may take as long as a round.
  for (let i = 0; i < 4; i++) {
    await advance(page, 100);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
    );
  }
  const seen: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    seen.push(await ends());
    await advance(page, 1750);
  }
  test.info().annotations.push({ type: "red less blue", description: seen.join(" / ") });
  expect(seen.some(([a, b]) => a > 10 && b < -10)).toBe(true);
  expect(seen.some(([a, b]) => a < -10 && b > 10)).toBe(true);
});
