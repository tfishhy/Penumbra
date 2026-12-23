import { expect, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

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

// The owner's report: scrolling fast, the lighting arrived late, an unlit
// band at the screen's leading edge. What a frame places reaches the screen
// a frame or two later, so each frame's viewport is compared with where the
// canvas was two frames before. Before: the canvas moved only with 48 px
// left, whatever the speed.
test("a fast scroll never outruns the canvas", async ({ page }) => {
  // A small window: software draws a frame of a full one in about a second.
  await page.setViewportSize({ width: 480, height: 320 });
  await waitForScene(page, "/fixture.html");
  await page.evaluate(() => {
    document.body.style.minHeight = "12000px";
  });
  await page.waitForTimeout(800);
  const band = await page.evaluate(async () => {
    const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
    const frame = () => new Promise(requestAnimationFrame);
    const tops: number[] = [];
    let worst = 0;
    const step = async (v: number) => {
      window.scrollBy({ top: v, behavior: "instant" });
      await frame();
      await frame();
      tops.push(c.getBoundingClientRect().top + scrollY);
      const shown = tops[tops.length - 3];
      if (shown === undefined) return;
      worst = Math.max(worst, shown - scrollY, scrollY + innerHeight - shown - c.offsetHeight);
    };
    for (let i = 1; i <= 14; i++) await step(Math.min(i * 15, 100));
    for (let i = 1; i <= 10; i++) await step(-Math.min(i * 15, 100));
    return worst;
  });
  test.info().annotations.push({ type: "unlit band, px", description: String(band) });
  console.log("unlit band px", band);
  expect(band).toBeLessThanOrEqual(0);
});

// While a light animates over a still page, only the part of the canvas near
// the viewport is drawn; the whole of it is drawn once the light rests. So
// a scroll that starts after an animation, before the page's next frame
// (held here), shows the same pixels as on a page that never animated.
test("the canvas outside the viewport catches up after an animation", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 });
  const points = [40, 120, 200, 280, 360, 440].flatMap((x) =>
    [180, 240, 300].map((y) => [x, y] as [number, number]),
  );
  const run = async (animate: boolean) => {
    await waitForScene(page, "/fixture.html");
    await page.evaluate(() => {
      document.body.style.minHeight = "3000px";
    });
    await page.waitForTimeout(2500); // the load's own frames are done
    await page.evaluate(async (animate) => {
      type P = { setLights(l: unknown[]): void };
      const scene = (window as unknown as { penumbra: P }).penumbra;
      const at = (x: number) =>
        scene.setLights([{ type: "point", x, y: 420, height: 160, intensity: 1, strength: 0.8 }]);
      // Frames within 100 ms of each other count as an animation; software
      // frames take longer than that, so the engine's clock runs slow.
      const now = performance.now.bind(performance);
      if (animate) performance.now = () => now() / 50;
      if (animate)
        for (let i = 0; i < 12; i++) {
          at(20 + i * 10);
          await new Promise(requestAnimationFrame);
        }
      at(420);
    }, animate);
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      window.requestAnimationFrame = () => 0;
      window.scrollTo(0, 220);
    });
    await page.waitForTimeout(600);
    // The first capture can still hold a frame from before the last one
    // (software queues several): read the second.
    await page.screenshot();
    return samplePixels(page, points);
  };
  const moved = await run(true);
  const fresh = await run(false);
  const worst = Math.max(
    ...moved.flatMap((c, i) => c.map((v, k) => Math.abs(v - (fresh[i]?.[k] ?? 0)))),
  );
  test.info().annotations.push({ type: "worst difference", description: String(worst) });
  console.log("worst difference", worst);
  expect(worst).toBeLessThanOrEqual(2);
});

// On a touch screen the canvas reaches 256 px past the viewport in all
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
  // At the top of the page all of that is below: nothing is above to light.
  test("the canvas reaches 256 px past the viewport, all below at the top", async ({ page }) => {
    await waitForScene(page, "/robust.html");
    await page.waitForTimeout(800);
    const box = await page.locator("canvas[data-penumbra-overlay]").boundingBox();
    const height = await page.evaluate(() => window.innerHeight);
    expect(box?.y).toBeCloseTo(0, 0);
    expect(box?.height).toBeCloseTo(height + 256, 0);
  });

  // The index page: the others are laid out wider than a phone, so the
  // browser zooms them out to a viewport as tall as the page.
  test("the canvas stays put while the page scrolls inside it", async ({ page }) => {
    await waitForScene(page, "/fixture.html");
    await tall(page);
    // Scroll 10 px a frame for 30 frames (300 px): before 25.1 every frame
    // moved the canvas (30 moves); now it moves once, when the viewport
    // comes within 48 px of its edge (after 208 px).
    const r = await page.evaluate(async () => {
      const c = document.querySelector("canvas[data-penumbra-overlay]") as HTMLCanvasElement;
      const frame = () => new Promise(requestAnimationFrame);
      let moves = 0;
      let last = c.style.transform;
      for (let i = 0; i < 30; i++) {
        window.scrollBy(0, 10);
        await frame();
        await frame();
        if (c.style.transform !== last) moves++;
        last = c.style.transform;
      }
      const top = c.getBoundingClientRect().top;
      return { moves, top, scrolled: window.scrollY };
    });
    test.info().annotations.push({ type: "moves", description: JSON.stringify(r) });
    expect(r.scrolled).toBe(300);
    expect(r.moves).toBe(1);
    // Moved scrolling down: the viewport sits 48 px below the canvas's top.
    expect(r.top).toBeGreaterThanOrEqual(-48 - 92 - 10 - 0.5);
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
    // (Fixed, and over the cards: what they are lit by has a hole there, which
    // stays with the screen. Roadmap 102.3.)
    await page.evaluate(() => document.querySelector("#controls")?.remove());
    await quiet(page);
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
