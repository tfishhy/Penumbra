import { expect, type Page, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Roadmap 24.3: with a lamp on, or a coloured sun since 23.2, the CSS
// fallback repaints on every scroll frame: it rewrites the pool and tint
// layers (up to 48 SVG mask cut-outs) and each element's lamp shadow. The
// brief's budget is ≤ 1 ms of main-thread JS per frame. The renderer
// reports its own repaint time in stats().lastFrame.cpuMs; the median over
// 20 scrolled frames must stay within budget.
type Stats = { lastFrame: { frame: number; cpuMs: number } | null };

async function scrollCost(page: Page, path: string) {
  await waitForScene(page, path);
  return page.evaluate(async () => {
    const scene = (window as unknown as { penumbra: { stats(): Stats } }).penumbra;
    // The lab fills the viewport: make the page tall enough to scroll.
    document.body.style.minHeight = "3000px";
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    await frame();
    await frame();
    const ms: number[] = [];
    for (let i = 1; i <= 20; i++) {
      const before = scene.stats().lastFrame?.frame ?? 0;
      window.scrollTo(0, i * 12);
      await frame();
      await frame();
      const last = scene.stats().lastFrame;
      if (last && last.frame > before) ms.push(last.cpuMs);
    }
    ms.sort((a, b) => a - b);
    return { frames: ms.length, median: ms[Math.floor(ms.length / 2)] ?? 0, max: ms.at(-1) ?? 0 };
  });
}

for (const [name, query] of [
  ["a coloured sun", "light=time&time=17.5"],
  ["a warm lamp", "light=candle&flicker=0"],
] as const) {
  test(`the fallback repaints within 1 ms per scroll frame under ${name}`, async ({ page }) => {
    const cost = await scrollCost(page, `/lab.html?${query}&haze=0&renderer=css`);
    test.info().annotations.push({
      type: "repaint ms",
      description: `${name}: ${cost.frames} frames, median ${cost.median.toFixed(3)} max ${cost.max.toFixed(3)}`,
    });
    console.log(test.info().annotations.at(-1)?.description);
    expect(cost.frames).toBeGreaterThanOrEqual(15); // it repaints on scroll
    expect(cost.median).toBeLessThanOrEqual(1);
  });
}
