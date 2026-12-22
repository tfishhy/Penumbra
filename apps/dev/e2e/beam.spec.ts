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
    if (/\/beam[-.]/.test(r.url())) asked.push(r.url());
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
