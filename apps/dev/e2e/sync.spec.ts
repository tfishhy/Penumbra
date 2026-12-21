import { expect, type Page, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Live DOM sync (M2): the engine must notice DOM changes by itself.
// A "probe" box is placed in empty space on the right of the dev page
// (x 1100–1220, y 250–330). With the default light its shadow falls to the
// bottom-right, so a pixel just right of its edge tells us whether a shadow
// is there.

const BACKGROUND = 238; // green channel of the page background
const SHADOWED = BACKGROUND - 15;
const LIT = BACKGROUND - 4;

async function green(page: Page, x: number, y: number): Promise<number> {
  const [px] = await samplePixels(page, [[x, y]]);
  return px?.[1] ?? Number.NaN;
}

/** Retry until the pixel satisfies the check: the engine updates on the next frame. */
async function expectPixel(page: Page, x: number, y: number, check: "shadowed" | "lit") {
  await expect(async () => {
    const g = await green(page, x, y);
    if (check === "shadowed") expect(g).toBeLessThan(SHADOWED);
    else expect(g).toBeGreaterThanOrEqual(LIT);
  }).toPass({ timeout: 45_000 });
}

async function addProbe(
  page: Page,
  style: Record<string, string> = {},
  attrs: Record<string, string> = {},
) {
  await page.evaluate(
    ({ style, attrs }) => {
      const d = document.createElement("div");
      d.id = "probe";
      d.dataset.depth = "16";
      for (const [k, v] of Object.entries(attrs)) d.setAttribute(k, v);
      Object.assign(d.style, {
        position: "absolute",
        left: "1100px",
        top: "250px",
        width: "120px",
        height: "80px",
        background: "#fff",
        borderRadius: "12px",
        ...style,
      });
      document.body.append(d);
    },
    { style, attrs },
  );
}

test.beforeEach(async ({ page }) => {
  await waitForScene(page);
  await expectPixel(page, 1225, 290, "lit"); // empty space before the probe exists
});

test("an element added to the DOM starts casting a shadow", async ({ page }) => {
  await addProbe(page);
  await expectPixel(page, 1225, 290, "shadowed");
});

test("changing data-depth updates the shadow; depth 0 casts none", async ({ page }) => {
  await addProbe(page);
  await expectPixel(page, 1225, 290, "shadowed");
  await page.evaluate(() => document.getElementById("probe")?.setAttribute("data-depth", "0"));
  await expectPixel(page, 1225, 290, "lit");
});

test("removing an element removes its shadow", async ({ page }) => {
  await addProbe(page);
  await expectPixel(page, 1225, 290, "shadowed");
  await page.evaluate(() => document.getElementById("probe")?.remove());
  await expectPixel(page, 1225, 290, "lit");
});

test("a stylesheet added to <head> at runtime restyles lit elements", async ({ page }) => {
  // CSS-in-JS libraries and lazy-loaded routes inject <style> into <head>,
  // outside the observed root.
  await addProbe(page);
  await expectPixel(page, 1225, 290, "shadowed");
  await page.evaluate(() => {
    const style = document.createElement("style");
    // visibility keeps the box's size, so no ResizeObserver fires: only the
    // stylesheet observer can notice. (display: none would shrink it to 0×0.)
    style.textContent = "#probe { visibility: hidden !important; }";
    document.head.append(style);
  });
  await expectPixel(page, 1225, 290, "lit");
});

test("resizing an element moves its shadow edge", async ({ page }) => {
  await addProbe(page);
  await expectPixel(page, 1225, 290, "shadowed");
  // Shrink to 60px wide via a class (no inline-style change on the element).
  await page.addStyleTag({ content: "#probe.narrow { width: 60px !important; }" });
  await page.evaluate(() => document.getElementById("probe")?.classList.add("narrow"));
  await expectPixel(page, 1225, 290, "lit");
  await expectPixel(page, 1165, 290, "shadowed");
});

test("scrolling keeps shadows attached to their elements", async ({ page }) => {
  await addProbe(page);
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.style.height = "2000px";
    document.body.append(spacer);
    window.scrollTo(0, 100);
  });
  // The probe is now at y 150–230 on screen.
  await expectPixel(page, 1225, 200, "shadowed");
  await expectPixel(page, 1225, 320, "lit");
});

test("position: fixed elements keep their shadow while the page scrolls", async ({ page }) => {
  await addProbe(page, { position: "fixed" });
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.style.height = "2000px";
    document.body.append(spacer);
  });
  await expectPixel(page, 1225, 290, "shadowed");
  await page.evaluate(() => window.scrollTo(0, 150));
  await expectPixel(page, 1225, 290, "shadowed"); // still on screen at the same place
  await expectPixel(page, 1225, 160, "lit");
});

// Frame counting, not pixels: taking a screenshot itself makes the canvas
// re-render (Playwright briefly changes its device-pixel size), and a render
// re-reads animated elements, which would hide a broken polling loop.
/** Frames drawn, and frames that read layout but skipped drawing. */
const counts = (page: Page) =>
  page.evaluate(() => {
    const { penumbra } = window as unknown as {
      penumbra: { stats(): { frames: number; skippedFrames: number } };
    };
    const { frames, skippedFrames } = penumbra.stats();
    return { drawn: frames, skipped: skippedFrames };
  });
const frames = async (page: Page) => (await counts(page)).drawn;

test("idle: no frames are rendered while nothing changes", async ({ page }) => {
  await page.waitForTimeout(300); // let start-up frames settle
  const before = await frames(page);
  await page.waitForTimeout(500);
  expect(await frames(page)).toBe(before);
});

test("a DOM change that moves no lit element skips the GPU work", async ({ page }) => {
  // Like a clock ticking somewhere on the page: the engine can't know the
  // change moved nothing without reading layout, but once it has, it must not
  // redraw.
  await page.evaluate(() => {
    const clock = document.createElement("div");
    clock.id = "clock";
    Object.assign(clock.style, { position: "absolute", left: "1100px", top: "500px" });
    document.body.append(clock);
  });
  await page.waitForTimeout(300);
  const before = await counts(page);
  for (const t of ["12:00:01", "12:00:02", "12:00:03"]) {
    await page.evaluate((text) => {
      const clock = document.getElementById("clock");
      if (clock) clock.textContent = text;
    }, t);
    await page.waitForTimeout(100);
  }
  const after = await counts(page);
  expect(after.skipped - before.skipped).toBeGreaterThanOrEqual(1);
  expect(after.drawn).toBe(before.drawn);
});

test("data-depth-animated elements are re-read every frame", async ({ page }) => {
  // A Web Animations API move fires no DOM event and no mutation, so only
  // per-frame polling can see it.
  await addProbe(page, {}, { "data-depth-animated": "" });
  await expectPixel(page, 1225, 290, "shadowed");
  const before = await counts(page);
  await page.evaluate(() =>
    document
      .getElementById("probe")
      ?.animate([{ transform: "translateY(0)" }, { transform: "translateY(-150px)" }], {
        duration: 300,
        fill: "forwards",
      }),
  );
  await page.waitForTimeout(600);
  // Polling kept going on its own: ~36 frames at 60fps on real hardware;
  // software WebGPU under parallel test load manages far fewer. Without
  // polling the count is exactly 0, so a small threshold still separates
  // working from broken. (Frames after the animation ends read layout, find
  // nothing moved and skip drawing: they still count as polling.)
  const after = await counts(page);
  expect(after.drawn + after.skipped - before.drawn - before.skipped).toBeGreaterThanOrEqual(3);
  await expectPixel(page, 1225, 290, "lit");
  await expectPixel(page, 1225, 150, "shadowed");
});
