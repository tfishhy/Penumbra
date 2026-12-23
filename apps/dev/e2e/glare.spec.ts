import { expect, type Page, test } from "@playwright/test";
import { drawn, quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 31.4: the glow of a light where it hangs: a small core, nearly
// white, in a wide halo of the light's colour that deepens as it fades. In
// the light lab (1280×800) with its cards taken away.
test.use({ viewport: { width: 1280, height: 800 } });

const luminance = (c: Rgb) => {
  const [r = 0, g = 0, b = 0] = c.map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const sum = ([r, g, b]: Rgb) => r + g + b;
/** How far a colour is from grey, 0..1. */
const saturation = (c: Rgb) => 1 - Math.min(...c) / Math.max(...c, 1);

const setLights = (page: Page, lights: object[]) =>
  drawn(page, () =>
    page.evaluate((lights) => {
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    }, lights),
  );
async function bare(page: Page, html = "") {
  await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
  await drawn(page, () =>
    page.evaluate((html) => {
      const stage = document.querySelector(".stage");
      if (stage) stage.innerHTML = html;
    }, html),
  );
}
const TUBE = { type: "tube", x1: 400, y1: 150, x2: 400, y2: 700, color: "#ff2f9e", strength: 0 };

/** The colours straight out from the tube, averaged down a strip of it (dithering). */
async function profile(page: Page, length: number): Promise<Rgb[]> {
  const rows = Array.from({ length: 16 }, (_, i) => 392 + i);
  const px = await samplePixels(
    page,
    rows.flatMap((y) => Array.from({ length }, (_, i): [number, number] => [400 + i, y])),
  );
  return Array.from({ length }, (_, i) =>
    [0, 1, 2].map((c) => rows.reduce((s, _r, k) => s + (px[k * length + i]?.[c] ?? 0), 0) / 16),
  ) as Rgb[];
}

test("a neon tube glows white at its core and deeper in colour outside, with no ring", async ({
  page,
}) => {
  await bare(page);
  await setLights(page, [TUBE]);
  const plain = await profile(page, 420); // its light on the page, no glow
  await setLights(page, [{ ...TUBE, glare: 1 }]);
  const line = await profile(page, 420);
  expect(Math.min(...(line[0] ?? []))).toBeGreaterThan(200); // nearly white
  expect(saturation(line[30] ?? [0, 0, 0])).toBeGreaterThan(0.6);
  // Its own colour shows more the further out: what the light adds there.
  const page0 = line.at(-1) ?? [0, 0, 0];
  const added = (i: number) =>
    (line[i] ?? page0).map((v, k) => Math.max(v - (plain[i]?.[k] ?? 0), 0)) as Rgb;
  expect(saturation(added(90))).toBeGreaterThan(saturation(added(30)) + 0.03);
  // Never brighter further out (a third of a level is dither), and no step:
  // past the core, the slope changes little from one px to the next.
  for (let i = 1; i < line.length; i++)
    expect(sum(line[i] ?? page0), `${i} px out`).toBeLessThan(sum(line[i - 1] ?? page0) + 1);
  const smooth = line.map((_, i) => {
    const near = line.slice(Math.max(i - 3, 0), i + 4);
    return near.reduce((s, c) => s + sum(c), 0) / near.length;
  });
  for (let i = 40; i < 400; i++)
    expect(
      Math.abs((smooth[i + 8] ?? 0) - 2 * (smooth[i] ?? 0) + (smooth[i - 8] ?? 0)),
      `${i} px out`,
    ).toBeLessThan(12);
});

test("glareSize and glareFalloff set how wide the halo is and how fast it fades", async ({
  page,
}) => {
  await bare(page);
  await setLights(page, [TUBE]);
  const plain = (await profile(page, 300)).map(sum);
  const at = async (fields: object) => {
    await setLights(page, [{ ...TUBE, glare: 1, ...fields }]);
    const line = await profile(page, 300);
    return (i: number) => sum(line[i] ?? [0, 0, 0]) - (plain[i] ?? 0);
  };
  const small = await at({ glareSize: 30 });
  const large = await at({ glareSize: 120 });
  const tight = await at({ glareSize: 120, glareFalloff: 6 });
  expect(large(100)).toBeGreaterThan(2.5 * small(100));
  expect(large(200)).toBeGreaterThan(1.5 * tight(200));
  expect(Math.abs(large(0) - small(0))).toBeLessThan(12); // the core stays
});

test("text in the glow keeps 4.5:1, and a glowing element isn't ringed", async ({ page }) => {
  // Swatches in the text's colour beside the page's, 24 px and more from the
  // lamp's core, on the page and on a raised card.
  const ink = [24, 60, 110, 180];
  const swatches = (top: number) =>
    ink
      .map(
        (d) =>
          `<div style="left:${640 + d}px;top:${top}px;width:8px;height:8px;background:#c9c6d0"></div>`,
      )
      .join("");
  await bare(
    page,
    `${swatches(300)}<div data-depth="12" style="left:600px;top:480px;width:300px;height:120px;background:#1f1e26"></div>${swatches(530)}
     <div id="lit" data-depth="8" data-light="#ff8a1f" data-glare="1 60 3" style="left:200px;top:500px;width:120px;height:120px;border-radius:60px;background:#ff8a1f"></div>`,
  );
  const lamp = { type: "point", x: 640, height: 300, size: 12, radius: 500, color: "#ffb46b" };
  for (const y of [304, 534]) {
    await setLights(page, [{ ...lamp, y, glare: 1, strength: 0.4 }]);
    const pixels = await samplePixels(
      page,
      ink.flatMap((d): [number, number][] => [
        [640 + d + 4, y],
        [640 + d + 14, y],
      ]),
    );
    ink.forEach((d, i) => {
      const ratio = contrast(pixels[2 * i] ?? [0, 0, 0], pixels[2 * i + 1] ?? [0, 0, 0]);
      expect(ratio, `${d} px from the lamp at y ${y}`).toBeGreaterThan(4.5);
    });
  }
  // Out from the round element's edge, straight and at 45°: as bright (its
  // glow is round), and falling from the element's own brightness.
  const out = (r: number, a: number): [number, number] => [
    260 + r * Math.cos(a),
    560 + r * Math.sin(a),
  ];
  const [face, rim, further, diagonal] = (await samplePixels(page, [
    out(40, Math.PI),
    out(64, Math.PI),
    out(90, Math.PI),
    out(90, (3 * Math.PI) / 4),
  ])) as [Rgb, Rgb, Rgb, Rgb];
  expect(sum(rim)).toBeLessThan(sum(face));
  expect(sum(further)).toBeLessThan(sum(rim));
  expect(sum(further)).toBeGreaterThan(80);
  expect(Math.abs(sum(further) - sum(diagonal))).toBeLessThan(12);
});

// Roadmap 37.1: a word that is a light glows from its letters.
test("letters glow along their strokes, a box from its outline", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=spot&theme=dark&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (stage) stage.className = "";
      // Two bars with a wide gap, drawn as text: "I" twice in a heavy sans.
      if (stage)
        stage.innerHTML = `<h2 id="word" data-depth="8" data-depth-shape="text" data-light="#30ff90" data-glare="0.9 60" style="position:absolute;left:200px;top:200px;margin:0;color:#e8fff2;font:900 140px/1.2 Arial,sans-serif;white-space:pre">I    I</h2>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([{ type: "ambient", strength: 0.2 }]);
    }),
  );
  // The letters are drawn once their font is there, then the lighting again.
  await quiet(page);
  const box = await page.evaluate(() => {
    const r = (document.querySelector("#word") as HTMLElement).getBoundingClientRect();
    // Where the first letter's ink ends (its box is wider).
    const ctx = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    ctx.font = "900 140px Arial, sans-serif";
    const end = r.left + ctx.measureText("I").actualBoundingBoxRight;
    return { y: r.top + r.height / 2, middle: r.left + r.width / 2, end };
  });
  const green = async (points: [number, number][]) =>
    (await samplePixels(page, points)).map(([r, g]) => g - r);
  const [beside = 0, near = 0, gap = 0] = await green([
    [box.end + 3, box.y],
    [box.end + 12, box.y],
    [box.middle, box.y],
  ]);
  test.info().annotations.push({ type: "green", description: `${beside} ${near} ${gap}` });
  console.log(beside, near, gap);
  // Inside the word's box all three: only the letters tell them apart.
  expect(beside).toBeGreaterThan(near + 10);
  expect(near).toBeGreaterThan(gap + 5);
});

// A button on a glowing card lay under all of its rim's light.
test("what stands on a glowing card keeps its colour, and its words", async ({ page }) => {
  const card = (glare: string) =>
    `<div id="card" data-depth="12" data-light="#7a5cff" ${glare} style="position:absolute;left:300px;top:200px;width:400px;height:220px;background:#1b1c25"><div data-depth="4" style="position:absolute;left:160px;top:80px;width:90px;height:50px;background:#23232b"></div><div data-depth="4" style="position:absolute;right:-20px;top:-20px;width:40px;height:40px;background:#23232b"></div></div>`;
  const at: [number, number][] = [
    [505, 305], // the middle of the button
    [500, 193], // the page above the card
    [700, 200], // a badge on its corner: in front of the edge that glows
  ];
  await bare(page, card(""));
  await setLights(page, [{ type: "ambient", strength: 0.2 }]);
  const [plain, dark] = (await samplePixels(page, at)) as [Rgb, Rgb, Rgb];
  await bare(page, card('data-glare="0.8 34"'));
  await setLights(page, [{ type: "ambient", strength: 0.2 }]);
  const [button, rim, badge] = (await samplePixels(page, at)) as [Rgb, Rgb, Rgb];
  test.info().annotations.push({
    type: "button",
    description: `${plain} ${button} rim ${rim} badge ${badge}`,
  });
  expect(sum(rim)).toBeGreaterThan(sum(dark) + 60);
  expect(sum(button)).toBeLessThan(sum(plain) + 60);
  for (const top of [button, badge]) expect(contrast(top, [255, 255, 255])).toBeGreaterThan(7);
});
