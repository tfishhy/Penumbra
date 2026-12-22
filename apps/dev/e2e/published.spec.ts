import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { samplePixels } from "./pixels.ts";

// The pages of this app are built from the source. What people install is
// packages/core/dist, whose shaders are minified, their names shortened: a
// feature can work here and not there (roadmap 46.4).
const DIST = join(import.meta.dirname, "../../../packages/core/dist");
test.use({ viewport: { width: 900, height: 600 } });

async function open(page: Page, scene: object, markup = "") {
  const wrong: string[] = [];
  page.on("pageerror", (e) => wrong.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") wrong.push(m.text());
  });
  await page.route("**/published/*", async (route) => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    if (name === "page.html")
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><title>Published</title><link rel="icon" href="data:,">
          <body style="margin:0;height:600px;background:#14151c">${markup}
          <script type="module">
            import { createScene } from "./index.js";
            window.penumbra = createScene(${JSON.stringify(scene)});
            await window.penumbra.ready;
            document.body.dataset.ready = window.penumbra.mode ?? "";
          </script>`,
      });
    return route.fulfill({
      contentType: "text/javascript",
      body: await readFile(join(DIST, name), "utf8"),
    });
  });
  await page.goto("/published/page.html");
  await page.waitForSelector("body[data-ready]", { timeout: 30_000 });
  await quietly(page);
  return wrong;
}
const TUBE = { type: "tube", x1: 200, y1: 300, x2: 700, y2: 300, height: 60, intensity: 1.5 };

test("the published build shows a light of two colours", async ({ page }) => {
  const wrong = await open(page, {
    theme: "dark",
    lights: [{ ...TUBE, color: "#ff3030", colorEnd: "#3050ff", glare: 0.8 }],
  });
  const [left = [0, 0, 0], right = [0, 0, 0]] = await samplePixels(page, [
    [210, 330],
    [690, 330],
  ]);
  expect(left[0] - left[2]).toBeGreaterThan(20);
  expect(right[2] - right[0]).toBeGreaterThan(20);
  expect(wrong).toEqual([]);
});

test("every part of the published build that loads later works", async ({ page }) => {
  const box = (x: number, y: number, more: string) =>
    `<div data-depth="12" style="position:absolute;left:${x}px;top:${y}px;width:120px;height:80px;border-radius:12px;background:#8a90a8" ${more}></div>`;
  const wrong = await open(
    page,
    {
      theme: "dark",
      night: 0.5,
      floor: { gloss: 0.5 },
      grounded: true,
      lights: [
        {
          type: "beam",
          x: 450,
          y: 60,
          angle: 180,
          opening: 80,
          spread: 40,
          radius: 500,
          haze: 0.4,
        },
        {
          type: "point",
          x: 200,
          y: 400,
          glare: 0.6,
          haze: 0.3,
          pattern: { shape: "blinds" },
          flicker: 0.3,
          startUp: "neon",
        },
        { type: "cursor", intensity: 0.5 },
      ],
    },
    box(40, 40, 'data-material="glass"') +
      box(200, 40, 'data-material="emissive"') +
      box(360, 200, 'data-material="gloss" data-roughness="0.4" data-metalness="0.5"') +
      box(520, 200, 'data-material="velvet"') +
      box(680, 40, 'data-light="#ff4fa0 #4f8bff" data-glare="0.5" data-light-start="bulb"') +
      box(680, 200, 'data-depth-hover="30"') +
      `<h1 data-depth="10" data-depth-shape="text" style="position:absolute;left:60px;top:420px;font-size:60px;color:#eee">Letters</h1>`,
  );
  await page.mouse.move(420, 240);
  await quietly(page);
  expect(wrong).toEqual([]);
  const mode = await page.evaluate(() => document.body.dataset.ready);
  expect(mode).toBe("webgpu");
});

/** Until its shaders are in (it never rests: it has a light that flickers). */
const quietly = (page: Page) =>
  page.evaluate(async () => {
    const { penumbra } = window as unknown as { penumbra: { settled(): Promise<void> } };
    for (let i = 0; i < 4; i++) {
      await penumbra.settled();
      await new Promise((r) => setTimeout(r, 400));
    }
  });
