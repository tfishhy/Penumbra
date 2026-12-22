import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 92.4: two outlines that nothing on the page explains, both seen on
// dark pages first.
test.use({ viewport: { width: 900, height: 600 } });

const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function open(page: Page, html: string, lights: object[], night: number) {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await page.evaluate(
    ([html, lights, night]) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = html as string;
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: object[]): void; setNight(n: number): void };
      };
      penumbra.setLights(lights as object[]);
      penumbra.setNight(night as number);
    },
    [html, lights, night] as const,
  );
  await page.waitForTimeout(500);
  await quiet(page);
}

test("no frame inside a glossy card near a lamp at night", async ({ page }) => {
  // What keeps its text readable held the light back from 6 px inside the
  // edge on, all at once.
  await open(
    page,
    `<div data-depth="22" data-material="gloss" style="position:absolute;left:200px;top:150px;
      width:240px;height:200px;border-radius:14px;background:#b23a2f;color:#eee">gloss</div>`,
    [
      { type: "ambient", strength: 0.25 },
      { type: "point", x: 560, y: 300, height: 260, strength: 0.7, color: "#ffd9a0" },
    ],
    1,
  );
  // From 3 px inside its right edge to 15 px, past the bright rim.
  const row = (
    await samplePixels(
      page,
      Array.from({ length: 13 }, (_, i): [number, number] => [436 - i, 260]),
    )
  ).map(luma);
  const steps = row.slice(1).map((v, i) => Math.abs(v - (row[i] ?? 0)));
  test.info().annotations.push({ type: "row", description: row.map(Math.round).join(" ") });
  // (A smooth fade over 6 px of the 25 levels held back is 6 at its steepest.)
  expect(Math.max(...steps)).toBeLessThan(9);
});

test("a pane's shadow on a dark page has no outline", async ({ page }) => {
  await open(
    page,
    `<div data-depth="30" data-material="glass" style="position:absolute;left:200px;top:150px;
      width:240px;height:200px;border-radius:14px;background:#3f6fd866"></div>`,
    [{ type: "directional", angle: 90, elevation: 40, strength: 0.5, softness: 0.3 }],
    0,
  );
  // To the right of it, across its shadow's edge (36 px out) to the bare page.
  const row = await samplePixels(
    page,
    Array.from({ length: 80 }, (_, i): [number, number] => [444 + i, 250]),
  );
  const bare = row[79] ?? [0, 0, 0];
  const over = Math.max(...row.map((c) => Math.max(...c.map((v, k) => v - (bare[k] ?? 0)))));
  test.info().annotations.push({ type: "over", description: `${over}` });
  expect(over).toBeLessThan(8);
});

test("a lamp's glare is as white on brass at night as beside it", async ({ page }) => {
  // The text limit took yellow off a sum that was white already: grey-green.
  await open(
    page,
    `<div data-depth="10" data-material="metal" style="position:absolute;left:200px;top:150px;
      width:240px;height:200px;border-radius:14px;background:#c9a24a;color:#eee">brass</div>`,
    [
      { type: "ambient", strength: 0.25 },
      {
        type: "point",
        x: 320,
        y: 345,
        height: 260,
        strength: 0.7,
        color: "#ffd9a0",
        glare: 0.4,
      },
    ],
    1,
  );
  const [c = [0, 0, 0]] = await samplePixels(page, [[320, 330]]);
  test.info().annotations.push({ type: "glare", description: c.join() });
  expect(c[0]).toBeGreaterThan(c[2] + 10); // warm, as the lamp and the metal are
  expect(c[0]).toBeGreaterThan(c[1]);
});

test("brass under a sun runs from light to dark, a painted card doesn't", async ({ page }) => {
  const fall = async (material: string) => {
    await open(
      page,
      `<div data-depth="16" data-material="${material}" style="position:absolute;left:200px;top:150px;
        width:240px;height:200px;border-radius:14px;background:#c9a24a"></div>`,
      [{ type: "directional", angle: 135, elevation: 30, strength: 0.5 }],
      0,
    );
    // The sun is at the top left.
    const [near = [], far = []] = await samplePixels(page, [
      [222, 172],
      [418, 328],
    ]);
    return luma(near) - luma(far);
  };
  expect(await fall("metal")).toBeGreaterThan(8);
  expect(Math.abs(await fall("matte"))).toBeLessThan(4);
});

test("without WebGPU brass runs from light to dark too", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&renderer=css");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = ["metal", "matte"]
      .map(
        (m, i) =>
          `<div data-depth="16" data-material="${m}" style="position:absolute;left:${100 + 400 * i}px;top:150px;width:240px;height:200px;background-color:#c9a24a"></div>`,
      )
      .join("");
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([{ type: "directional", angle: 135, elevation: 30, strength: 0.5 }]);
  });
  const fall = async (left: number) => {
    const [near = [], far = []] = await samplePixels(page, [
      [left + 22, 172],
      [left + 218, 328],
    ]);
    return luma(near) - luma(far);
  };
  await expect.poll(() => fall(100), { timeout: 30_000 }).toBeGreaterThan(12);
  expect(Math.abs(await fall(500))).toBeLessThan(2);
});

test("the halo of a lamp on a dark card fades all the way, with no plate around it", async ({
  page,
}) => {
  // Roadmap 93.3: held to what the card's text can take, it was cut off flat.
  await open(
    page,
    `<div data-depth="10" style="position:absolute;left:100px;top:60px;width:700px;height:480px;border-radius:14px;
      background:#23252c;color:#e9e6df">Text on it
      <i data-depth="8" data-material="emissive" style="position:absolute;left:300px;top:190px;width:90px;height:90px;
      border-radius:50%;background:#ffd08a"></i></div>`,
    [{ type: "ambient", strength: 0.25 }],
    0,
  );
  // Out from its left side (400), 12 px apart.
  const read = async () =>
    (
      await samplePixels(
        page,
        Array.from({ length: 7 }, (_, i): [number, number] => [390 - 12 * i, 295]),
      )
    ).map(luma);
  await expect.poll(async () => (await read())[0] ?? 0, { timeout: 30_000 }).toBeGreaterThan(60);
  await quiet(page);
  const row = await read();
  test
    .info()
    .annotations.push({ type: "row", description: row.map((v) => v.toFixed(1)).join(" ") });
  for (let i = 1; i < row.length; i++)
    expect((row[i - 1] ?? 0) - (row[i] ?? 0)).toBeGreaterThan(0.9);
});

test("what glows stays as bright at night without WebGPU, too", async ({ page }) => {
  for (const renderer of ["webgpu", "css"]) {
    await waitForScene(page, `/lab.html?light=sun&theme=dark&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<div data-depth="10" data-material="emissive" style="position:absolute;left:300px;top:200px;
        width:120px;height:120px;border-radius:50%;background:#ffd08a"></div>`;
      const { penumbra } = window as unknown as { penumbra: { setNight(n: number): void } };
      penumbra.setNight(1);
    });
    const face = async () => (await samplePixels(page, [[360, 260]]))[0]?.[0] ?? 0;
    await expect.poll(face, { timeout: 30_000 }).toBeGreaterThan(245);
    await page.waitForTimeout(600);
    expect(await face(), renderer).toBeGreaterThan(245);
  }
});
