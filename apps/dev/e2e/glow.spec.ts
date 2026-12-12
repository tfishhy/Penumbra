import { expect, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// The look of the glow itself (docs/LIGHTING_ROADMAP.md, Phase 0), on
// glow.html in the dark theme, at DPR 2 so single device pixels at the
// emitter's edge are visible.

test.use({ deviceScaleFactor: 2 });

/** Hue angle in degrees (0..360) of an RGB colour. */
function hue([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

const sum = (c: Rgb) => c[0] + c[1] + c[2];

test("the glow keeps the emitter's hue, brightening up to its edge with no rim", async ({
  page,
}) => {
  await waitForScene(page, "/glow.html?theme=dark&quality=medium");
  const g = await box(page, "#glow");
  const y = g.cy;
  // Half-CSS-px steps (device pixels) from 8 px outside the left edge to 3 px inside.
  const xs = Array.from({ length: 23 }, (_, i) => g.x - 8 + i * 0.5);
  let px: Rgb[] = [];
  await expect(async () => {
    px = await samplePixels(
      page,
      xs.map((x) => [x, y]),
    );
    // The bounce code arrives as its own chunk, then the rim shader's: wait
    // for the glow (30 s: a full parallel run on SwiftShader once took over 10).
    expect(sum(px[0] ?? [0, 0, 0])).toBeGreaterThan(120);
  }).toPass({ timeout: 30_000 });

  const outside = px.slice(0, 16); // x < edge
  const inside = px.slice(16); // x ≥ edge
  const face = inside.at(-1) ?? [0, 0, 0];
  const emitterHue = hue(face);
  for (const c of outside) {
    expect(Math.abs(hue(c) - emitterHue), `hue of ${c}`).toBeLessThan(10);
  }
  // Brighter toward the emitter, pixel by pixel: no dark ring at its edge
  // (a little slack for the dither's ±½ step per channel).
  for (let i = 1; i < outside.length; i++) {
    expect(sum(outside[i] ?? [0, 0, 0]), `x=${xs[i]}`).toBeGreaterThanOrEqual(
      sum(outside[i - 1] ?? [0, 0, 0]) - 3,
    );
  }
  // The emitter shows its own CSS colour (#ff7a1a): no highlight or veil
  // washes it out.
  const css: Rgb = [255, 122, 26];
  for (let i = 0; i < 3; i++)
    expect(Math.abs((face[i] ?? 0) - (css[i] ?? 0)), `face ${face}`).toBeLessThanOrEqual(4);
  // Bloom: the page right beside the edge glows at well over half the
  // emitter's own red.
  expect(outside.at(-1)?.[0] ?? 0).toBeGreaterThan(0.55 * (face[0] ?? 0));
  // No lighter (whitish) rim on the emitter: its edge pixels match its face.
  for (const c of inside) {
    expect(Math.abs(sum(c) - sum(face)), `edge ${c} vs face ${face}`).toBeLessThanOrEqual(8);
  }
});

test("the glow is smooth: no rings or steps along a line out from the emitter", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&quality=medium");
  const orb = await box(page, ".orb");
  // A diagonal (where cascade lobes and rings showed most) from just
  // outside the orb's outline to 140 px away, every CSS px.
  const r = orb.width / 2;
  const points = Array.from({ length: 140 }, (_, i) => {
    const d = r + 3 + i;
    return [orb.cx - d * Math.SQRT1_2, orb.cy - d * Math.SQRT1_2] as [number, number];
  });
  let px: Rgb[] = [];
  await expect(async () => {
    px = await samplePixels(page, points);
    expect(sum(px[0] ?? [0, 0, 0])).toBeGreaterThan(sum(px.at(-1) ?? [0, 0, 0]) + 60);
    // 30 s: the lab compiles several pipeline variants (haze, glass, frames)
    // plus the bounce chunk, and rebuilds the shader for each lazy shader
    // chunk; on SwiftShader under a parallel run that took over 20 s once
    // (alone: ~5 s), and over 30 s once in Phase 22's runs (22.1).
  }).toPass({ timeout: 60_000 });
  // Smooth light has small second differences (curvature). A ring or a
  // step makes a spike; measured on the red channel (the glow's own),
  // averaged over 3 px to see past the dither.
  const red = px.map((c) => c[0]);
  const avg = red.map(
    (_, i) => ((red[i - 1] ?? red[i] ?? 0) + (red[i] ?? 0) + (red[i + 1] ?? red[i] ?? 0)) / 3,
  );
  let worst = 0;
  for (let i = 2; i < avg.length - 2; i++) {
    worst = Math.max(worst, Math.abs((avg[i + 1] ?? 0) - 2 * (avg[i] ?? 0) + (avg[i - 1] ?? 0)));
  }
  test.info().annotations.push({ type: "glow curvature", description: worst.toFixed(2) });
  // Measured: 1.0 with the fluence blur, 2.3 without it (rings, lobes).
  expect(worst, JSON.stringify(red)).toBeLessThan(1.6);
});

/** WCAG relative luminance of an sRGB colour. */
function luminance([r, g, b]: Rgb): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Contrast of the text in the near card's paragraph, on its glow-facing side. */
async function textContrast(page: import("@playwright/test").Page, path: string) {
  await waitForScene(page, path);
  await page.waitForTimeout(1500); // the bounce chunk loads after "ready"
  const b = await box(page, "#near p");
  const points: [number, number][] = [];
  for (let y = b.y; y < b.bottom; y += 0.5) {
    for (let x = b.x; x < b.x + 60; x += 0.5) points.push([x, y]);
  }
  const ls = (await samplePixels(page, points)).map(luminance).sort((p, q) => p - q);
  const bg = ls[Math.floor(ls.length * 0.05)] ?? 0;
  const text = ls[Math.floor(ls.length * 0.98)] ?? 0;
  return (text + 0.05) / (bg + 0.05);
}

for (const theme of ["dark", "light"]) {
  test(`text in the glow keeps its contrast (${theme})`, async ({ page }) => {
    const plain = await textContrast(page, `/glow.html?bounce=0&theme=${theme}`);
    const lit = await textContrast(page, `/glow.html?theme=${theme}`);
    test.info().annotations.push({ type: "contrast", description: `${plain} -> ${lit}` });
    expect(lit, `without glow ${plain.toFixed(2)}`).toBeGreaterThan(plain * 0.8);
    expect(lit).toBeGreaterThan(7); // WCAG AAA for body text
  });
}

// Roadmap 8.1: a glowing element lights the edges turned toward it. The
// near card's left edge faces the button (at the button's height); its
// right edge faces away. "Warmth" is r − b: the glow is orange.
for (const theme of ["light", "dark"]) {
  test(`edges facing a glowing element catch its light (${theme})`, async ({ page }) => {
    await waitForScene(page, `/glow.html?theme=${theme}&quality=medium`);
    const near = await box(page, "#near");
    const y = (await box(page, "#glow")).cy;
    const warmth = (c: Rgb) => c[0] - c[2];
    let px: Rgb[] = [];
    await expect(async () => {
      px = await samplePixels(page, [
        [near.x + 1, y],
        [near.x + 16, y],
        [near.right - 1.5, y],
        [near.right - 16, y],
      ]);
      // Facing the glow: the edge is warmer than the top just inside it.
      expect(warmth(px[0] ?? [0, 0, 0]) - warmth(px[1] ?? [0, 0, 0])).toBeGreaterThan(15);
      // 45 s: glow.html loads the bounce chunk after "ready" and rebuilds
      // its shader; under a parallel software run that took over 15 s (22.1).
    }).toPass({ timeout: 45_000 });
    test.info().annotations.push({
      type: `rim ${theme}`,
      description: `facing edge ${px[0]?.join(",")} vs inside ${px[1]?.join(",")}; far edge ${px[2]?.join(",")} vs inside ${px[3]?.join(",")}`,
    });
    // Facing away: no warmer than its inside.
    expect(warmth(px[2] ?? [0, 0, 0]) - warmth(px[3] ?? [0, 0, 0])).toBeLessThan(6);
  });
}
