import { expect, test } from "@playwright/test";
import { box, drawn, quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 102.3: with WebGPU the lighting is over everything, so the edges and
// shadows of the cards under a header that isn't lit ran across it.
test.use({ viewport: { width: 900, height: 600 } });

const HTML = `<style>
    body { margin: 0; background: #e8e8e8; height: 1600px }
    .card { position: absolute; width: 220px; height: 130px; border-radius: 12px; background: #fff }
    header { position: sticky; top: 0; height: 54px; background: #fff7d6; z-index: 5 }
    .side { position: fixed; left: 0; top: 200px; width: 90px; height: 240px; background: #fbcfe8 }
    .menu { position: absolute; left: 420px; top: 200px; width: 170px; height: 120px; background: #bbf7d0 }
    .tag { position: absolute; left: 20px; top: -14px; width: 80px; height: 28px; background: #ddd6fe }
    .back { position: fixed; inset: 0; z-index: -1; background: linear-gradient(#e8e8e8, #e8e8e8) }
  </style><div class="back"></div><header></header>
  <main>
    <div class="card" data-depth="8" style="left:40px;top:90px"></div>
    <div class="card" data-depth="14" style="left:320px;top:120px"></div>
    <div class="card" data-depth="8" style="left:620px;top:120px"><div class="tag"></div></div>
    <div class="card" data-depth="8" style="left:40px;top:260px"></div>
  </main><div class="side"></div><div class="menu"></div>`;

/** A page that is there before its scene, as one is: what comes later has opened over it. */
async function open(page: import("@playwright/test").Page, attributes = "", content = HTML) {
  await waitForScene(page, "/outlines.html");
  await page.evaluate(
    async ([html, attributes]) => {
      document.body.innerHTML = `<penumbra-scene theme="light" quality="medium" ${attributes}>
        <penumbra-light type="ambient" strength="0.25"></penumbra-light>
        <penumbra-light type="directional" angle="135" elevation="42" strength="0.5" softness="0.4"></penumbra-light>
        ${html}</penumbra-scene>`;
      const w = window as unknown as { penumbra: { ready: Promise<unknown> } };
      const scene = document.querySelector("penumbra-scene") as unknown as {
        scene: typeof w.penumbra;
      };
      w.penumbra = scene.scene;
      await w.penumbra.ready;
    },
    [content, attributes] as const,
  );
  if (!attributes) await quiet(page);
}

/** The furthest any of a grid of points in an element is from the colour it has. */
async function stained(page: import("@playwright/test").Page, selector: string) {
  const b = await box(page, selector);
  const points: [number, number][] = [];
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++)
      points.push([b.x + 2 + ((b.width - 4) * i) / 12, b.y + 2 + ((b.height - 4) * j) / 12]);
  const px = await samplePixels(page, points);
  const plain = await page.locator(selector).evaluate((el) => {
    const [r = 0, g = 0, b = 0] = (getComputedStyle(el).backgroundColor.match(/\d+/g) ?? []).map(
      Number,
    );
    return [r, g, b] as [number, number, number];
  });
  return Math.max(...px.map((p: Rgb) => Math.max(...p.map((v, k) => Math.abs(v - plain[k as 0])))));
}

test("what covers a card without being lit isn't drawn over", async ({ page }) => {
  await open(page);
  await drawn(page, () => page.evaluate(() => scrollTo(0, 70)));
  const found: Record<string, number> = {};
  for (const s of ["header", ".side", ".menu", ".tag"]) found[s] = await stained(page, s);
  test.info().annotations.push({ type: "stained", description: JSON.stringify(found) });
  for (const s of ["header", ".side", ".menu"]) expect(found[s], s).toBeLessThan(6);
  // It casts nothing, and the cards beside it are lit as ever.
  const [under, shade] = await samplePixels(page, [
    [600, 270 - 70],
    [265, 190 - 70],
  ]);
  expect(shade?.[0]).toBeLessThan(200);
  expect(under?.[0]).toBeGreaterThan(200);
  // A picture behind the page covers nothing.
  expect(await page.locator(".back").getAttribute("data-depth")).toBeNull();
});

test("it is as it was when it covers nothing any more, and with the scene gone", async ({
  page,
}) => {
  await open(page);
  const depth = (s: string) => page.locator(s).getAttribute("data-depth");
  await expect.poll(() => depth(".menu")).not.toBeNull();
  await page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent = ".menu.away { left: 700px; top: 400px }";
    document.body.append(style);
    document.querySelector(".menu")?.classList.add("away");
  });
  await expect.poll(() => depth(".menu")).toBeNull();
  expect(await depth("header")).not.toBeNull();
  // (Told apart from what is lit: the shadows of the first paint leave it out.)
  await expect(page.locator("header")).toHaveAttribute("data-penumbra-cover", "");
  await page.evaluate(() =>
    (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
  );
  expect(await depth("header")).toBeNull();
});

test("without WebGPU nothing is marked: the browser covers it by itself", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
  await open(page, "data-css");
  await page.waitForTimeout(600);
  expect(await page.locator("header").getAttribute("data-depth")).toBeNull();
});

// Roadmap 102.7: heights alone said what is on top, so of two as high the one
// painted under showed its edge on the other, and a taller one all of its shade.
test("lit elements are lit in the order they are painted in", async ({ page }) => {
  await open(
    page,
    "",
    `<style>
      body { margin: 0; background: #e8e8e8; height: 700px }
      .card { position: absolute; width: 200px; height: 120px }
      .row { position: absolute; left: 60px; top: 60px }
      .row i { display: inline-block; width: 80px; height: 80px; margin-right: -30px; border-radius: 50%; background: #6366f1 }
    </style>
    <div class="row"><i data-depth="5"></i><i id="face" data-depth="5"></i></div>
    <div class="card" data-depth="16" style="left:400px;top:60px;background:#fff"></div>
    <div class="card" id="low" data-depth="4" style="left:480px;top:120px;background:#fde68a;z-index:1"></div>`,
  );
  const face = await box(page, "#face");
  const low = await box(page, "#low");
  // Along the row's middle, over the edge of the first one; and across the
  // low card, over the edges of the tall one.
  const across = Array.from(
    { length: 30 },
    (_, i) => [face.x + 6 + i * 2, face.cy] as [number, number],
  );
  const along = Array.from(
    { length: 40 },
    (_, i) => [low.x + 8 + i * 4.6, low.y + 20 + i * 2] as [number, number],
  );
  const px = await samplePixels(page, [...across, ...along]);
  const spread = (v: Rgb[]) =>
    Math.max(
      ...[0, 1, 2].map(
        (k) => Math.max(...v.map((p) => p[k as 0])) - Math.min(...v.map((p) => p[k as 0])),
      ),
    );
  const [row, card] = [spread(px.slice(0, 30)), spread(px.slice(30))];
  test.info().annotations.push({ type: "spread", description: `row ${row}, card ${card}` });
  expect(row).toBeLessThan(4);
  expect(card).toBeLessThan(8);
});

// Roadmap 103.1: nothing in the page's markup tells of a `:hover` rule.
test("a card that comes to the front under the pointer is lit as the one in front", async ({
  page,
}) => {
  await open(
    page,
    "",
    `<style>
      body { margin: 0; background: #e8e8e8; height: 700px }
      .card { position: absolute; top: 80px; width: 200px; height: 140px; background: #fde68a }
      .card:hover { z-index: 1 }
    </style>
    <div class="card" id="back" data-depth="8" style="left:80px"></div>
    <div class="card" data-depth="8" style="left:200px"></div>`,
  );
  const back = await box(page, "#back");
  // Over the left edge of the other one.
  const edge = Array.from(
    { length: 24 },
    (_, i) => [back.x + 108 + i, back.cy] as [number, number],
  );
  const spread = async () => {
    const blues = (await samplePixels(page, edge)).map(([, , b]) => b);
    return Math.max(...blues) - Math.min(...blues);
  };
  const before = await spread();
  await drawn(page, () => page.mouse.move(back.x + 40, back.cy));
  const front = await spread();
  await drawn(page, () => page.mouse.move(700, 500));
  const after = await spread();
  test.info().annotations.push({ type: "edge", description: `${before}, ${front}, ${after}` });
  expect(front).toBeLessThan(4);
  expect(before).toBeGreaterThan(8);
  expect(Math.abs(after - before)).toBeLessThan(3);
});

// Roadmap 103.5: the hole under a header stays with the screen, so the page was
// shaded anew at every frame of a scroll.
test("a scroll under a header that isn't lit shades nothing", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shaded: number };
    w.shaded = 0;
    // (Each time the page is shaded, its tiles are sorted first.)
    const begin = GPUCommandEncoder.prototype.beginComputePass;
    GPUCommandEncoder.prototype.beginComputePass = function (d) {
      w.shaded++;
      return begin.call(this, d);
    };
  });
  await open(page);
  // Only the header is fixed to the screen or stuck to it.
  await drawn(page, () =>
    page.evaluate(() => {
      document.querySelector(".side")?.remove();
      scrollTo(0, 60);
    }),
  );
  const [shaded, frames] = await page.evaluate(async () => {
    const w = window as unknown as { shaded: number; penumbra: { stats(): { frames: number } } };
    const before = [w.shaded, w.penumbra.stats().frames] as const;
    for (let i = 0; i < 8; i++) {
      scrollBy(0, 3);
      await new Promise(requestAnimationFrame);
    }
    await new Promise(requestAnimationFrame);
    return [w.shaded - before[0], w.penumbra.stats().frames - before[1]] as const;
  });
  await quiet(page);
  const stain = await stained(page, "header");
  test.info().annotations.push({
    type: "scroll",
    description: `${frames} frames, ${shaded} shaded; header ${stain}`,
  });
  expect(frames).toBeGreaterThan(4);
  expect(shaded).toBeLessThanOrEqual(1);
  expect(stain).toBeLessThan(6);
});

// Roadmap 106.1: a table's head stays in the table, not in the row it is in, so what
// scrolled under it was taken to be somewhere else.
test("a table's head that stays covers the chips that scroll under it", async ({ page }) => {
  const rows = Array.from(
    { length: 12 },
    (_, i) => `<tr><td>${i}</td><td><b data-depth="3">on</b></td></tr>`,
  ).join("");
  await open(
    page,
    "",
    `<style>body { margin: 0; background: #e8e8e8 }
      .list { position: absolute; left: 60px; top: 60px; width: 400px; height: 260px; overflow: auto; background: #fff }
      table { width: 100%; border-collapse: collapse } td { height: 36px; padding: 0 }
      th { position: sticky; top: 0; height: 40px; background: #fff7d6; padding: 0 }
      b { display: inline-block; width: 60px; height: 24px; background: #bbf7d0 }</style>
      <div class="list" data-depth="8"><table><thead><tr><th></th><th id="on"></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`,
  );
  await drawn(page, () =>
    page.evaluate(() => {
      (document.querySelector(".list") as HTMLElement).scrollTop = 50;
    }),
  );
  await quiet(page);
  const found = await stained(page, "#on");
  test.info().annotations.push({ type: "stained", description: `${found}` });
  expect(found).toBeLessThan(6);
});

// A record's sleeve lies over the record, and the stripes of its picture were
// taken for something that covers the record: no light of the sleeve's own there.
test("what is part of a lit card is no cover over the one behind it", async ({ page }) => {
  await open(
    page,
    "",
    `<style>body { margin: 0; background: #e8e8e8 }
      .disc { position: absolute; left: 260px; top: 120px; width: 260px; height: 260px; border-radius: 50%; background: #444 }
      .sleeve { position: absolute; left: 120px; top: 110px; width: 280px; height: 280px; background: #fff; overflow: hidden }
      .stripes { position: absolute; inset: 60% 0 10%; background: #fbcfe8 }
    </style><div class="disc" data-depth="4"></div>
    <div class="sleeve" data-depth="14"><div class="stripes"></div></div>`,
  );
  await expect(page.locator(".sleeve")).toHaveCount(1);
  expect(await page.locator("[data-penumbra-cover]").count()).toBe(0);
});
