import type { Page } from "@playwright/test";

export type Rgb = [number, number, number];

/**
 * Take one screenshot and read the RGB of several CSS-pixel points from it.
 * The PNG is decoded inside the browser (no image library needed).
 */
export async function samplePixels(page: Page, points: [number, number][]): Promise<Rgb[]> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0);
      // The screenshot is what is on screen (the visual viewport) in device
      // px. Not bitmap.width / innerWidth: on a phone page wider than the
      // screen innerWidth is the widened layout viewport (760 on a 390 px
      // screen), and visualViewport.width leaves out a desktop scrollbar.
      const v = window.visualViewport;
      const scale = window.devicePixelRatio * (v?.scale ?? 1); // screenshot px per CSS px
      const ox = v?.offsetLeft ?? 0;
      const oy = v?.offsetTop ?? 0;
      // One getImageData for the whole image, then index into it: per-point
      // calls are far too slow for dense grids.
      const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      return points.map(([x, y]) => {
        const i = (Math.floor((y - oy) * scale) * bitmap.width + Math.floor((x - ox) * scale)) * 4;
        return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0] as [number, number, number];
      });
    },
    { png, points },
  );
}

/**
 * Wait until the dev page reports the scene ready.
 *
 * Pages default to quality "auto", which measures GPU time and picks the
 * resolution. SwiftShader takes hundreds of ms a frame, so auto would drop
 * to "low" part-way through a test and change the pixels under it. Pixel
 * tests pin "medium" unless the path names a quality.
 */
export async function waitForScene(page: Page, path = "/fixture.html"): Promise<void> {
  if (!/[?&]quality=/.test(path)) path += `${path.includes("?") ? "&" : "?"}quality=medium`;
  await page.goto(path);
  await page.locator("#status[data-state='ready']").waitFor();
  // WebGPU compiles the shaders the page's elements need (glass,
  // materials) in the background once a frame has read them: sample the
  // finished look, not the first frames.
  await page.evaluate(async () => {
    const scene = (window as unknown as { penumbra?: { settled?(): Promise<void> } }).penumbra;
    await scene?.settled?.();
  });
  // The lighting fades in on load (fadeIn, 120 ms): sample it in full.
  await page.waitForFunction(() => {
    const { penumbra } = window as unknown as { penumbra?: { mode?: string } };
    return penumbra?.mode !== "webgpu" || document.documentElement.dataset.penumbraLit === "";
  });
}

/** Bounding box of a selector, as plain numbers. */
export async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} not laid out`);
  return {
    ...b,
    right: b.x + b.width,
    bottom: b.y + b.height,
    cx: b.x + b.width / 2,
    cy: b.y + b.height / 2,
  };
}

/**
 * waitForScene with the page's clock held still (Playwright's fake timers):
 * afterwards requestAnimationFrame fires only when the test moves time on,
 * with `advance`.
 *
 * For pages that animate (dust, flicker, fades): in software (SwiftShader)
 * one of their frames takes about a second and they draw continuously, so
 * a screenshot waits 8–20 s for the busy GPU (roadmap 22.1). Held still,
 * the page draws only the frames a test asks for, at the times it names,
 * whatever the host's speed.
 */
export async function waitForStillScene(page: Page, path = "/fixture.html"): Promise<void> {
  await page.clock.install();
  // Held by an earlier call: let the new page run until it has settled
  // (its first frames read the page and start its shaders' compiles).
  await page.clock.resume();
  await waitForScene(page, path);
  // Just ahead of now; on a slow machine that may be past by the time it is
  // asked for ("Cannot fast-forward to the past"): then a little further.
  for (let ahead = 100; ; ahead *= 3) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + ahead);
      break;
    } catch (error) {
      if (ahead > 5000) throw error;
    }
  }
}

/**
 * Move a held page's clock on by `ms` and draw the frames of its last 32 ms
 * (two). A bare fastForward fires the frame that was due when the jump
 * started, with that old timestamp, so an animation would be drawn as it
 * was before the jump; running the last stretch normally stamps the frames
 * with the new time.
 */
export async function advance(page: Page, ms: number): Promise<void> {
  if (ms > 32) await page.clock.fastForward(ms - 32);
  await page.clock.runFor(Math.min(ms, 32));
  // (The GPU isn't held, and in software it may still be drawing them.)
  await page.evaluate(async () => {
    const scene = (window as unknown as { penumbra?: { gpu?: { device: GPUDevice } | null } })
      .penumbra;
    await scene?.gpu?.device.queue.onSubmittedWorkDone();
  });
}

/** How many frames the scene has drawn (stats().frames). */
export async function framesDrawn(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { penumbra: { stats(): { frames: number } } }).penumbra.stats().frames,
  );
}

/**
 * Wait until the scene has drawn a frame since `since` (a change made
 * after reading `since` is then drawn), however slow the host
 * (roadmap 25.4: a fixed 300 ms wait sampled a stale frame under load).
 */
export async function waitForFrames(page: Page, since: number, timeout = 45_000): Promise<void> {
  const start = Date.now();
  while ((await framesDrawn(page)) < since + 1) {
    if (Date.now() - start > timeout) throw new Error(`no new frame in ${timeout} ms`);
    await page.waitForTimeout(50);
  }
}

/**
 * Make a change and wait until what it leads to is on the canvas: a frame
 * with it, the shaders that frame asked for (they compile in the background,
 * the old look drawing meanwhile), and the frames after those, until none
 * has come for half a second. A fixed wait is a guess about the host's speed.
 */
export async function drawn(page: Page, change: () => Promise<unknown>): Promise<void> {
  const since = await framesDrawn(page);
  await change();
  await waitForFrames(page, since);
  await quiet(page);
}

/**
 * Wait until the page has finished drawing: no shader compiling, and no new
 * frame for half a second. Only for pages that hold still.
 */
export async function quiet(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const scene = (
      window as unknown as {
        penumbra: {
          settled(): Promise<void>;
          stats(): { frames: number };
          gpu?: { device: GPUDevice } | null;
        };
      }
    ).penumbra;
    // A frame may ask for new shaders, and on a slow machine the next one can
    // be more than half a second away: wait for two of the browser's own, too.
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    let last = -1;
    while (last !== scene.stats().frames) {
      last = scene.stats().frames;
      await scene.settled();
      // A frame counts once it is handed to the GPU, which in software may
      // take a second more to draw it.
      await scene.gpu?.device.queue.onSubmittedWorkDone();
      await new Promise((r) => setTimeout(r, 500));
      await frame();
      await frame();
    }
  });
}
