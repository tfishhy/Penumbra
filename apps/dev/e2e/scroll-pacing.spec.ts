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

type Scene = { destroy(): void; setNight(n: number): void };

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

async function measure(page: Page, path: string, night: boolean, frames: number) {
  await waitForScene(page, path);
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
    const { on, off } = await measure(page, `/lab.html?${query}&renderer=css`, night, 30);
    const line = `${name} css: ${on.perFrameMs.toFixed(1)} ms/frame (off ${off.perFrameMs.toFixed(1)}), ${on.styles} style recalcs, ${on.layouts} layouts in 30 frames`;
    test.info().annotations.push({ type: "pacing", description: line });
    console.log(line);
    expect(on.styles).toBe(0);
    expect(on.layouts).toBe(0);
  });
}

// The WebGPU path on a touch screen (the owner's iPhone): the canvas now
// stays put while the page scrolls inside it, where before every frame
// moved it (a style write each frame). SwiftShader draws a frame in
// hundreds of ms, so 10 frames, and only the counts are asserted; the GPU
// budget needs real hardware. The index page: the others are laid out
// wider than a phone and don't scroll there.
test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("scrolling with WebGPU restyles at most once", async ({ page }) => {
    test.setTimeout(120_000);
    const { on, off } = await measure(page, "/fixture.html", false, 10);
    const line = `index webgpu (touch): ${on.perFrameMs.toFixed(1)} ms/frame (off ${off.perFrameMs.toFixed(1)}), ${on.styles} style recalcs, ${on.layouts} layouts in 10 frames`;
    test.info().annotations.push({ type: "pacing", description: line });
    console.log(line);
    // 80 px of scrolling: the canvas moves once (past 48 px).
    expect(on.styles).toBeLessThanOrEqual(2);
  });
});
