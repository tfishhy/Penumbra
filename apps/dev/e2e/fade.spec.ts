import { expect, type Page, test } from "@playwright/test";
import { samplePixels } from "./pixels.ts";

// Owner request (2026-12-13): WebGPU's first lit frame comes a moment after
// the page (its shaders compile off the page's thread first), so the
// lighting fades in rather than popping in: its strength (a shader uniform)
// ramps from 0 to 1 over 120 ms, and <html> has data-penumbra-lit after it.
// fadeIn: false (here ?fade=0) and reduced motion show it at once.
const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Whether the lighting was still coming after two frames, and the page's look before and after. */
async function load(page: Page, path: string) {
  // Held from the start: the fade's frames run only when the test moves
  // time on, 16 ms apart (in software real frames come ~1 s apart, and the
  // engine then skips the fade: too slow to show it smoothly).
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await page.goto(path);
  await page.locator("#status[data-state='ready']").waitFor();
  const lit = () => page.evaluate(() => document.documentElement.hasAttribute("data-penumbra-lit"));
  // Below the dev page's first card: its shadow, once lit.
  const card = await page.locator(".card").first().boundingBox();
  if (!card) throw new Error("no card");
  const at: [number, number] = [card.x + card.width / 2, card.y + card.height + 8];
  await page.clock.runFor(16); // the fade's first frame: strength ≈ 0
  await page.clock.runFor(16);
  const fading = !(await lit());
  const [start = []] = await samplePixels(page, [at]);
  await page.clock.fastForward(1000);
  await page.clock.runFor(32);
  const [end = []] = await samplePixels(page, [at]);
  const done = await lit();
  return { fading, start: luma(start), end: luma(end), done };
}

test("the lighting fades in on load", async ({ page }) => {
  const r = await load(page, "/fixture.html?quality=medium&theme=light");
  test.info().annotations.push({ type: "fade", description: JSON.stringify(r) });
  expect(r.fading).toBe(true);
  expect(r.done).toBe(true);
  // At its start the shadow isn't there yet; at the end it is.
  expect(r.end).toBeLessThan(r.start - 4);
});

test("fadeIn: false shows the lighting at once", async ({ page }) => {
  const r = await load(page, "/fixture.html?quality=medium&theme=light&fade=0");
  expect(r.fading).toBe(false);
  expect(Math.abs(r.end - r.start)).toBeLessThanOrEqual(2);
});

test("no fade under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const r = await load(page, "/fixture.html?quality=medium&theme=light");
  expect(r.fading).toBe(false);
});
