import { expect, type Page, test } from "@playwright/test";
import { box, quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// createScene({ worker: true }): the GPU work runs in a worker on an
// OffscreenCanvas. It must draw what the main-thread renderer draws.

/** A grid of points over the cards, sampled once the frame has settled. */
async function grid(page: Page, selector: string): Promise<Rgb[]> {
  const b = await box(page, selector);
  const points: [number, number][] = [];
  for (let y = b.y - 30; y < b.bottom + 40; y += 9)
    for (let x = b.x - 30; x < b.right + 40; x += 9) points.push([x, y]);
  await page.waitForTimeout(500); // the worker draws asynchronously
  return samplePixels(page, points);
}

const maxDiff = (a: Rgb[], b: Rgb[]) =>
  Math.max(...a.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - (b[i]?.[c] ?? 0))))));

test("the worker renders the same shadows as the main thread", async ({ page }) => {
  await waitForScene(page, "/fixture.html?theme=light");
  const main = await grid(page, ".card");
  await waitForScene(page, "/fixture.html?theme=light&worker");
  expect(
    await page.evaluate(() => (window as unknown as { penumbra: { mode: string } }).penumbra.mode),
  ).toBe("webgpu");
  await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(1);
  // Dithering is per pixel and identical; allow 2 for rounding. The worker
  // draws asynchronously, and under a full parallel run its first frame can
  // take longer than grid()'s 500 ms: retry until it has drawn.
  await expect(async () => {
    expect(maxDiff(main, await grid(page, ".card"))).toBeLessThanOrEqual(2);
  }).toPass({ timeout: 45_000 });
});

test("on a dark page the worker caps shadows like the main thread (it gets the page colour)", async ({
  page,
}) => {
  await waitForScene(page, "/fixture.html?theme=dark");
  await page.waitForTimeout(500);
  const main = await grid(page, ".card");
  await waitForScene(page, "/fixture.html?theme=dark&worker");
  await expect(async () => {
    const worker = await grid(page, ".card");
    test.info().annotations.push({ type: "max diff", description: String(maxDiff(main, worker)) });
    expect(maxDiff(main, worker)).toBeLessThanOrEqual(2);
  }).toPass({ timeout: 45_000 });
});

test("bounce light works in the worker (its chunk loads there)", async ({ page }) => {
  await waitForScene(page, "/glow.html?quality=medium");
  await page.waitForTimeout(800);
  const main = await grid(page, "#near");
  await waitForScene(page, "/glow.html?quality=medium&worker");
  await page.waitForTimeout(800);
  expect(maxDiff(main, await grid(page, "#near"))).toBeLessThanOrEqual(2);
});

test("the worker follows scroll and DOM changes", async ({ page }) => {
  await waitForScene(page, "/fixture.html?theme=light&worker");
  const before = await grid(page, ".card");
  await page.evaluate(() => document.querySelector(".card")?.setAttribute("data-depth", "40"));
  await expect.poll(async () => maxDiff(before, await grid(page, ".card"))).toBeGreaterThan(10);
});

// Roadmap 7.5: in worker mode, quality "auto" at its floor spreads the
// draws out as the main-thread renderer does: the worker reports its draw
// interval and the main thread posts only every Nth animation frame.
test("auto in the worker spreads its draws out", async ({ page }) => {
  await waitForScene(page, "/fixture.html?theme=dark&worker&quality=auto");
  type S = { level: string; drawInterval: number; lastFrame: { frame: number } | null };
  const stats = () =>
    page.evaluate(() => (window as unknown as { penumbra: { stats(): S } }).penumbra.stats());
  const poke = () =>
    page.evaluate(() => {
      const w = window as unknown as {
        penumbra: { lights: unknown[]; setLights(l: unknown[]): void };
      };
      w.penumbra.setLights([...w.penumbra.lights]);
    });
  // SwiftShader takes hundreds of ms a frame: auto walks down to its floor.
  await expect(async () => {
    await poke();
    await page.waitForTimeout(100);
    const s = await stats();
    expect(s.level).toBe("low");
    expect(s.drawInterval).toBeGreaterThan(1);
  }).toPass({ timeout: 150_000 });

  // Change the scene every animation frame for 2 s: frames posted to the
  // worker go at most every interval-th one.
  const { rafs, posted, interval } = await page.evaluate(async () => {
    const w = window as unknown as {
      penumbra: {
        lights: unknown[];
        setLights(l: unknown[]): void;
        stats(): { drawInterval: number; lastFrame: { frame: number } | null };
      };
    };
    const first = w.penumbra.stats().lastFrame?.frame ?? 0;
    let rafs = 0;
    await new Promise<void>((done) => {
      const end = performance.now() + 2000;
      const tick = () => {
        rafs++;
        w.penumbra.setLights([...w.penumbra.lights]);
        if (performance.now() < end) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
    });
    const s = w.penumbra.stats();
    return { rafs, posted: (s.lastFrame?.frame ?? 0) - first, interval: s.drawInterval };
  });
  test.info().annotations.push({
    type: "paced",
    description: `${posted} frames posted in ${rafs} animation frames, every ${interval}`,
  });
  expect(posted).toBeGreaterThan(0);
  expect(posted).toBeLessThanOrEqual(Math.ceil(rafs / 2) + 1);
});

// A strict Content-Security-Policy without `worker-src blob:` makes the
// Worker constructor throw. The scene must render on the main thread
// instead (ADR 0007), not reject `ready` and stay "starting".
test("a worker the page may not start falls back to the main thread", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw new DOMException("Refused to create a worker (CSP)", "SecurityError");
      }
    } as unknown as typeof Worker;
  });
  await waitForScene(page, "/fixture.html?theme=light&worker");
  const state = await page.evaluate(() => {
    const s = (window as unknown as { penumbra: { mode: string; gpu: object | null } }).penumbra;
    return { mode: s.mode, mainThread: s.gpu !== null };
  });
  expect(state).toEqual({ mode: "webgpu", mainThread: true });
  await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(1);
});

// Roadmap 31: beams and their glow load their own code, in the worker too
// (an outline's path is read there, where there is no DOM).
test("a beam cut to an outline, and its glow, are the same in the worker", async ({ page }) => {
  const light = async () => {
    await page.evaluate(() => {
      const card = document.querySelector(".card")?.getBoundingClientRect();
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        {
          type: "beam",
          outline: "M0 0L20 0L10 30Z",
          x: (card?.left ?? 0) + 60,
          y: (card?.top ?? 0) + 40,
          opening: 260,
          strength: 0.7,
          color: "#ffb46b",
          glare: 0.6,
        },
      ]);
    });
    await page.evaluate(() =>
      (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
    );
  };
  await waitForScene(page, "/fixture.html?theme=dark");
  const plain = await grid(page, ".card");
  await light();
  await quiet(page);
  const main = await grid(page, ".card");
  expect(maxDiff(plain, main)).toBeGreaterThan(40);
  await waitForScene(page, "/fixture.html?theme=dark&worker");
  await light();
  await expect(async () => {
    expect(maxDiff(main, await grid(page, ".card"))).toBeLessThanOrEqual(2);
  }).toPass({ timeout: 45_000 });
});

// Roadmap 85 to 88: outlines are drawn on the page and sent over; curls are
// worked out in the worker's shaders.
test("cut-outs, glowing shapes and curled paper are the same in the worker", async ({ page }) => {
  const shot = async (query: string) => {
    await waitForScene(page, `/fixture.html?theme=light${query}`);
    await page.evaluate(() => {
      const stage = document.createElement("div");
      stage.id = "odd";
      stage.style.cssText =
        "position:absolute;inset:0;background:#e6e0d4;display:grid;grid-template-columns:repeat(3,150px);gap:60px;padding:50px;z-index:9";
      stage.innerHTML = `
        <div data-depth="12" style="height:120px;background:#fff;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)"></div>
        <div data-depth="12" style="height:120px;background:#fff;mask:radial-gradient(circle,#000 50px,#0000 51px)"></div>
        <div data-depth="12" data-material="emissive" style="height:120px;background:#ff5a8a;clip-path:circle(40%)"></div>
        <div data-depth="1" data-curl="22 bottom right" style="height:120px;background:#fff"></div>
        <div data-depth="2" data-curl="14" style="height:120px;background:#fff"></div>
        <div data-depth="12" style="height:90px;background:#fff;border-radius:50%"></div>`;
      document.body.append(stage);
    });
    return page.evaluate(
      () => (window as unknown as { penumbra: { gpu: unknown } }).penumbra.gpu !== null,
    );
  };
  expect(await shot("")).toBe(true);
  await quiet(page);
  const main = await grid(page, "#odd");
  // (There is something to compare: page, faces, shade and glow.)
  expect(new Set(main.map(String)).size).toBeGreaterThan(200);
  expect(await shot("&worker")).toBe(false); // the device is in the worker
  await expect(async () => {
    expect(maxDiff(main, await grid(page, "#odd"))).toBeLessThanOrEqual(3);
  }).toPass({ timeout: 45_000 });
});
