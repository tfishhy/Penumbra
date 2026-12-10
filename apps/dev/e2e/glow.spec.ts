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
    // The bounce code arrives as its own chunk: wait for the glow.
    expect(sum(px[0] ?? [0, 0, 0])).toBeGreaterThan(120);
  }).toPass({ timeout: 10_000 });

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
  }).toPass({ timeout: 10_000 });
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
