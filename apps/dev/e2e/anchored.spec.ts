import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 21.1: on iOS Safari the page scrolls on its own thread and the
// lighting was redrawn a frame or two later, so with a fixed canvas the
// shadows slid off their elements while scrolling and snapped back. The
// canvas is now anchored to the document: between frames it scrolls with
// the page, and each drawn frame moves it to the scroll offset minus a
// margin. It never makes the page longer.
test("the overlay scrolls with the page between frames", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(800);
  const r = await page.evaluate(() => {
    const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
    const before = c.getBoundingClientRect().top;
    // The same task: no frame can run between the scroll and the read, as
    // when the browser scrolls ahead of the page's frames.
    window.scrollBy(0, 150);
    const during = c.getBoundingClientRect().top;
    return { before, during, scrolled: window.scrollY };
  });
  test.info().annotations.push({ type: "top", description: JSON.stringify(r) });
  expect(r.scrolled).toBe(150);
  // Fixed (before 21.1): during === before.
  expect(r.during).toBeCloseTo(r.before - 150, 0);
  // The next drawn frame keeps the viewport inside it, 48 px (ANCHOR_SLACK)
  // or more from each edge: with a mouse too since 2026-12-13 (the owner saw
  // unlit bands at the screen's edges while wheel-scrolling).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const r = document.querySelector("canvas[data-penumbra-overlay]")?.getBoundingClientRect();
        return r ? Math.min(-r.top, r.bottom - innerHeight) : -1;
      }),
    )
    .toBeGreaterThanOrEqual(47.5);
});

test("the anchored overlay doesn't make the page longer or wider", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  const size = () =>
    page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
    ]);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(800);
  const lit = await size();
  await page.evaluate(() =>
    (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
  );
  expect(await page.locator("canvas[data-penumbra-overlay]").count()).toBe(0);
  expect(await size()).toEqual(lit);
});

// On a touch screen the canvas reaches 96 px above and below the viewport
// and stays put while the viewport is inside it (roadmap 25.1): iPhone
// Safari showed the lighting sliding off its elements and snapping back
// with a canvas moved every frame (its new place and its new image can
// reach the screen a frame apart). With a mouse too, since 2026-12-13.
// Room to scroll a phone screen and more.
const tall = async (page: import("@playwright/test").Page) => {
  await page.evaluate(() => {
    document.body.style.minHeight = "3000px";
  });
  await page.waitForTimeout(800);
};

test.describe("on a touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("the canvas reaches 96 px above and below the viewport", async ({ page }) => {
    await waitForScene(page, "/robust.html");
    await page.waitForTimeout(800);
    const box = await page.locator("canvas[data-penumbra-overlay]").boundingBox();
    const height = await page.evaluate(() => window.innerHeight);
    expect(box?.y).toBeCloseTo(-96, 0);
    expect(box?.height).toBeCloseTo(height + 192, 0);
  });

  // The index page: the others are laid out wider than a phone, so the
  // browser zooms them out to a viewport as tall as the page.
  test("the canvas stays put while the page scrolls inside it", async ({ page }) => {
    await waitForScene(page, "/fixture.html");
    await tall(page);
    // Scroll 4 px a frame for 30 frames (120 px): before 25.1 every frame
    // moved the canvas (30 moves); now it moves once, when the viewport
    // comes within 48 px of its edge (after 48 px), leaving 144 px ahead.
    const r = await page.evaluate(async () => {
      const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
      const frame = () => new Promise(requestAnimationFrame);
      let moves = 0;
      let last = c.style.transform;
      for (let i = 0; i < 30; i++) {
        window.scrollBy(0, 4);
        await frame();
        await frame();
        if (c.style.transform !== last) moves++;
        last = c.style.transform;
      }
      const top = c.getBoundingClientRect().top;
      return { moves, top, scrolled: window.scrollY };
    });
    test.info().annotations.push({ type: "moves", description: JSON.stringify(r) });
    expect(r.scrolled).toBe(120);
    expect(r.moves).toBe(1);
    // Moved scrolling down: the viewport sits 48 px below the canvas's top.
    expect(r.top).toBeGreaterThanOrEqual(-48 - 72 - 0.5);
    expect(r.top).toBeLessThanOrEqual(-48 + 0.5);
  });

  // The canvas no longer moves with every scroll, but what is fixed to the
  // viewport must: the fixed header's shadow is redrawn under it.
  test("a fixed header's shadow stays under it while the canvas stays put", async ({ page }) => {
    await waitForScene(page, "/robust.html");
    await tall(page);
    const xs = [40, 120, 200, 280, 360];
    const strip = async () => {
      const px = await samplePixels(
        page,
        xs.flatMap((x) => [58, 62, 66].map((y) => [x, y] as [number, number])),
      );
      return (
        px.reduce((sum, [r, g, b]) => sum + 0.2126 * r + 0.7152 * g + 0.0722 * b, 0) / px.length
      );
    };
    const before = await strip();
    const moved = await page.evaluate(async () => {
      const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
      const t = c.style.transform;
      window.scrollBy(0, 30);
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return c.style.transform !== t;
    });
    await page.waitForTimeout(800);
    const after = await strip();
    test.info().annotations.push({ type: "luma", description: JSON.stringify({ before, after }) });
    expect(moved).toBe(false);
    expect(Math.abs(after - before)).toBeLessThanOrEqual(4);
  });

  // Roadmap 26.3: inside the still canvas the image already holds the
  // document there, so a page with nothing fixed to the viewport (no fixed
  // element, cursor or bar light, bounce) draws nothing while it scrolls.
  // Before: every scrolled frame redrew the lighting (20 of 20).
  const drawsWhileScrolling =
    (steps: number, by: number) =>
    async ({ page }: { page: import("@playwright/test").Page }) =>
      page.evaluate(
        async ([steps = 0, by = 0]) => {
          type P = { stats(): { frames: number } };
          const scene = (window as unknown as { penumbra: P }).penumbra;
          const frame = () => new Promise(requestAnimationFrame);
          await frame();
          await frame();
          const before = scene.stats().frames;
          for (let i = 0; i < steps; i++) {
            window.scrollBy(0, by);
            await frame();
          }
          await frame();
          return scene.stats().frames - before;
        },
        [steps, by],
      );
  test("a scroll inside the still canvas draws nothing", async ({ page }) => {
    await waitForScene(page, "/fixture.html");
    await tall(page);
    // 20 frames of 2 px: 40 px, inside the 48 px the canvas keeps ahead.
    const drawn = await drawsWhileScrolling(20, 2)({ page });
    test.info().annotations.push({ type: "drawn", description: String(drawn) });
    expect(drawn).toBeLessThanOrEqual(1);
  });

  test("with a fixed header the page still redraws while it scrolls", async ({ page }) => {
    await waitForScene(page, "/fixture.html");
    await page.evaluate(() => {
      const bar = document.createElement("header");
      bar.dataset.depth = "8";
      bar.style.cssText =
        "position: fixed; top: 0; left: 0; right: 0; height: 48px; background: #fff";
      document.body.append(bar);
    });
    await tall(page);
    const drawn = await drawsWhileScrolling(5, 2)({ page });
    test.info().annotations.push({ type: "drawn", description: String(drawn) });
    expect(drawn).toBeGreaterThanOrEqual(3);
  });
});
