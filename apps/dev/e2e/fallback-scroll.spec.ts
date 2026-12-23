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

// A texture is drawn by where its element is from the lamp, and a scroll
// moves neither on the page: nothing has to be read or drawn again.
test("textures are not worked out again on every scroll frame under a lamp", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=candle&flicker=0&haze=0&renderer=css");
  const reads = await page.evaluate(async () => {
    document.body.style.minHeight = "3000px";
    for (const el of document.querySelectorAll("[data-depth]"))
      el.setAttribute("data-texture", "leather");
    document.documentElement.style.backgroundColor = "#ddd";
    await new Promise((r) => setTimeout(r, 1000)); // the texture code loads
    const styled = document.querySelectorAll("[data-penumbra-grain]").length;
    let count = 0;
    const real = window.getComputedStyle;
    window.getComputedStyle = (...args) => {
      count++;
      return real(...args);
    };
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    // Twice: on a slow machine something of the page's start may still come in, once.
    const counts: number[] = [];
    for (const from of [0, 120]) {
      count = 0;
      for (let i = 1; i <= 10; i++) {
        window.scrollTo(0, from + i * 12);
        await frame();
        await frame();
      }
      counts.push(count);
      await new Promise((r) => setTimeout(r, 400));
    }
    window.getComputedStyle = real;
    return { styled, count: Math.min(...counts), y: window.scrollY };
  });
  expect(reads.styled).toBeGreaterThan(0);
  expect(reads.y).toBe(240);
  expect(reads.count).toBe(0);
});
