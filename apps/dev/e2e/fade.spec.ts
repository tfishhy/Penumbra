import { expect, test } from "@playwright/test";

// Owner request (2026-12-13): WebGPU's first lit frame comes a moment after
// the page (its shaders compile off the page's thread first), so the
// lighting fades in rather than popping in. Default 400 ms; fadeIn: false
// (here ?fade=0) shows it at once.
const opacities = async (page: import("@playwright/test").Page, path: string) => {
  await page.goto(path);
  await page.locator("#status[data-state='ready']").waitFor();
  // Sample the canvas's opacity every few ms from ready on, for 2 s (a
  // software compositor under load runs the 400 ms fade slowly).
  return page.evaluate(async () => {
    const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
    const out: number[] = [];
    const end = performance.now() + 2000;
    while (performance.now() < end) {
      out.push(Number(getComputedStyle(c).opacity));
      await new Promise((r) => setTimeout(r, 20));
    }
    return out;
  });
};

test("the lighting fades in on load", async ({ page }) => {
  const o = await opacities(page, "/?quality=medium");
  test
    .info()
    .annotations.push({ type: "opacity", description: o.map((v) => v.toFixed(2)).join(" ") });
  // Partly faded at some point between 0 and 1, and in full by the end.
  expect(o.some((v) => v > 0.05 && v < 0.95)).toBe(true);
  expect(o.at(-1)).toBe(1);
});

test("fadeIn: false shows the lighting at once", async ({ page }) => {
  const o = await opacities(page, "/?quality=medium&fade=0");
  expect(o.every((v) => v === 1)).toBe(true);
});

test("no fade under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const o = await opacities(page, "/?quality=medium");
  expect(o.every((v) => v === 1)).toBe(true);
});
