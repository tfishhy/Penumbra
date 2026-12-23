import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// The CSS fallback (what browsers without WebGPU get), forced with
// ?renderer=css: one generated stylesheet of box-shadows, no canvas.

type Penumbra = {
  mode: string;
  setLight(l: { angle: number }): void;
  setBounce(b: false | object): void;
  destroy(): void;
};
const scene = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { penumbra: Penumbra }).penumbra);
const shadowOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).boxShadow);

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/fixture.html?renderer=css&theme=light");
});

test("the fallback replaces the canvas with box-shadows", async ({ page }) => {
  expect(await (await scene(page)).evaluate((s) => s.mode)).toBe("css");
  await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(0);
  // Sun + sky: two shadows on a lit card; none on unlit elements.
  // In the light theme's shadow colour, a faint navy (theme.ts).
  expect(await shadowOf(page, ".card")).toMatch(/rgba\(10, 18, 38, [\d.]+\).*rgba\(10, 18, 38/);
  expect(await shadowOf(page, "header")).toBe("none");
  // The default sun casts toward the bottom-right: the page there is darker.
  const card = await box(page, ".card");
  const [shade, open] = await samplePixels(page, [
    [card.right + 4, card.cy],
    [card.x - 12, card.cy],
  ]);
  expect((shade?.[0] ?? 0) + 6).toBeLessThan(open?.[0] ?? 0);
});

test("the page's own box-shadow wins over the fallback", async ({ page }) => {
  await page
    .locator(".card")
    .first()
    .evaluate((el) => {
      (el as HTMLElement).style.boxShadow = "0 0 0 3px rgb(255, 0, 0)";
    });
  expect(await shadowOf(page, ".card")).toBe("rgb(255, 0, 0) 0px 0px 0px 3px");
});

test("a card a library draws flat has the engine's shadow", async ({ page }) => {
  // Material UI's elevation={0}, in a stylesheet of its own.
  await page.evaluate(() => {
    const css = document.createElement("style");
    css.textContent = ".flat { box-shadow: none; background: #fff; width: 90px; height: 40px }";
    document.head.append(css);
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<div class="flat" data-depth="8"><p>Text</p></div>');
  });
  await expect.poll(() => shadowOf(page, ".flat")).toBe(await shadowOf(page, ".card"));
  expect(await shadowOf(page, ".flat p")).toBe("none");
  // The ring of what the keyboard is on is the page's.
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      "<style>.flat:focus-visible { box-shadow: 0 0 0 3px rgb(255, 0, 0) }</style>",
    );
    document.querySelector<HTMLElement>(".flat")?.setAttribute("tabindex", "0");
    document.querySelector<HTMLElement>(".flat")?.focus({ focusVisible: true } as FocusOptions);
  });
  expect(await shadowOf(page, ".flat")).toBe("rgb(255, 0, 0) 0px 0px 0px 3px");
  await page.evaluate(() => document.querySelector<HTMLElement>(".flat")?.blur());
  // It goes with the light, and with the scene.
  const before = await shadowOf(page, ".flat");
  await (await scene(page)).evaluate((s) => s.setLight({ angle: 315 }));
  expect(await shadowOf(page, ".flat")).not.toBe(before);
  // And, as every shadow, not on paper.
  await page.emulateMedia({ media: "print" });
  expect(await shadowOf(page, ".flat")).toBe("none");
  await page.emulateMedia({ media: "screen" });
  await (await scene(page)).evaluate((s) => s.destroy());
  expect(await shadowOf(page, ".flat")).toBe("none");
});

test("lights and new elements update the stylesheet", async ({ page }) => {
  const before = await shadowOf(page, ".card");
  await (await scene(page)).evaluate((s) => s.setLight({ angle: 315 })); // toward the top-left
  const after = await shadowOf(page, ".card");
  expect(after).not.toBe(before);
  expect(after).toMatch(/-\d/); // negative offsets now

  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "added";
    el.dataset.depth = "13"; // a depth no other element has
    el.textContent = "added";
    document.querySelector("main")?.append(el);
  });
  await expect.poll(() => shadowOf(page, "#added")).not.toBe("none");
});

test("emissive elements glow in their colour; destroy removes everything", async ({ page }) => {
  await waitForScene(page, "/glow.html?renderer=css");
  // The button's background, #ff7a1a, in the glow shadow.
  expect(await shadowOf(page, "#glow")).toContain("rgb(255, 122, 26)");
  await (await scene(page)).evaluate((s) => s.setBounce(false));
  expect(await shadowOf(page, "#glow")).not.toContain("rgb(255, 122, 26)");

  await (await scene(page)).evaluate((s) => s.destroy());
  expect(await shadowOf(page, "#near")).toBe("none");
  await expect(page.locator("style[data-penumbra-fallback]")).toHaveCount(0);
});

test.describe("without WebGPU", () => {
  test.beforeEach(async ({ page }) => {
    // What a browser with no usable GPU reports: no adapter.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "gpu", { value: { requestAdapter: async () => null } });
    });
  });

  test("renderer auto falls back to CSS", async ({ page }) => {
    await waitForScene(page, "/fixture.html?theme=light");
    expect(await (await scene(page)).evaluate((s) => s.mode)).toBe("css");
    expect(await shadowOf(page, ".card")).not.toBe("none");
  });

  test('renderer "webgpu" never falls back', async ({ page }) => {
    await waitForScene(page, "/fixture.html?renderer=webgpu");
    expect(await (await scene(page)).evaluate((s) => s.mode)).toBe("none");
    expect(await shadowOf(page, ".card")).toBe("none");
    await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(0);
  });
});

// Roadmap 7.2: lamps cast away from themselves in the fallback too, each
// element's shadow from its own position (--penumbra-lamp).
const offsetX = (shadow: string) => {
  // The lamp layer comes first: "rgb(…) Xpx Ypx blur spread".
  const m = shadow.match(/\)\s(-?[\d.]+)px\s(-?[\d.]+)px/);
  return Number(m?.[1] ?? Number.NaN);
};

test("lamps throw each element's shadow away from them", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&renderer=css&theme=light");
  // The lamp is at 36% across: the tall card (12%) is left of it, the
  // other card (62%) right of it.
  await expect.poll(async () => offsetX(await shadowOf(page, ".card.tall"))).toBeLessThan(-2);
  expect(offsetX(await shadowOf(page, ".card:not(.tall)"))).toBeGreaterThan(2);
  // On the page: darker beside the tall card's left edge than its right.
  const card = await box(page, ".card.tall");
  const [left, right] = await samplePixels(page, [
    [card.x - 6, card.cy],
    [card.right + 6, card.cy],
  ]);
  expect((left?.[0] ?? 0) + 4).toBeLessThan(right?.[0] ?? 0);
});

const offsetY = (shadow: string) => {
  const m = shadow.match(/\)\s(-?[\d.]+)px\s(-?[\d.]+)px/);
  return Number(m?.[2] ?? Number.NaN);
};

// Roadmap 8.2: overhead and edge bars cast per element too.
test("an overhead bar casts down, an edge bar away from its side", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=overhead&renderer=css&theme=light");
  await expect.poll(async () => offsetY(await shadowOf(page, ".pillar"))).toBeGreaterThan(2);
  expect(Math.abs(offsetX(await shadowOf(page, ".pillar")))).toBeLessThan(1);
  // Lower on the page, further from the bar: a longer shadow.
  expect(offsetY(await shadowOf(page, ".glass.blue"))).toBeGreaterThan(
    offsetY(await shadowOf(page, ".card:not(.tall)")),
  );

  // A bar's shadow is several layers, the far ones fading with its reach
  // (17.1): the furthest-cast layer shows the direction. The low card: the
  // pillar's grazing shadow lands ~750 px off, past the bar's reach.
  const furthestX = (shadow: string) =>
    [...shadow.matchAll(/\)\s(-?[\d.]+)px\s(-?[\d.]+)px/g)]
      .map((m) => Number(m[1]))
      .reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  await waitForScene(page, "/lab.html?light=edge&side=left&renderer=css&theme=light");
  await expect
    .poll(async () => furthestX(await shadowOf(page, ".card:not(.tall)")))
    .toBeGreaterThan(2);
  await waitForScene(page, "/lab.html?light=edge&side=right&renderer=css&theme=light");
  await expect
    .poll(async () => furthestX(await shadowOf(page, ".card:not(.tall)")))
    .toBeLessThan(-2);
});

test("a cursor light's shadows follow the pointer", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=cursor&renderer=css&theme=light");
  const pillar = await box(page, ".pillar");
  await page.mouse.move(pillar.right + 200, pillar.cy);
  await expect.poll(async () => offsetX(await shadowOf(page, ".pillar"))).toBeLessThan(-2);
  await page.mouse.move(pillar.x - 200, pillar.cy);
  await expect.poll(async () => offsetX(await shadowOf(page, ".pillar"))).toBeGreaterThan(2);
});

// The pointer moving before the fallback has loaded began a fade that
// nothing stepped: the cursor's light never came on (roadmap 26.1).
test("a cursor light comes on when the pointer moved during loading", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route(/css-renderer/, async (route) => {
    await held;
    await route.continue();
  });
  // Animation frames wait too, so the fade is still under way when the
  // fallback arrives, however long that takes.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const queue = new Map<number, FrameRequestCallback>();
    let id = 1e9; // never one of the browser's own ids
    window.requestAnimationFrame = (cb) => {
      queue.set(++id, cb);
      return id;
    };
    const cancel = window.cancelAnimationFrame.bind(window);
    window.cancelAnimationFrame = (id) => (queue.delete(id) ? undefined : cancel(id));
    Object.assign(window, {
      releaseFrames: () => {
        window.requestAnimationFrame = raf;
        for (const cb of queue.values()) raf(cb);
        queue.clear();
      },
    });
  });
  await page.goto("/lab.html?light=cursor&renderer=css&theme=light");
  await page.waitForFunction(() => "penumbra" in window, null, { polling: 50 });
  const pillar = await box(page, ".pillar");
  await page.mouse.move(pillar.right + 200, pillar.cy);
  release();
  await page.locator("#status[data-state='ready']").waitFor();
  await page.evaluate(() => (window as unknown as { releaseFrames(): void }).releaseFrames());
  await expect.poll(async () => offsetX(await shadowOf(page, ".pillar"))).toBeLessThan(-2);
});

test("each element's edge facing the light catches it (roadmap 11.1)", async ({ page }) => {
  // Dark theme: a white edge shows against a dark card.
  await waitForScene(page, "/fixture.html?renderer=css&theme=dark");
  expect(await shadowOf(page, ".card")).toMatch(/inset/);
  // The default sun lights from the top-left: the card's left edge, a line
  // of 1 px, is lighter than 8 px in; its right edge (facing away) is not.
  const card = await box(page, ".card");
  const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const [litEdge = [], litIn = [], farEdge = [], farIn = []] = await samplePixels(page, [
    [card.x, card.cy],
    [card.x + 8, card.cy],
    [card.right - 1, card.cy],
    [card.right - 8, card.cy],
  ]);
  test.info().annotations.push({
    type: "edge",
    description: `lit edge ${lum(litEdge).toFixed(1)} vs ${lum(litIn).toFixed(1)} inside; far edge ${lum(farEdge).toFixed(1)} vs ${lum(farIn).toFixed(1)}`,
  });
  expect(lum(litEdge) - lum(litIn)).toBeGreaterThan(8);
  expect(lum(farEdge) - lum(farIn)).toBeLessThan(3);
});

test("at night the fallback darkens the room around its lamps' pools", async ({ page }) => {
  // Roadmap 12.5: night without WebGPU. The lab's lamp, then setNight(1):
  // the far corner goes dark, the page under the lamp stays lit, and the
  // layer takes no clicks. Scrolling keeps the pool under the lamp.
  await waitForScene(page, "/lab.html?light=lamp&renderer=css&theme=light");
  const lamp = await page.evaluate(() => {
    const l = (
      window as unknown as { penumbra: { lights: { type: string; x: number; y: number }[] } }
    ).penumbra.lights.find((x) => x.type === "point");
    return { x: l?.x ?? 0, y: (l?.y ?? 0) - window.scrollY, w: innerWidth, h: innerHeight };
  });
  const lum = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const points: [number, number][] = [
    [lamp.w - 40, lamp.h - 40], // far corner
    [lamp.x + 30, lamp.y + 30], // in the pool
  ];
  const day = (await samplePixels(page, points)).map(lum);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(1),
  );
  await page.waitForTimeout(300);
  const night = (await samplePixels(page, points)).map(lum);
  test.info().annotations.push({ type: "night", description: `${day} → ${night}` });
  // (With WebGPU 0.53 of the day there: the lab's sky fills the room.)
  expect(night[0] ?? 0).toBeLessThan((day[0] ?? 0) * 0.65);
  expect(night[1] ?? 0).toBeGreaterThan((day[1] ?? 0) * 0.75);
  // The layer is over everything but takes no pointer events.
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? "", [
    lamp.x + 30,
    lamp.y + 30,
  ] as [number, number]);
  expect(hit).not.toBe("HTML");
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(0),
  );
  await page.waitForTimeout(300);
  // Back to day: no night layer (the sheet keeps the lamp's day pool, 17.1).
  expect(
    await page.evaluate(() => document.querySelector("style[data-penumbra-night]")?.textContent),
  ).not.toContain('[data-penumbra-layer="night"]');
});

// Roadmap 14.3: floor.gloss without WebGPU: each element's reflection is one
// more box-shadow in its own colour, dropped and blurred with its height.
test("a glossy page without WebGPU reflects elements in their colour", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&haze=0&theme=dark&renderer=css");
  const red = ".glass.red";
  const b = await box(page, red);
  const below: [number, number] = [Math.round(b.x + b.width * 0.5), Math.round(b.bottom + 22)];
  const matte = await shadowOf(page, red);
  const [matteBelow = []] = await samplePixels(page, [below]);
  await page.evaluate(() => {
    (window as unknown as { penumbra: { setFloor(f: object): void } }).penumbra.setFloor({
      gloss: 1,
    });
  });
  const glossy = await shadowOf(page, red);
  const [glossBelow = []] = await samplePixels(page, [below]);
  test.info().annotations.push({
    type: "fallback gloss",
    description: `below ${matteBelow.join(",")} → ${glossBelow.join(",")}; ${glossy.slice(0, 80)}`,
  });
  // Red glass (36 px up): its reflection, first in the list, 27 px down.
  expect(matte).not.toMatch(/0px 27px/);
  expect(glossy).toMatch(/^rgba\(2\d\d, \d+, \d+, [\d.]+\) 0px 27px/);
  // The page below it turns toward red.
  expect((glossBelow[0] ?? 0) - (glossBelow[2] ?? 0)).toBeGreaterThan(
    (matteBelow[0] ?? 0) - (matteBelow[2] ?? 0) + 4,
  );
  // Matte again: gone.
  await page.evaluate(() => {
    (window as unknown as { penumbra: { setFloor(f: object): void } }).penumbra.setFloor({
      gloss: 0,
    });
  });
  expect(await shadowOf(page, red)).toBe(matte);
});

const bright = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("without WebGPU a night is as dark as with it, and lit by what is a lamp", async ({
  page,
}) => {
  // Roadmap 92.7: the room was far darker (text kept 40 % of its brightness
  // where it keeps 75), and an element with data-light lit nothing.
  const read = async (renderer: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<div data-depth="10" data-light="#ffb14a" style="position:absolute;left:300px;top:250px;
        width:90px;height:90px;border-radius:50%;background:#ffd08a"></div>`;
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: object[]): void; setNight(n: number): void };
      };
      penumbra.setLights([{ type: "ambient", strength: 0.3 }]);
      penumbra.setNight(1);
    });
    const at = async () =>
      (
        await samplePixels(page, [
          [1100, 60], // far from it
          [420, 295], // 30 px beside it
          [520, 295], // 130 px
        ])
      ).map(bright) as [number, number, number];
    await expect.poll(async () => (await at())[1] - (await at())[0]).toBeGreaterThan(40);
    await page.waitForTimeout(500);
    return at();
  };
  const [far, beside, off] = await read("webgpu");
  const css = await read("css");
  test.info().annotations.push({ type: "night", description: `${[far, beside, off]} / ${css}` });
  expect(Math.abs(css[0] - far)).toBeLessThan(25);
  expect(Math.abs(css[1] - beside)).toBeLessThan(45);
  expect(css[1]).toBeGreaterThan(css[2] + 15);
});

test("what glows casts no shadow without WebGPU, as with it", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&renderer=css");
  await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = `<div data-depth="30" data-material="emissive" style="position:absolute;left:300px;top:250px;
      width:90px;height:90px;background:#ffd08a"></div>`;
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      { type: "directional", angle: 90, elevation: 20, strength: 0.6, softness: 0.1 },
    ]);
  });
  // The sun throws a shadow 82 px to the right: past its glow, bare page.
  const [cast = [0, 0, 0], bare = [0, 0, 0]] = await samplePixels(page, [
    [462, 295],
    [800, 295],
  ]);
  expect(bright(bare) - bright(cast)).toBeLessThan(6);
});
