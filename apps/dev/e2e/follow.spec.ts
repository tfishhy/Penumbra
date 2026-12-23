import { expect, type Page, test } from "@playwright/test";
import { framesDrawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 51: elements that fade and move, as on any page whose sections
// come in as it scrolls.
test.use({ viewport: { width: 900, height: 600 } });

const put = (page: Page, html: string, css = "") =>
  page.evaluate(
    ({ html, css }) => {
      document.querySelector("#toolbar")?.remove();
      const style = document.createElement("style");
      style.textContent = `.box { position: absolute; left: 100px; top: 200px; width: 160px;
        height: 120px; background: #fff } ${css}`;
      document.head.append(style);
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = html;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.2 },
      ]);
    },
    { html, css },
  );
/** How dark the page is just right of a box whose right edge is at x. */
const shadowAt = async (page: Page, x: number, y = 260) => {
  const [near = [0, 0, 0], far = [0, 0, 0]] = await samplePixels(page, [
    [x + 6, y],
    [x + 130, y],
  ]);
  return far[1] - near[1];
};
/** Where the white box is now, and the shadow beside it, in one picture. */
async function moving(page: Page) {
  const row = await samplePixels(
    page,
    Array.from({ length: 900 }, (_, x): [number, number] => [x, 260]),
  );
  const right = row.map((c) => Math.min(...c) >= 254).lastIndexOf(true);
  const near = row[right + 7] ?? [0, 0, 0];
  const page0 = row[880] ?? [0, 0, 0];
  return { right, shadow: page0[1] - near[1] };
}

/**
 * What runs on the page, held (nearly) still `at` ms from its start: a slow
 * machine draws a shadow a frame behind what moves, or misses the moment.
 */
const hold = (page: Page, at: number) =>
  page.evaluate((at) => {
    for (const a of document.getAnimations()) {
      a.currentTime = at;
      a.playbackRate = 0.001;
    }
  }, at);
const finish = (page: Page) =>
  page.evaluate(() => {
    for (const a of document.getAnimations()) a.finish();
  });

test("a shadow is as faint as what casts it", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  const box = (x: number, opacity: number, inner = "") =>
    `<div style="opacity:${opacity}"><div class="box" data-depth="14" style="left:${x}px;${inner}"></div></div>`;
  await put(page, box(40, 1) + box(320, 0.5) + box(600, 0));
  await page.waitForTimeout(200);
  await quiet(page);
  const full = await shadowAt(page, 200);
  const half = await shadowAt(page, 480);
  expect(full).toBeGreaterThan(40);
  expect(half / full).toBeGreaterThan(0.35);
  expect(half / full).toBeLessThan(0.65);
  expect(Math.abs(await shadowAt(page, 760))).toBeLessThanOrEqual(1);
});

const WAYS: Record<string, () => void> = {
  "a CSS transition": () => document.querySelector(".box")?.classList.add("there"),
  "a CSS animation": () => document.querySelector(".box")?.classList.add("float"),
  "element.animate()": () =>
    document
      .querySelector(".box")
      ?.animate([{ transform: "none" }, { transform: "translateX(500px)" }], {
        duration: 6000,
        fill: "forwards",
      }),
};
for (const [name, start] of Object.entries(WAYS))
  test(`a shadow keeps up with ${name}`, async ({ page }) => {
    await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
    await put(
      page,
      `<section><div class="box" data-depth="14"></div></section>`,
      `.box { transition: transform 6s linear } .there { transform: translateX(500px) }
       .float { animation: go 6s linear forwards } @keyframes go { to { transform: translateX(500px) } }`,
    );
    await page.waitForTimeout(200);
    await quiet(page);
    const rest = await moving(page);
    expect(rest.shadow).toBeGreaterThan(40);
    await page.evaluate(start);
    // A third of the way, and half.
    for (const at of [2000, 3000]) {
      await hold(page, at);
      const right = rest.right + Math.round((500 * at) / 6000);
      await expect
        .poll(async () => (await moving(page)).shadow, { timeout: 15_000 })
        .toBeGreaterThan(rest.shadow * 0.8);
      expect(Math.abs((await moving(page)).right - right)).toBeLessThan(8);
    }
    await finish(page);
    // There, and at rest: nothing more is drawn.
    await expect
      .poll(async () => (await moving(page)).right, { timeout: 15_000 })
      .toBe(rest.right + 500);
    await quiet(page);
    expect((await moving(page)).shadow).toBeGreaterThan(rest.shadow * 0.9);
    const frames = await framesDrawn(page);
    await page.waitForTimeout(1200);
    expect(await framesDrawn(page)).toBe(frames);
  });

test("a section that fades in brings its shadow along", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
  await put(
    page,
    `<section class="in"><div class="box" data-depth="14"></div></section>`,
    ".in { opacity: 0; transition: opacity 4s linear } .seen { opacity: 1 }",
  );
  await page.waitForTimeout(200);
  await quiet(page);
  expect(Math.abs(await shadowAt(page, 260))).toBeLessThanOrEqual(1);
  await page.evaluate(() => document.querySelector(".in")?.classList.add("seen"));
  // Half there: half its shadow.
  await hold(page, 2000);
  const half = async () => {
    await page.waitForTimeout(400);
    return shadowAt(page, 260);
  };
  await expect.poll(half, { timeout: 15_000 }).toBeGreaterThan(20);
  const between = await half();
  await finish(page);
  await page.waitForTimeout(400);
  await quiet(page);
  const full = await shadowAt(page, 260);
  expect(full).toBeGreaterThan(40);
  expect(between / full).toBeGreaterThan(0.3);
  expect(between / full).toBeLessThan(0.7);
});

test("one that floats for ever is followed only on the screen", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
  await put(
    page,
    `<div class="box" data-depth="14"></div><div style="height:3000px"></div>`,
    ".box { animation: up 3s ease-in-out infinite alternate } @keyframes up { to { translate: 0 -30px } }",
  );
  await page.waitForTimeout(800);
  const before = await framesDrawn(page);
  await expect.poll(() => framesDrawn(page), { timeout: 10_000 }).toBeGreaterThan(before + 2);
  await page.evaluate(() => window.scrollTo(0, 2000));
  await page.waitForTimeout(400);
  await quiet(page);
  const frames = await framesDrawn(page);
  await page.waitForTimeout(1200);
  expect(await framesDrawn(page)).toBe(frames);
});

test("a card a view transition takes to its place has its shadow on the way", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
  await put(
    page,
    '<div class="box" data-depth="14"></div>',
    `.box { view-transition-name: card } .there { left: 600px }
     ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) {
       animation-duration: 6s; animation-timing-function: linear }`,
  );
  await page.waitForTimeout(400);
  await quiet(page);
  const full = await shadowAt(page, 260);
  // Held (nearly) still well on its way, where the new state has faded in by
  // more than half: a slow machine draws the shadow a frame behind the card.
  await page.evaluate(async () => {
    const change = () => document.querySelector(".box")?.classList.add("there");
    await document.startViewTransition(change).ready;
  });
  await hold(page, 3600);
  await page.waitForTimeout(500);
  await expect
    .poll(async () => (await moving(page)).shadow, { timeout: 15_000 })
    .toBeGreaterThan(full * 0.3);
  const { right } = await moving(page);
  expect(right).toBeGreaterThan(400);
  expect(right).toBeLessThan(740);
  // And nothing waiting for it at its end.
  expect(await shadowAt(page, 760)).toBeLessThan(6);
  await finish(page);
  await page.waitForTimeout(500);
  await quiet(page);
  expect(await shadowAt(page, 760)).toBeGreaterThan(full * 0.9);
});

// Roadmap 105.1: no event tells of `element.animate()`, and what answers to the
// pointer with one often changes nothing else on the page.
test("a card that a script lifts under the pointer keeps its shadow", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
  await put(page, `<section><div class="box" data-depth="14"></div></section>`);
  await page.waitForTimeout(200);
  await quiet(page);
  const rest = await moving(page);
  await page.evaluate(() => {
    const el = document.querySelector(".box");
    el?.addEventListener(
      "pointerenter",
      () => {
        const a = el.animate([{ translate: "0" }, { translate: "300px" }], 60_000);
        a.currentTime = 40_000;
        a.playbackRate = 0.001;
      },
      { once: true },
    );
  });
  // (Not a picture yet: taking one changes the page, and that is looked at too.)
  const frames = await framesDrawn(page);
  await page.mouse.move(180, 260);
  await expect.poll(() => framesDrawn(page), { timeout: 10_000 }).toBeGreaterThan(frames);
  await expect
    .poll(async () => (await moving(page)).shadow, { timeout: 15_000 })
    .toBeGreaterThan(rest.shadow * 0.8);
  expect(Math.abs((await moving(page)).right - rest.right - 200)).toBeLessThan(8);
});

test("scene.refresh() tells of an animation that nothing else tells of", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
  await put(page, `<section><div class="box" data-depth="14"></div></section>`);
  await page.waitForTimeout(200);
  await quiet(page);
  const still = await framesDrawn(page);
  await page.evaluate(async () => {
    const { penumbra } = window as unknown as { penumbra: { refresh(): void } };
    await new Promise((r) => setTimeout(r, 300));
    document
      .querySelector(".box")
      ?.animate([{ translate: "0" }, { translate: "300px" }], { duration: 60_000 });
    penumbra.refresh();
  });
  // Followed: one frame after the other, not one for the refresh.
  await expect.poll(() => framesDrawn(page), { timeout: 20_000 }).toBeGreaterThan(still + 6);
});
