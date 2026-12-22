import { expect, type Page, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Half/quarter-resolution lighting must look like full resolution. The
// edge-aware upsample shades edges exactly, so differences are limited to
// interpolation inside very sharp shadows (tiny height gaps).
// Measured at dpr 1: medium max 6 levels, low max 11.

const GRID: [number, number][] = [];
for (let y = 190; y < 600; y += 3) for (let x = 20; x < 1100; x += 3) GRID.push([x, y]);

async function render(page: Page, quality: string) {
  await waitForScene(page, `/fixture.html?quality=${quality}`);
  await page.waitForTimeout(200);
  return samplePixels(page, GRID);
}

function maxDiff(a: number[][], b: number[][]) {
  let max = 0;
  a.forEach((px, i) => {
    px.forEach((c, k) => {
      max = Math.max(max, Math.abs(c - (b[i]?.[k] ?? 0)));
    });
  });
  return max;
}

test("medium and low quality match full resolution closely", async ({ page }) => {
  const high = await render(page, "high");
  const medium = await render(page, "medium");
  const low = await render(page, "low");
  const dm = maxDiff(high, medium);
  const dl = maxDiff(high, low);
  test.info().annotations.push({
    type: "quality",
    description: `max diff vs high: medium ${dm}, low ${dl}`,
  });
  expect(dm).toBeLessThanOrEqual(8);
  expect(dl).toBeLessThanOrEqual(16);
  // Sanity: the shadows are really there (not three identical blank renders).
  expect(Math.min(...high.map((p) => p[1] ?? 255))).toBeLessThan(200);
});

test("an icon on a bevelled card leaves no gap in the lighting around it", async ({ page }) => {
  // The composite shades only the quarter tiles an outline passes near. An
  // icon's mask gave no real distance away from it, so the whole of a card
  // with a wide bevel (translucent: 8 px) counted as edge, but its tiles
  // didn't: the lighting was missing there in blocks (53 levels off).
  const grid: [number, number][] = [];
  for (let y = 104; y < 396; y += 4) for (let x = 104; x < 596; x += 4) grid.push([x, y]);
  const shot = async (quality: string) => {
    await waitForScene(page, `/fixture.html?quality=${quality}`);
    await page.evaluate(async () => {
      document.querySelector("main")?.remove();
      const card = document.createElement("div");
      card.dataset.depth = "6";
      card.dataset.material = "translucent";
      card.style.cssText =
        "position:absolute;left:100px;top:100px;width:500px;height:300px;background:#ddd;border-radius:16px";
      card.innerHTML = `<svg data-depth="40" data-depth-shape="alpha" width="64" height="64"
        viewBox="0 0 64 64" style="position:absolute;left:200px;top:100px"
        ><circle cx="32" cy="32" r="28" fill="#36c"/></svg>`;
      document.body.append(card);
    });
    // The icon's shadow, down and to the right of it: drawn once its mask is.
    await expect
      .poll(async () => (await samplePixels(page, [[355, 260]]))[0]?.[0] ?? 255)
      .toBeLessThan(205);
    return samplePixels(page, grid);
  };
  const high = await shot("high");
  expect(maxDiff(high, await shot("medium"))).toBeLessThanOrEqual(8);
});

test("auto measures GPU time and picks the resolution", async ({ page }) => {
  // SwiftShader's frames take hundreds of ms, far over the 4 ms budget, so
  // auto must step down from medium to low after a window of drawn frames.
  await waitForScene(page, "/fixture.html?quality=auto");
  type S = { quality: string; level: string; lightingSize: [number, number] };
  const stats = () =>
    page.evaluate(() => (window as unknown as { penumbra: { stats(): S } }).penumbra.stats());
  const first = await stats();
  expect(first.quality).toBe("auto");
  await expect(async () => {
    await page.evaluate(() => {
      const w = window as unknown as { penumbra: { setLight(l: { angle: number }): void } };
      w.penumbra.setLight({ angle: 130 + Math.random() * 10 });
    });
    await page.waitForTimeout(50);
    const s = await stats();
    expect(s.level).toBe("low");
    expect(s.lightingSize).toEqual([320, 244]); // 1280 × (720 + 2 × 128 margin) at ¼
  }).toPass({ timeout: 60_000 });

  // A fixed preset turns auto off again.
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setQuality(q: string): void } }).penumbra.setQuality(
      "medium",
    ),
  );
  await expect(async () => {
    await page.evaluate(() => {
      const w = window as unknown as { penumbra: { setLight(l: { angle: number }): void } };
      w.penumbra.setLight({ angle: 130 + Math.random() * 10 });
    });
    await page.waitForTimeout(50);
    const s = await stats();
    expect(s.level).toBe("medium");
    expect(s.lightingSize).toEqual([640, 488]); // with the 128 px margins
  }).toPass({ timeout: 45_000 });
});

test("auto degrades gracefully: below low it turns bounce off, then haze, then spreads its draws out", async ({
  page,
}) => {
  // Five steps down, each decided on 12 measured frames: about 60 frames,
  // at 2 s and more each on a slow runner.
  test.setTimeout(480_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  // The lab with a lamp, haze and the glowing orb. "open" is lit haze with
  // nothing in the way; "glow" is the page just right of the orb, where its
  // bounce light tints it.
  const points = async () => {
    const orb = await page.locator(".orb").boundingBox();
    if (!orb) throw new Error("no orb");
    return [
      [275, 692],
      [orb.x + orb.width + 14, orb.y + orb.height / 2],
    ] as [number, number][];
  };
  const read = async (path: string) => {
    await waitForScene(page, path);
    await page.waitForTimeout(1200);
    return samplePixels(page, await points());
  };
  const full = await read("/lab.html?light=lamp&haze=1&theme=dark&quality=low");
  const plain = await read("/lab.html?light=lamp&haze=0&theme=dark&quality=low&bounce=0");

  // SwiftShader takes hundreds of ms a frame: auto must walk all the way down.
  await waitForScene(page, "/lab.html?light=lamp&haze=1&theme=dark&quality=auto");
  type S = { level: string; effectsOff: string[]; drawInterval: number };
  const stats = () =>
    page.evaluate(() => (window as unknown as { penumbra: { stats(): S } }).penumbra.stats());
  await expect(async () => {
    await page.evaluate(() => {
      const w = window as unknown as {
        penumbra: { lights: unknown[]; setLights(l: unknown[]): void };
      };
      w.penumbra.setLights([...w.penumbra.lights]);
    });
    await page.waitForTimeout(100);
    const s = await stats();
    expect(s.level).toBe("low");
    expect(s.effectsOff).toEqual(["bounce", "haze"]);
    expect(s.drawInterval).toBeGreaterThan(1);
  }).toPass({ timeout: 360_000 });
  await page.waitForTimeout(3000); // a few spread-out draws
  const degraded = await samplePixels(page, await points());
  const s = await stats();
  test.info().annotations.push({
    type: "degraded",
    description: `${s.level}, off ${s.effectsOff.join("+")}, every ${s.drawInterval} frames; open ${full[0]?.join(",")} (all on) → ${degraded[0]?.join(",")} (plain ${plain[0]?.join(",")}); by the orb ${full[1]?.join(",")} → ${degraded[1]?.join(",")} (plain ${plain[1]?.join(",")})`,
  });
  const luma = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Haze and the orb's glow are gone: the page reads as it does without them.
  for (const k of [0, 1]) {
    expect(Math.abs(luma(degraded[k] ?? []) - luma(plain[k] ?? []))).toBeLessThan(4);
  }
  expect(luma(full[0] ?? []) - luma(plain[0] ?? [])).toBeGreaterThan(8);
});
