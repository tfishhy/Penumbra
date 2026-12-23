import { expect, test } from "@playwright/test";
import {
  box,
  drawn,
  framesDrawn,
  quiet,
  type Rgb,
  samplePixels,
  waitForFrames,
  waitForScene,
} from "./pixels.ts";

// Roadmap 12.3: a heading with data-depth-shape="text" casts the shadow of
// its letters, not its box (letters.html: "Lumen" at 120 px, 16 px up, a
// low sun from the upper left). Along a row just under the letters'
// baseline, the shadow follows each glyph, so the row alternates between
// shadow (under a letter) and light (the gaps); a box shadow would be even.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function row(page: import("@playwright/test").Page) {
  const b = await box(page, "#title");
  // 12 px under the letters' baseline ("Lumen" has no descenders): inside
  // their shadows, which fall about 20 px down and right.
  const baseline = await page.evaluate(() => {
    const title = document.querySelector("#title");
    const range = document.createRange();
    range.selectNodeContents(title as Node);
    const r = range.getBoundingClientRect();
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx || !title) return r.bottom;
    ctx.font = getComputedStyle(title).font;
    return r.bottom - ctx.measureText("Lumen").fontBoundingBoxDescent;
  });
  const y = baseline + 12;
  const xs = Array.from({ length: 60 }, (_, i) => b.x + 10 + (i * (b.width - 40)) / 60);
  const px = await samplePixels(
    page,
    xs.map((x) => [x, y] as [number, number]),
  );
  return px.map(luma);
}

test("a heading with data-depth-shape=text casts the shadow of its letters", async ({ page }) => {
  await waitForScene(page, "/letters.html");
  await page.waitForTimeout(1500); // the letters rasterise, then upload
  const text = await row(page);
  await waitForScene(page, "/letters.html?shape=box");
  await page.waitForTimeout(800);
  const plain = await row(page);
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  test.info().annotations.push({
    type: "letters",
    description: `spread along the row: text ${spread(text).toFixed(1)}, box ${spread(plain).toFixed(1)}; min text ${Math.min(...text).toFixed(1)}`,
  });
  expect(spread(text)).toBeGreaterThan(40); // letters and gaps
  expect(spread(plain)).toBeLessThan(15); // an even box
});

test("changing the text draws the new letters' shadow", async ({ page }) => {
  await waitForScene(page, "/letters.html");
  await page.waitForTimeout(1500);
  const before = await row(page);
  // "Lumen" → "L" in the same box: "umen" and its shadow go.
  const [lRight, oldRight] = await page.evaluate(() => {
    const title = document.querySelector("#title") as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(title);
    const old = range.getBoundingClientRect().right;
    // Pin its width (it's inline-block), so the old mask, were it kept,
    // would still stretch over the whole box.
    title.style.width = `${title.getBoundingClientRect().width}px`;
    title.textContent = "L";
    range.selectNodeContents(title);
    return [range.getBoundingClientRect().right, old];
  });
  await page.waitForTimeout(1500); // redrawn, then uploaded
  const b = await box(page, "#title");
  const xs = Array.from({ length: 60 }, (_, i) => b.x + 10 + (i * (b.width - 40)) / 60);
  // Where "umen" was, clear of the L's own shadow (it falls ~20 px right).
  const keep = xs.map((x) => x > lRight + 40 && x < oldRight);
  const after = (await row(page)).filter((_, i) => keep[i]);
  const was = before.filter((_, i) => keep[i]);
  const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
  test.info().annotations.push({
    type: "text change",
    description: `${after.length} points where "umen" was: spread before ${spread(was).toFixed(1)}, after ${spread(after).toFixed(1)}`,
  });
  expect(after.length).toBeGreaterThan(10);
  expect(spread(was)).toBeGreaterThan(40);
  expect(spread(after)).toBeLessThan(15);
});

// Roadmap 27.1: every shape was squeezed into the same square of the atlas,
// so a heading 900 px across got one texel per 7 px: its letters' shadows
// were grainy, doubled and edged with light. A word casts the same shadow
// in a wide heading as it does alone.
test("a wide heading casts the shadow each of its words would", async ({ page }) => {
  const word = async (path: string) => {
    await waitForScene(page, path);
    await page.waitForTimeout(1500); // the letters rasterise, then upload
    const b = await box(page, "#title");
    const points: [number, number][] = [];
    // "Light" and its shadow, short of the next word's.
    for (let y = -10; y < 110; y += 2)
      for (let x = -10; x < 240; x += 2) points.push([b.x + x, b.y + y]);
    return (await samplePixels(page, points)).map(luma);
  };
  const alone = await word("/letters.html?wide=word");
  const inside = await word("/letters.html?wide");
  const off = alone.reduce((sum, v, i) => sum + Math.abs(v - (inside[i] ?? 0)), 0) / alone.length;
  const line = `mean difference ${off.toFixed(2)} levels`;
  test.info().annotations.push({ type: "wide heading", description: line });
  console.log(line);
  expect(off).toBeLessThan(4);
});

// Roadmap 101.1, 101.3: letters were drawn one by one from the text in the
// markup, so a word in capitals by CSS had a shadow in small letters, Arabic one
// of letters that don't join, and an emoji one of two broken halves. Icons were
// drawn without the page's stylesheet and its sprites. The shadow falls straight
// down here, clear of what casts it: a copy of it.
const WORD = "font:700 48px/1.1 sans-serif;white-space:nowrap;color:#5a4bd8";
const word = (text: string, css = "") =>
  `<h1 class="one" data-depth-shape="text" style="${WORD};${css}">${text}</h1>`;
const icon = (inside: string, attributes = "") =>
  `<svg class="one line" data-depth-shape="alpha" width="96" height="96" viewBox="0 0 24 24" ${attributes}>${inside}</svg>`;
const disc = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="28" fill="#5a4bd8"/></svg>',
)}`;
for (const [name, html] of [
  ["capitals by CSS", word("launch it", "text-transform:uppercase")],
  ["joined letters", word("مرحبا بالعالم", "direction:rtl")],
  ["an emoji of several signs", word("Go 👩‍🚀 on")],
  ["wide spacing", word("WAVE AV", "letter-spacing:.2em")],
  ["an outline", word("Outline", "-webkit-text-stroke:2px #5a4bd8;color:transparent")],
  ["a line that runs down", word("Down", "writing-mode:vertical-rl")],
  // (Its letters were cut out of the shadow upright, a pale copy across it.)
  ["a turned word", word("Go on", "top:160px;rotate:-90deg")],
  ["an icon font", '<i class="one star" data-depth-shape="text"></i>'],
  [
    "an icon drawn by the stylesheet",
    icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>'),
  ],
  [
    "an icon of a sprite",
    `<svg width="0" height="0"><symbol id="s" viewBox="0 0 24 24"><path d="M4 4h16L12 20z"/></symbol></svg>${icon('<use href="#s"/>')}`,
  ],
  [
    "a picture that keeps its shape",
    `<img class="one" data-depth-shape="alpha" src="${disc}" style="width:200px;height:90px;object-fit:contain;padding:8px">`,
  ],
] as const)
  test(`the shadow of a word or an icon is a copy of it: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 500 });
    await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=high");
    const z = await page.evaluate(async (html) => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return 0;
      stage.className = "";
      stage.innerHTML = `<style>.one { position: absolute; left: 200px; top: 100px; margin: 0; }
        .line { fill: none; stroke: #5a4bd8; stroke-width: 2.5; }
        .star::before { content: "★"; font: 90px/1 sans-serif; color: #5a4bd8; }</style>${html}`;
      const one = stage.querySelector<HTMLElement>(".one");
      if (one instanceof HTMLImageElement) await one.decode();
      // As far down as it is tall, and a little.
      const z = Math.ceil((one?.getBoundingClientRect().height ?? 0) + 8);
      one?.setAttribute("data-depth", String(z));
      const scene = (
        window as unknown as {
          penumbra: { setLights(l: object[]): void; settled(): Promise<void> };
        }
      ).penumbra;
      scene.setLights([
        { type: "directional", angle: 180, elevation: 45, strength: 0.9, softness: 0.01 },
      ]);
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      await scene.settled();
      return z;
    }, html);
    const b = await box(page, ".one");
    const points: [number, number][] = [];
    for (let y = b.y; y < b.bottom; y += 2)
      for (let x = b.x; x < b.right; x += 2) points.push([x, y]);
    // Of what is ink or shadow, how much is both.
    const alike = async () => {
      const both = await samplePixels(page, [
        [850, 450],
        ...points,
        ...points.map(([x, y]): [number, number] => [x, y + z]),
      ]);
      const bare = luma(both[0] as Rgb);
      const is = (from: number) => points.map((_, i) => bare - luma(both[from + i] as Rgb) > 60);
      const [ink, shade] = [is(1), is(1 + points.length)];
      const common = ink.filter((v, i) => v && shade[i]).length;
      return common / Math.max(ink.filter((v, i) => v || shade[i]).length, 1);
    };
    await expect.poll(alike, { timeout: 40_000 }).toBeGreaterThan(0.6);
  });

// Roadmap 101.4: the first word of a page had the shadow of its box, a grey
// slab, until the shaders that know shapes were compiled.
test("a word casts nothing while the shader for shapes compiles", async ({ page }) => {
  await page.addInitScript(() => {
    const held: (() => void)[] = [];
    const w = window as unknown as { hold: boolean; held: typeof held };
    w.hold = false;
    w.held = held;
    const create = GPUDevice.prototype.createRenderPipelineAsync;
    GPUDevice.prototype.createRenderPipelineAsync = async function (descriptor) {
      if (w.hold) await new Promise<void>((r) => held.push(r));
      return create.call(this, descriptor);
    };
  });
  await waitForScene(page, "/letters.html?shape=box");
  const title = page.locator("#title");
  const b = await box(page, "#title");
  // Beside the heading, where the shadow of its box falls.
  const beside = async () =>
    (await samplePixels(page, [[b.right + 10, b.cy]])).map(luma)[0] as number;
  await drawn(page, () => title.evaluate((el) => el.removeAttribute("data-depth")));
  const none = [await beside(), ...(await row(page))];
  await page.evaluate(() => {
    (window as unknown as { hold: boolean }).hold = true;
  });
  const since = await framesDrawn(page);
  await title.evaluate((el: HTMLElement) => {
    el.dataset.depthShape = "text";
    el.dataset.depth = "16";
  });
  await page.waitForFunction(
    () => (window as unknown as { held: unknown[] }).held.length > 0,
    undefined,
    { timeout: 30_000 },
  );
  await waitForFrames(page, since + 1);
  const during = [await beside(), ...(await row(page))];
  await page.evaluate(() => {
    const w = window as unknown as { hold: boolean; held: (() => void)[] };
    w.hold = false;
    for (const go of w.held) go();
  });
  await quiet(page);
  const after = [await beside(), ...(await row(page))];
  const most = (v: number[]) => Math.max(...v.map((l, i) => Math.abs(l - (none[i] ?? 0))));
  test.info().annotations.push({
    type: "held",
    description: `furthest from no shadow: held ${most(during).toFixed(1)}, compiled ${most(after).toFixed(1)}`,
  });
  expect(most(during)).toBeLessThan(3);
  expect(most(after)).toBeGreaterThan(40);
});
