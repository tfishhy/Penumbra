import { expect, type Page, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 38.1: the lights of Phases 34 to 37, drawn by the worker.
test.use({ viewport: { width: 900, height: 600 } });

const PAGE = `<h2 data-depth="8" data-depth-shape="text" data-light="#ff4fa0 #4f8bff" data-glare="0.8 60" style="position:absolute;left:60px;top:40px;margin:0;color:#ffe6f4;font:700 80px/1.2 Arial,sans-serif">Open</h2>
  <div data-depth="10" style="position:absolute;left:420px;top:90px;width:180px;height:110px;border-radius:14px;background:#26262e"></div>
  <div id="list" style="position:absolute;left:660px;top:60px;width:4px;height:460px"></div>`;
const LIGHTS = [
  { type: "tube", x1: 80, y1: 400, x2: 560, y2: 400, color: "#ff3030", colorEnd: "#3060ff" },
  { type: "point", at: "#list", along: "scroll", size: 16, height: 90, radius: 300, glare: 0.5 },
  { type: "ambient", strength: 0.25 },
];
const GRID = Array.from({ length: 45 * 30 }, (_, i): [number, number] => [
  10 + 20 * (i % 45),
  10 + 20 * Math.floor(i / 45),
]);

async function open(page: Page, worker: boolean) {
  await waitForScene(page, `/fixture.html?theme=dark${worker ? "&worker" : ""}`);
  await page.evaluate(
    async ([html, lights]) => {
      // Not the engine's canvas, which the worker's is in the body too.
      for (const el of [...document.body.children])
        if (!el.matches("canvas, script, style, [data-penumbra-overlay-anchor]")) el.remove();
      document.body.insertAdjacentHTML("afterbegin", html as string);
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: unknown): void; settled(): Promise<void> };
      };
      penumbra.setLights(lights);
      // Once for the lights; once more for what a frame then finds on the page.
      await penumbra.settled();
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      await penumbra.settled();
    },
    [PAGE, LIGHTS] as const,
  );
}

test("two colours, glowing letters and a light along a list look the same", async ({ page }) => {
  await open(page, false);
  await page.waitForTimeout(2500);
  const main = await samplePixels(page, GRID);
  await open(page, true);
  let worst = 0;
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/wk-main.png` });
  await expect(async () => {
    const worker = await samplePixels(page, GRID);
    const off = main.map((c: Rgb, i) =>
      Math.max(...c.map((v, k) => Math.abs(v - (worker[i]?.[k] ?? 0)))),
    );
    worst = Math.max(...off);
    expect(worst).toBeLessThanOrEqual(2);
  }).toPass({ timeout: 45_000 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/wk-w.png` });
  test.info().annotations.push({ type: "most", description: String(worst) });
});

test("settled() waits for the worker's shaders", async ({ page }) => {
  await open(page, true);
  // Nothing more comes: what is on screen now is the finished picture.
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
  await page.waitForTimeout(400);
  const now = await samplePixels(page, GRID);
  await page.waitForTimeout(3000);
  const later = await samplePixels(page, GRID);
  const off = now.map((c: Rgb, i) =>
    Math.max(...c.map((v, k) => Math.abs(v - (later[i]?.[k] ?? 0)))),
  );
  expect(Math.max(...off)).toBeLessThanOrEqual(2);
});

test("a sign on the page waits for the light before it strikes", async ({ page }) => {
  // On the page from the start: its start-up must not run out while the
  // worker still compiles.
  await page.addInitScript(() => {
    const w = window as unknown as { begun: number; ready: number };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = animate.apply(this, args);
      const play = a.play.bind(a);
      a.play = () => {
        w.begun ??= performance.now();
        play();
      };
      return a;
    };
    document.addEventListener("DOMContentLoaded", () => {
      const status = document.querySelector("#status");
      new MutationObserver(() => {
        if (status?.getAttribute("data-state") === "ready") w.ready ??= performance.now();
      }).observe(document.body, { attributes: true, subtree: true });
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div data-depth="8" data-light="#ff7a1f" data-light-start="neon" style="position:absolute;left:300px;top:300px;width:100px;height:60px"></div>`,
      );
    });
  });
  await waitForScene(page, "/fixture.html?theme=dark&worker");
  const times = () =>
    page.evaluate(() => {
      const w = window as unknown as { begun?: number; ready?: number };
      return [w.begun ?? 0, w.ready ?? 0] as const;
    });
  await expect.poll(async () => (await times())[0], { timeout: 45_000 }).toBeGreaterThan(0);
  const [begun, ready] = await times();
  test.info().annotations.push({ type: "begun", description: `${begun}, ready ${ready}` });
  console.log(`begun ${begun.toFixed(0)}, ready ${ready.toFixed(0)}`);
  // (The scene is ready a moment before the page says so.)
  expect(begun).toBeGreaterThan(ready - 100);
});
