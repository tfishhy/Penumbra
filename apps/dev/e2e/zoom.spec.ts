import { expect, type Page, test } from "@playwright/test";
import { quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 44.2: CSS zoom, and pages that read right to left.
test.use({ viewport: { width: 900, height: 600 } });

const GRID = Array.from({ length: 60 * 40 }, (_, i): [number, number] => [
  7 + 15 * (i % 60),
  7 + 15 * Math.floor(i / 60),
]);
const LIGHTS = [
  { type: "directional", angle: 150, elevation: 45, strength: 0.6, softness: 0.3 },
  { type: "ambient", strength: 0.3 },
];
/** Cards at `k` times their size, the page zoomed by `zoom` on `on`. */
async function open(page: Page, k: number, on: "html" | "body", zoom: number, query = "") {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
  await page.evaluate(
    ({ k, on, zoom, lights }) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.style.cssText = "position:absolute;left:0;top:0;margin:0;padding:0";
      const card = (x: number, y: number, w: number, h: number, r: number, more = "") =>
        `<div data-depth="16" style="position:absolute;left:${x * k}px;top:${y * k}px;width:${w * k}px;height:${h * k}px;border-radius:${r * k}px;background:#fff;${more}"></div>`;
      stage.innerHTML =
        card(40, 40, 200, 90, 30) +
        card(320, 60, 160, 80, 12, "transform:rotate(20deg)") +
        `<div style="position:absolute;left:${60 * k}px;top:${200 * k}px;width:${180 * k}px;height:${90 * k}px;overflow:hidden">${card(20, 20, 300, 40, 8)}</div>` +
        card(300, 220, 180, 50, 25, "position:fixed");
      if (on === "html") document.documentElement.style.zoom = String(zoom);
      else document.body.style.zoom = String(zoom);
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    },
    { k, on, zoom, lights: LIGHTS },
  );
  await page.waitForTimeout(300);
  await quiet(page);
}

for (const on of ["html", "body"] as const)
  for (const query of ["", "&renderer=css"])
    test(`zoom on ${on} is the page at that size${query && ", without WebGPU"}`, async ({
      page,
    }) => {
      await open(page, 1.5, on, 1, query);
      const sized = await samplePixels(page, GRID);
      await open(page, 1, on, 1.5, query);
      const zoomed = await samplePixels(page, GRID);
      const off = sized.map((c: Rgb, i) =>
        Math.max(...c.map((v, k) => Math.abs(v - (zoomed[i]?.[k] ?? 0)))),
      );
      const over = off.filter((v) => v > 12).length / off.length;
      test.info().annotations.push({
        type: "off",
        description: `${(100 * over).toFixed(2)} % over 12, most ${Math.max(...off)}`,
      });
      // Heights are px of the screen. The fallback's shadows are the elements'
      // own, which the browser zooms: there it is only roughly the same.
      expect(over).toBeLessThan(query ? 0.06 : 0.01);
    });

for (const query of ["", "&renderer=css"])
  test(`right to left, scrolled sideways: shadows stay on their elements${query && ", without WebGPU"}`, async ({
    page,
  }) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      document.documentElement.dir = "rtl";
      const stage = document.querySelector<HTMLElement>(".stage");
      if (stage) stage.className = "";
      if (stage)
        stage.innerHTML = `<div style="width:2000px;height:1500px;position:relative"><div id="card" data-depth="20" style="position:absolute;right:1100px;top:300px;width:200px;height:120px;background:#fff"></div></div>`;
      window.scrollTo(-700, 150);
    });
    await page.waitForTimeout(300);
    await quiet(page);
    const at = await page.evaluate(() => {
      const r = (document.querySelector("#card") as HTMLElement).getBoundingClientRect();
      return { right: r.right, bottom: r.bottom, x: window.scrollX };
    });
    expect(at.x).toBeLessThan(-600);
    // The lab's sun throws shadows down and to one side: below is in it.
    const [below = [0, 0, 0], away = [0, 0, 0]] = await samplePixels(page, [
      [at.right - 100, at.bottom + 5],
      [at.right - 100, at.bottom + 160],
    ]);
    test.info().annotations.push({ type: "shadow", description: `${below} / ${away}` });
    expect(away[1] - below[1]).toBeGreaterThan(15);
  });
