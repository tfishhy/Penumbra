import { expect, type Page, test } from "@playwright/test";
import { drawn, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 31.1: light that leaves an opening and spreads along the page, in
// the light lab (lab.html, 1280×800) with its cards taken away.
test.use({ viewport: { width: 1280, height: 800 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** The lab with one white beam and nothing else on the page. */
async function beam(page: Page, fields: object, query = "theme=light&haze=0") {
  const json = encodeURIComponent(
    JSON.stringify({ x: 640, y: 120, temperature: undefined, color: "#ffffff", ...fields }),
  );
  await waitForScene(page, `/lab.html?light=beam&${query}&beam=${json}`);
  await drawn(page, () => page.evaluate(() => document.querySelector(".stage")?.replaceChildren()));
}

const row = (y: number) => Array.from({ length: 1280 }, (_, x): [number, number] => [x, y]);

/** Left and right ends of what is brighter than half way from `dark` to the row's brightest. */
function lit(line: Rgb[], dark: number): [number, number] {
  const v = line.map(luma);
  const half = (dark + Math.max(...v)) / 2;
  const inside = v.flatMap((x, i) => (x > half ? [i] : []));
  return [inside[0] ?? 0, (inside.at(-1) ?? 0) + 1];
}

test("a beam is as wide as its opening and its spread, sharp at first and soft further on", async ({
  page,
}) => {
  await beam(page, { opening: 120, spread: 50, radius: 900, strength: 0.8, feather: 0.3 });
  const tan = Math.tan((25 * Math.PI) / 180);
  const distances = [20, 180, 360];
  const all = await samplePixels(page, [...distances.flatMap((d) => row(120 + d)), ...row(110)]);
  const behind = all.slice(-1280).map(luma);
  const dark = behind[640] ?? 0;
  const fades: number[] = [];
  distances.forEach((d, i) => {
    const line = all.slice(i * 1280, (i + 1) * 1280);
    const [from, to] = lit(line, dark);
    const want = 120 + 2 * d * tan;
    // The rays at the edges come further than the middle one, so half the
    // middle's brightness is a little inside the edge's line.
    expect(Math.abs(to - from - want)).toBeLessThan(Math.max(4, 0.08 * want));
    expect(Math.abs((from + to) / 2 - 640)).toBeLessThan(2);
    const v = line.map(luma);
    const hi = Math.max(...v);
    const at = (share: number) => v.findIndex((x) => x > dark + share * (hi - dark));
    fades.push(at(0.8) - at(0.2));
  });
  expect(fades[0]).toBeLessThan(6);
  expect(fades[2]).toBeGreaterThan(25);
  // Behind the opening: one even shade, the page's own away from the light.
  expect(Math.max(...behind) - Math.min(...behind)).toBeLessThan(3);
});

test("a beam fades along the page, and turns with its angle", async ({ page }) => {
  await beam(page, { x: 200, y: 400, angle: 90, opening: 100, radius: 700, strength: 0.8 });
  const at = async (xs: number[], y = 400) =>
    (
      await samplePixels(
        page,
        xs.map((x): [number, number] => [x, y]),
      )
    ).map(luma);
  const [behind = 0, near = 0, mid = 0, far = 0, past = 0] = await at([150, 215, 450, 700, 950]);
  expect(near - mid).toBeGreaterThan(20);
  expect(mid - far).toBeGreaterThan(20);
  expect(far - past).toBeGreaterThan(3);
  expect(Math.abs(past - behind)).toBeLessThan(3);
});

test("a card in a beam casts its shadow away from the opening", async ({ page }) => {
  await beam(page, { opening: 60, spread: 70, radius: 900, strength: 0.8, height: 90 });
  await drawn(page, () =>
    page.evaluate(() => {
      const card = document.createElement("div");
      card.dataset.depth = "30";
      card.style.cssText = "position:absolute;left:500px;top:300px;width:60px;height:60px";
      document.querySelector(".stage")?.append(card);
    }),
  );
  // The light reaches the card (530, 330) going down and left: its shadow
  // is there, and the same distance down and right is lit.
  const [shadow, other] = (await samplePixels(page, [
    [478, 400],
    [582, 400],
  ])) as [Rgb, Rgb];
  expect(luma(other) - luma(shadow)).toBeGreaterThan(40);
});

test("only a page with a beam loads its shader", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/beam-gpu/.test(r.url())) asked.push(r.url());
  });
  await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
  expect(asked).toEqual([]);
  await beam(page, {});
  expect(asked).toHaveLength(1);
});

// Roadmap 31.2: the same light cut to other shapes. How far it is lit from a
// point inside, along a direction, to where it is half as bright: that is the
// outline, however soft the edge.
const ARROW = "M0 0L20 0L10 30Z"; // scaled to 200 px wide: 300 long
type Ray = [from: [number, number], dir: [number, number], want: number];
const SHAPES: [name: string, fields: object, rays: Ray[]][] = [
  [
    "ring",
    { shape: "ring", opening: 400, thickness: 80 },
    [
      [[800, 400], [1, 0], 40],
      [[800, 400], [-1, 0], 40],
      [[640, 240], [0, -1], 40],
      [[640, 240], [0, 1], 40],
    ],
  ],
  [
    "rectangle",
    { shape: "rect", opening: 400, length: 200 },
    [
      [[640, 400], [1, 0], 200],
      [[640, 400], [0, 1], 100],
      [[500, 400], [0, -1], 100],
    ],
  ],
  [
    "rectangle, turned a quarter",
    { shape: "rect", opening: 400, length: 200, angle: 90 },
    [
      [[640, 400], [1, 0], 100],
      [[640, 400], [0, 1], 200],
    ],
  ],
  [
    "half circle",
    { shape: "half", y: 300, opening: 400 },
    [
      [[640, 400], [0, 1], 100],
      [[640, 400], [0, -1], 100],
      [[640, 400], [1, 0], Math.sqrt(200 ** 2 - 100 ** 2)],
    ],
  ],
  [
    "outline",
    { outline: ARROW, opening: 200 },
    [
      [[640, 350], [1, 0], 66.7],
      [[640, 350], [-1, 0], 66.7],
      [[640, 350], [0, -1], 100],
    ],
  ],
  [
    "straight",
    { shape: "straight", y: 200, opening: 160, radius: 0 },
    [
      [[640, 300], [1, 0], 80],
      [[640, 700], [-1, 0], 80],
    ],
  ],
];

for (const feather of [0, 0.3])
  test(`every shape is lit up to its outline, feather ${feather}`, async ({ page }) => {
    await beam(page, {});
    for (const [name, fields, rays] of SHAPES) {
      await drawn(page, () =>
        page.evaluate(
          (light) => {
            const { penumbra } = window as unknown as {
              penumbra: { setLights(l: object[]): void };
            };
            penumbra.setLights([light]);
          },
          { type: "beam", x: 640, y: 400, strength: 0.8, feather, ...fields },
        ),
      );
      const points = rays.flatMap(([[x, y], [dx, dy], want]) =>
        Array.from({ length: Math.round(want) + 90 }, (_, i): [number, number] => [
          x + dx * i,
          y + dy * i,
        ]),
      );
      const values = (await samplePixels(page, [[20, 780], ...points])).map(luma);
      const dark = values.shift() ?? 0;
      for (const [from, dir, want] of rays) {
        const line = values.splice(0, Math.round(want) + 90);
        const half = (dark + (line[0] ?? 0)) / 2;
        const got = line.findIndex((v) => v < half);
        expect(line[0], `${name}: lit inside`).toBeGreaterThan(dark + 60);
        // A pixel's middle is half a px in, and it is in or out as a whole.
        expect(Math.abs(got - want), `${name} from ${from} going ${dir}: ${got}`).toBeLessThan(2.5);
      }
    }
  });

// Roadmap 35.3: a second colour and a start-up in the panel.
test("the panel gives the beam a second colour and an entrance", async ({ page }) => {
  const start = { x: 500, y: 120, opening: 200, spread: 20, radius: 800, color: "#ff8a30" };
  await beam(page, start, "theme=dark&haze=0&panel=1");
  const panel = page.locator("#beam-panel");
  const code = () => panel.locator("code").textContent();
  const blue = async () => {
    const [[r, , b] = [0, 0, 0]] = await samplePixels(page, [[500, 520]]);
    return b - r;
  };
  const one = await blue();
  await drawn(page, () => panel.locator('[name="two"]').check());
  await drawn(page, () => panel.locator('[name="colorEnd"]').fill("#3060ff"));
  expect(await code()).toContain('colorEnd: "#3060ff"');
  const two = await blue();
  expect(two).toBeGreaterThan(one + 10);
  const again = panel.getByRole("button", { name: "Play it again" });
  await expect(again).toBeHidden();
  await panel.locator('[name="startUp"]').selectOption("bulb");
  expect(await code()).toContain('startUp: "bulb"');
  await expect.poll(blue, { timeout: 30_000 }).toBeGreaterThan(two - 3);
  // Out, and on again.
  await again.click();
  await expect.poll(blue, { timeout: 30_000 }).toBeGreaterThan(two - 3);
  await panel.locator('[name="two"]').uncheck();
  await panel.locator('[name="startUp"]').selectOption("");
  expect(await code()).not.toMatch(/colorEnd|startUp/);
});

// Roadmap 31.3: the lab's panel. A slider changes the setting it names in
// the code and nothing else, and what it names on the page.
test("the panel's sliders change the beam as they are moved, and its code draws the same", async ({
  page,
}) => {
  const start = { x: 500, y: 120, opening: 200, spread: 0, radius: 800, feather: 0, strength: 0.8 };
  await beam(page, start, "theme=light&haze=0&panel=1");
  const code = () => page.locator("#beam-panel code").innerText();
  const set = async (name: string, value: number | string) => {
    const before = await code();
    await drawn(page, async () => {
      const control = page.locator(`#beam-panel [name="${name}"]`);
      if (name === "shape") await control.selectOption(String(value));
      else await control.fill(String(value));
    });
    if (name === "shape") return;
    const lines = (text: string) => text.split("\n").filter((l) => !l.includes(` ${name}:`));
    expect(lines(await code())).toEqual(lines(before));
    expect(await code()).toContain(`${name}: ${value},`);
  };
  // The lit width `d` px from the opening, how wide its left edge fades,
  // and how bright its middle is (0: the page beside it, 1: the opening).
  let dark = 0;
  let full = 0;
  const measure = async (d: number) => {
    const line = (await samplePixels(page, row(120 + d).slice(0, 940))).map(luma);
    const hi = Math.max(...line);
    dark ||= line[10] ?? 0;
    full ||= hi;
    const above = (share: number) => line.findIndex((v) => v > dark + share * (hi - dark));
    const last = line.length - [...line].reverse().findIndex((v) => v > (dark + hi) / 2);
    return {
      from: above(0.5),
      width: last - above(0.5),
      fade: above(0.8) - above(0.2),
      light: (hi - dark) / (full - dark),
    };
  };
  const near = (a: number, b: number, by = 4) => expect(Math.abs(a - b)).toBeLessThan(by);
  await measure(6);
  near((await measure(200)).width, 200);
  await set("opening", 120);
  near((await measure(200)).width, 120);
  await set("x", 400);
  near((await measure(200)).from, 340);
  await set("spread", 40);
  near((await measure(200)).width, 120 + 400 * Math.tan(Math.PI / 9), 12);
  const sharp = await measure(200);
  await set("feather", 0.6);
  expect((await measure(200)).fade).toBeGreaterThan(sharp.fade + 20);
  await set("radius", 400);
  near((await measure(200)).light, 0.25, 0.06); // half way along: a quarter
  await set("angle", 0);
  expect((await measure(200)).light).toBeLessThan(0.05); // now it goes up

  // Another shape, then the code by itself on a page lit differently.
  await set("angle", 180);
  await set("shape", "ring");
  await set("y", 380);
  const shot = async () => {
    const grid = Array.from({ length: 900 }, (_, i): [number, number] => [
      20 + 30 * (i % 30),
      70 + 24 * Math.floor(i / 30),
    ]);
    return samplePixels(page, grid);
  };
  const want = await shot();
  const text = await code();
  await beam(page, { angle: 90 }, "theme=light&haze=0&panel=1");
  await drawn(page, () =>
    page.evaluate((text) => {
      const { penumbra } = window as unknown as { penumbra: object };
      new Function("scene", text)(penumbra);
    }, text),
  );
  const got = await shot();
  const off = got.map((c, i) => Math.max(...c.map((v, k) => Math.abs(v - (want[i]?.[k] ?? 0)))));
  expect(Math.max(...off)).toBeLessThan(4);
});

// Roadmap 31.5: the same shapes without WebGPU, as pictures in CSS layers.
test("without WebGPU: every shape is lit where it is with it, to 10 %", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/beam-image/.test(r.url())) asked.push(r.url());
  });
  await waitForScene(page, "/lab.html?renderer=css&light=spot&theme=light&haze=0");
  expect(asked).toEqual([]); // no beam yet
  await page.evaluate(() => document.querySelector(".stage")?.replaceChildren());
  /** Sets one beam, and waits until its picture is in a stylesheet and drawn. */
  const show = async (fields: object) => {
    const pictures = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("style")]
          .map((s) => s.textContent?.match(/data:image\/png[^"]*/)?.[0] ?? "")
          .join(""),
      );
    const before = await pictures();
    await page.evaluate(
      (light) => {
        const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
        penumbra.setLights([light]);
      },
      { type: "beam", x: 640, y: 400, strength: 0.8, feather: 0.3, ...fields },
    );
    await expect(async () => {
      const now = await pictures();
      expect(now).not.toBe("");
      expect(now).not.toBe(before);
    }).toPass();
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
  };
  // The widths of the first test of this file, against the same sizes.
  await show({ y: 120, opening: 120, spread: 50, radius: 900 });
  expect(asked).toHaveLength(1);
  const distances = [20, 180, 360];
  const rows = await samplePixels(page, [...distances.flatMap((d) => row(120 + d)), [640, 110]]);
  const dark = luma(rows.at(-1) ?? [0, 0, 0]);
  distances.forEach((d, i) => {
    const [from, to] = lit(rows.slice(i * 1280, (i + 1) * 1280), dark);
    const want = 120 + 2 * d * Math.tan((25 * Math.PI) / 180);
    expect(Math.abs(to - from - want) / want, `${d} px along`).toBeLessThan(0.1);
  });
  for (const [name, fields, rays] of SHAPES) {
    await show(fields);
    for (const [[x, y], [dx, dy], want] of rays) {
      const line = await samplePixels(
        page,
        Array.from({ length: Math.round(want) + 60 }, (_, i): [number, number] => [
          x + dx * i,
          y + dy * i,
        ]),
      );
      const v = line.map(luma);
      expect(v[0], `${name}: lit inside`).toBeGreaterThan(dark + 60);
      const got = v.findIndex((l) => l < (dark + (v[0] ?? 0)) / 2);
      expect(Math.abs(got - want), `${name}: ${got}, not ${want}`).toBeLessThan(
        Math.max(0.1 * want, 5),
      );
    }
  }
});

// Roadmap 32.4: what a beam carries across the page.
test("blinds across a beam stay parallel to its opening as it turns", async ({ page }) => {
  await beam(page, {
    x: 200,
    y: 400,
    angle: 90,
    opening: 260,
    spread: 0,
    radius: 0,
    strength: 0.8,
    size: 2,
    pattern: { shape: "blinds", size: 60, distance: 40 },
  });
  const line = async (dx: number, dy: number) => {
    const points = Array.from({ length: 180 }, (_, i): [number, number] => [
      600 + dx * (i - 90),
      400 + dy * (i - 90),
    ]);
    const v = (await samplePixels(page, points)).map(luma);
    return Math.max(...v) - Math.min(...v);
  };
  expect(await line(1, 0)).toBeGreaterThan(60); // along the light: slat after slat
  expect(await line(0, 1)).toBeLessThan(8); // across it: the same slat
});

test("dust drifts inside a beam, not beside it", async ({ page }) => {
  const fields = { opening: 200, spread: 30, radius: 900, haze: 0.8, strength: 0 };
  const grid = Array.from({ length: 160 * 80 }, (_, i): [number, number] => [
    4 + 8 * (i % 160),
    124 + 8 * Math.floor(i / 160),
  ]);
  // Held still, so both pictures are of the same moment.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await beam(page, fields, "theme=dark&haze=0.8");
  const clear = (await samplePixels(page, grid)).map(luma);
  await beam(page, { ...fields, dust: 1 }, "theme=dark&haze=0.8");
  const dusty = (await samplePixels(page, grid)).map(luma);
  let [inside, beside] = [0, 0];
  grid.forEach(([x, y], i) => {
    const change = Math.abs((dusty[i] ?? 0) - (clear[i] ?? 0));
    const edge = 100 + (y - 120) * (Math.tan((15 * Math.PI) / 180) + 0.35 * 0.3) + 12;
    if (Math.abs(x - 640) > edge) beside = Math.max(beside, change);
    else inside = Math.max(inside, change);
  });
  expect(inside).toBeGreaterThan(30);
  expect(beside).toBeLessThan(2);
});
