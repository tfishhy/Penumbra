import { expect, type Page, test } from "@playwright/test";
import {
  advance,
  drawn,
  type Rgb,
  samplePixels,
  waitForScene,
  waitForStillScene,
} from "./pixels.ts";

// Roadmap 34.3: a tube and a beam that go from one colour to another.
test.use({ viewport: { width: 1000, height: 640 } });

const show = (page: Page, lights: object[]) =>
  drawn(page, () =>
    page.evaluate((lights) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (stage) stage.innerHTML = "";
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    }, lights),
  );
/** How much more red than blue. */
const warm = ([r, , b]: Rgb) => r - b;
const SKY = { type: "ambient", strength: 0.2 };
const RED = "#ff3030";
const BLUE = "#3060ff";

for (const [name, light, from, to] of [
  [
    "a tube, end to end",
    { type: "tube", x1: 250, y1: 300, x2: 750, y2: 300, glare: 0.6 },
    [240, 330],
    [760, 330],
  ],
  [
    "a beam, along its way",
    { type: "beam", x: 500, y: 100, opening: 160, spread: 30, radius: 600, haze: 0.4 },
    [500, 125],
    [500, 440],
  ],
  [
    "a rectangle, across it",
    { type: "beam", shape: "rect", x: 500, y: 320, opening: 300, length: 300, haze: 0.4 },
    [500, 200],
    [500, 440],
  ],
] as const)
  test(`two colours in one light: ${name}`, async ({ page }) => {
    await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
    const at = [from, to].map(([x, y]): [number, number] => [x, y]);
    await show(page, [SKY, { ...light, color: RED }]);
    const [, red = [0, 0, 0] as Rgb] = await samplePixels(page, at);
    await show(page, [SKY, { ...light, color: RED, colorEnd: BLUE }]);
    const [first = [0, 0, 0] as Rgb, last = [0, 0, 0] as Rgb] = await samplePixels(page, at);
    test.info().annotations.push({ type: "ends", description: `${first} → ${last}; was ${red}` });
    console.log(name, test.info().annotations.at(-1)?.description);
    expect(warm(first)).toBeGreaterThan(8);
    expect(warm(last)).toBeLessThan(-8);
    expect(warm(red)).toBeGreaterThan(4);
  });

// Roadmap 35.2. A round element's light comes from its middle point: its two
// colours must still meet softly, across its whole width.
for (const [name, attr, radius] of [
  ["a glowing button", "data-light", 12],
  ["a round lamp", "data-light", 80],
  ["a backlit card", "data-backlight", 12],
] as const)
  test(`two colours from one element: ${name}`, async ({ page }) => {
    await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
    const edge: [number, number][] = [350, 375, 400, 425, 450].map((x) => [x, 366]);
    const draw = (value: string) =>
      drawn(page, () =>
        page.evaluate(
          ([attr, value, radius]) => {
            document.querySelector("#toolbar")?.remove();
            const stage = document.querySelector<HTMLElement>(".stage");
            if (stage) stage.className = "";
            if (stage)
              stage.innerHTML = `<div data-depth="10" ${attr}="${value}" style="position:absolute;left:320px;top:200px;width:160px;height:160px;border-radius:${radius}px;background:#333"></div>`;
            const { penumbra } = window as unknown as {
              penumbra: { setLights(l: object[]): void };
            };
            penumbra.setLights([{ type: "ambient", strength: 0.2 }]);
          },
          [attr, value, radius] as const,
        ),
      );
    await draw("rgb(255 48 48) #3060ff");
    const px = await samplePixels(page, edge);
    const by = px.map(warm);
    test.info().annotations.push({ type: "left to right", description: by.join(" ") });
    console.log(name, by.join(" "));
    expect(by[0]).toBeGreaterThan(5);
    expect(by.at(-1)).toBeLessThan(-5);
    // Evenly from one to the other: no step takes more than half the way.
    const way = (by[0] ?? 0) - (by.at(-1) ?? 0);
    for (let i = 1; i < by.length; i++)
      expect((by[i - 1] ?? 0) - (by[i] ?? 0)).toBeLessThan(0.6 * way);
  });

// Roadmap 43.1: a light that runs along a tube.
test("a running light goes from end to end, and far away the page holds still", async ({
  page,
}) => {
  await waitForStillScene(page, "/lab.html?light=spot&theme=light&haze=0");
  await page.evaluate(async () => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) stage.innerHTML = "";
    const { penumbra } = window as unknown as {
      penumbra: { setLights(l: object[]): void; settled(): Promise<void> };
    };
    penumbra.setLights([
      { type: "tube", x1: 200, y1: 80, x2: 800, y2: 80, color: "#ff8a30", radius: 260, chase: 4 },
      { type: "ambient", strength: 0.3 },
    ]);
    await penumbra.settled();
  });
  await advance(page, 64);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
  );
  await page.waitForTimeout(500);
  const along = Array.from({ length: 25 }, (_, i): [number, number] => [200 + 25 * i, 110]);
  const brightest: number[] = [];
  const far: number[] = [];
  for (let i = 0; i < 8; i++) {
    await advance(page, 500); // an eighth of a run
    const px = await samplePixels(page, [...along, [500, 600]]);
    const tint = px.slice(0, 25).map(warm);
    brightest.push(tint.indexOf(Math.max(...tint)));
    far.push((px[25] ?? [0, 0, 0])[1]);
  }
  test.info().annotations.push({ type: "brightest", description: brightest.join(" ") });
  console.log(brightest.join(" "), "|", far.join(" "));
  // Each step about three points on (25 points, an eighth), and round once.
  const steps = brightest.slice(1).map((b, i) => (b - (brightest[i] ?? 0) + 25) % 25);
  for (const step of steps) expect(Math.abs(step - 3)).toBeLessThanOrEqual(2);
  expect(Math.max(...far) - Math.min(...far)).toBeLessThanOrEqual(1);
});
