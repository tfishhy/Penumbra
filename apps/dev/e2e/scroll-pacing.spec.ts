import { expect, type Page, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Roadmap 25.1: the owner reported choppy scrolling. 24.3 timed only the
// fallback's own JS per scroll frame; this measures the whole main thread
// (Chromium's Performance metrics: TaskDuration is script, style, layout,
// paint and the rest) over 30 scrolled frames, with the engine on and then
// destroyed on the same page.
//
// Before 25.1 the fallback rewrote its layers' rules on every scroll frame
// (their pools were in viewport px under fixed layers), so the page was
// restyled and the layers' masks repainted every frame: 29 style recalcs in
// 30 frames, 33 ms of main thread a frame on the lab's lamp and 66 ms with
// night on (SwiftShader, software paint). The layers now sit in the
// document and stay put while the page scrolls: no restyle at all.
//
// Times here are noisy (software paint, one CPU shared with the GPU
// process): they are recorded, not asserted. The counts are exact.

type Scene = { destroy(): void; setNight(n: number): void; setLights(l: object[]): void };

async function scrollFrames(page: Page, frames: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () =>
    Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]),
    );
  const a = await metrics();
  await page.evaluate(async (frames) => {
    for (let i = 1; i <= frames; i++) {
      window.scrollTo(0, i * 8);
      await new Promise(requestAnimationFrame);
    }
  }, frames);
  const b = await metrics();
  await cdp.detach();
  const d = (k: string) => (b[k] ?? 0) - (a[k] ?? 0);
  return {
    perFrameMs: (d("TaskDuration") * 1000) / frames,
    styles: d("RecalcStyleCount"),
    layouts: d("LayoutCount"),
  };
}

/** What stays on the screen costs a scroll something of its own (the last test here). */
const withoutBar = (page: Page) =>
  page.evaluate(() => document.querySelector("#toolbar")?.remove());

async function measure(page: Page, path: string, night: boolean, frames: number) {
  await waitForScene(page, path);
  await withoutBar(page);
  await page.evaluate((night) => {
    document.body.style.minHeight = "3000px";
    if (night) (window as unknown as { penumbra: Scene }).penumbra.setNight(0.8);
  }, night);
  await page.waitForTimeout(500);
  const on = await scrollFrames(page, frames);
  await page.evaluate(() => (window as unknown as { penumbra: Scene }).penumbra.destroy());
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const off = await scrollFrames(page, frames);
  return { on, off };
}

for (const [name, query, night] of [
  ["the lab's lamp", "light=lamp&haze=0", false],
  ["the lab's lamp at night", "light=lamp&haze=0", true],
  ["the lab's tube", "light=tube&haze=0", false],
  // 26.1: a cursor light with no pointer on the page, as on a phone.
  ["the lab's cursor light, waiting for a pointer", "light=cursor&haze=0", false],
] as const) {
  test(`scrolling ${name} without WebGPU restyles nothing`, async ({ page }) => {
    // No pointer on the page, whatever the browser: Chromium can send a
    // move of its own after a layout, and the cursor light would follow it.
    await page.addInitScript(() =>
      window.addEventListener("pointermove", (e) => e.stopImmediatePropagation(), true),
    );
    const { on, off } = await measure(page, `/lab.html?${query}&renderer=css`, night, 30);
    const line = `${name} css: ${on.perFrameMs.toFixed(1)} ms/frame (off ${off.perFrameMs.toFixed(1)}), ${on.styles} style recalcs, ${on.layouts} layouts in 30 frames`;
    test.info().annotations.push({ type: "pacing", description: line });
    console.log(line);
    expect(on.styles).toBe(0);
    expect(on.layouts).toBe(0);
  });
}

// Roadmap 26.1: a cursor's or a bar's pool follows the viewport. It sat in
// the same layer as the page's pools, so the layers were rewritten on every
// scroll frame (29 times in 30). It is now in a fixed part of its own. What
// still changes is the shadow of an element within the light's reach: the
// light moves over the page, so the shadow must. Out of its reach (the
// second case) nothing is restyled at all.
for (const [name, query, reach] of [
  ["the lab's cursor", "light=cursor", 900],
  ["a cursor away from the cards", "light=cursor", 120],
  ["the lab's cursor at night", "light=cursor&night", 900],
  ["the lab's overhead bar", "light=overhead", 0],
] as const) {
  test(`scrolling under ${name} without WebGPU leaves the layers alone`, async ({ page }) => {
    await waitForScene(page, `/lab.html?${query}&haze=0&renderer=css`);
    await withoutBar(page);
    await page.mouse.move(1270, 700);
    await page.evaluate(
      ([reach, night]) => {
        document.body.style.minHeight = "3000px";
        const scene = (window as unknown as { penumbra: Scene }).penumbra;
        if (reach) scene.setLights([{ type: "cursor", height: 80, radius: reach }]);
        if (night) scene.setNight(0.8);
        const w = window as unknown as { layerWrites: number };
        w.layerWrites = 0;
        const sheet = document.querySelector("style[data-penumbra-night]");
        if (!sheet) throw new Error("no layers");
        setTimeout(() => {
          new MutationObserver((l) => {
            w.layerWrites += l.length;
          }).observe(sheet, { childList: true, characterData: true, subtree: true });
        }, 300);
      },
      [reach, query.includes("night")] as const,
    );
    await page.waitForTimeout(600);
    const on = await scrollFrames(page, 30);
    const writes = await page.evaluate(
      () => (window as unknown as { layerWrites: number }).layerWrites,
    );
    const line = `${name} css: ${on.perFrameMs.toFixed(1)} ms/frame, ${writes} layer writes, ${on.styles} style recalcs in 30 frames`;
    test.info().annotations.push({ type: "pacing", description: line });
    console.log(line);
    expect(writes).toBe(0);
    if (reach === 120) expect(on.styles).toBe(0);
  });
}

// Roadmap 105.2: under a bar the lamp's layers are patched in a band round it, which
// follows in steps. That sets two styles each time, and never writes the layers.
test("scrolling under a bar without WebGPU moves its band, and no more", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&haze=0&renderer=css");
  await expect.poll(() => page.locator("[data-penumbra-patch]").count()).toBeGreaterThan(0);
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
  });
  await page.waitForTimeout(600);
  const rules = () =>
    page.evaluate(() => document.querySelector("style[data-penumbra-night]")?.textContent);
  const before = await rules();
  const on = await scrollFrames(page, 30);
  test.info().annotations.push({
    type: "pacing",
    description: `${on.perFrameMs.toFixed(1)} ms/frame, ${on.styles} style recalcs in 240 px`,
  });
  expect(await rules()).toBe(before);
  expect(on.styles).toBeLessThanOrEqual(5); // each 72 px, and one to begin with
});

// The WebGPU path on a touch screen (the owner's iPhone): the canvas now
// stays put while the page scrolls inside it, where before every frame
// moved it (a style write each frame). SwiftShader draws a frame in
// hundreds of ms, so 10 frames, and only the counts are asserted; the GPU
// budget needs real hardware. The index page: the others are laid out
// wider than a phone and don't scroll there.
test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("scrolling with WebGPU restyles at most once", async ({ page }) => {
    const { on, off } = await measure(page, "/fixture.html", false, 10);
    const line = `index webgpu (touch): ${on.perFrameMs.toFixed(1)} ms/frame (off ${off.perFrameMs.toFixed(1)}), ${on.styles} style recalcs, ${on.layouts} layouts in 10 frames`;
    test.info().annotations.push({ type: "pacing", description: line });
    console.log(line);
    // 80 px of scrolling: the canvas moves once (past 48 px).
    expect(on.styles).toBeLessThanOrEqual(2);
  });
});
