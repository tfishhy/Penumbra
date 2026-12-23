import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 100.7: what is turned is lit as it stands. Without WebGPU the browser
// turned an element's shadow with it, so a card on its side was lit from the
// side; with it, the letters of a turned word were cut out of its shadow
// upright, a pale copy of the word across it.
test.use({ viewport: { width: 900, height: 600 } });

type Penumbra = { penumbra: { setLights(l: object[]): void } };
const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function open(page: Page, renderer: string, html: string) {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
  await page.evaluate((html) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = html;
    // From the left, half way up: a shadow falls as far right as its card is high.
    (window as unknown as Penumbra).penumbra.setLights([
      { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.1 },
    ]);
  }, html);
}
/** How much darker each point is than the page at (850, 550). */
async function shade(page: Page, points: [number, number][]) {
  const [bare, ...rest] = await samplePixels(page, [[850, 550], ...points]);
  return rest.map((c) => luma(bare ?? []) - luma(c));
}

for (const [renderer, cut] of [
  ["webgpu", ""],
  ["css", ""],
  // Drawn by css-outline.ts, an outline of its own.
  ["css", "clip-path:inset(0 round 4px)"],
] as const) {
  test(`the shadow of a turned card falls away from the sun (${renderer}${cut && ", cut out"})`, async ({
    page,
  }) => {
    await open(
      page,
      renderer,
      `<div data-depth="24" style="position:absolute;left:200px;top:200px;width:100px;height:100px;
        background:#fff;rotate:90deg;${cut}"></div>`,
    );
    const at = () =>
      shade(page, [
        [312, 250], // right of it
        [250, 312], // below it, where the turned shadow was
      ]);
    await expect.poll(async () => (await at())[0], { timeout: 30_000 }).toBeGreaterThan(40);
    await quiet(page).catch(() => {});
    expect((await at())[1]).toBeLessThan(10);
  });
}

for (const renderer of ["webgpu", "css"]) {
  test(`an icon that is turned casts its own shape (${renderer})`, async ({ page }) => {
    // A bar 120 × 20 px, on its end.
    await open(
      page,
      renderer,
      `<svg data-depth="40" data-depth-shape="alpha" width="120" height="20" viewBox="0 0 120 20"
        style="position:absolute;left:200px;top:200px;rotate:90deg"><rect width="120" height="20"/></svg>`,
    );
    const at = () =>
      shade(page, [
        [300, 170], // its shadow, up,
        [300, 250], // and down
        [330, 210], // past it
      ]);
    await expect.poll(async () => (await at())[0], { timeout: 30_000 }).toBeGreaterThan(40);
    await quiet(page).catch(() => {});
    const [, down = 0, past = 0] = await at();
    expect(down).toBeGreaterThan(40);
    expect(past).toBeLessThan(10);
  });
}

test("the shadow of a card that is turning stays on the side away from the sun", async ({
  page,
}) => {
  await open(
    page,
    "css",
    `<style>@keyframes round { to { rotate: 360deg } }</style>
    <div id="card" data-depth="24" style="position:absolute;left:200px;top:200px;width:100px;height:100px;background:#fff;
      animation:round 4s linear infinite"></div>`,
  );
  // The offset as the page shows it: the element's own, turned by its angle.
  const falls = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.querySelector("#card") as Element);
      const [, x = "0", y = "0"] = /0\.7\) (-?[\d.]+)px (-?[\d.]+)px/.exec(style.boxShadow) ?? [];
      const angle = (Number.parseFloat(style.rotate) * Math.PI) / 180 || 0;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      return [Number(x) * c - Number(y) * s, Number(x) * s + Number(y) * c, angle] as const;
    });
  await expect.poll(async () => (await falls())[0]).toBeGreaterThan(15);
  const seen: number[] = [];
  for (let i = 0; i < 6; i++) {
    const [x, y, angle] = await falls();
    seen.push(angle);
    expect(x).toBeGreaterThan(15);
    expect(Math.abs(y)).toBeLessThan(12); // a frame or two late at most
    await page.waitForTimeout(300);
  }
  expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.5);
});
