import { expect, test } from "@playwright/test";
import { drawn, samplePixels, waitForScene } from "./pixels.ts";

// Night and glare (roadmap 9.2, 9.3). Night: a room lit only by its lamps.
// Away from every lamp the page falls to near-black; in a lamp's pool it
// keeps its colour. Glare (9.3): the lamp itself glows where it hangs.

test.use({ viewport: { width: 1280, height: 800 } });

interface Scene {
  setNight(n: number): void;
  setLights(lights: object[]): void;
  settled(): Promise<void>;
}

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("night: far from the lamp the room is dark, in its pool the page keeps its light", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await page.waitForTimeout(800);
  // The lab's lamp hangs at (0.36, 0.42) of the viewport; the far corner is
  // ~900 px from it (four lamp heights).
  const pool: [number, number] = [Math.round(1280 * 0.36), Math.round(800 * 0.42)];
  const far: [number, number] = [1270, 790];
  const [dayPool = [], dayFar = []] = await samplePixels(page, [pool, far]);
  // The lamp alone (the lab's sky would fill the dark in: see the next test).
  await drawn(page, () =>
    page.evaluate(([x, y]) => {
      const scene = (window as unknown as { penumbra: Scene }).penumbra;
      scene.setLights([
        { type: "point", x, y, height: 220, size: 40, radius: 1100, strength: 0.7 },
      ]);
      scene.setNight(1);
    }, pool),
  );
  const [nightPool = [], nightFar = []] = await samplePixels(page, [pool, far]);
  test.info().annotations.push({
    type: "night",
    description: `pool ${dayPool.join(",")} → ${nightPool.join(",")}; far ${dayFar.join(",")} → ${nightFar.join(",")}`,
  });
  expect(lum(nightFar)).toBeLessThanOrEqual(lum(dayFar) * 0.15);
  expect(lum(nightPool)).toBeGreaterThanOrEqual(lum(dayPool) * 0.8);
});

test("night fill: a sky light keeps the dark readable, and moonlight lights a dark page", async ({
  page,
}) => {
  await waitForScene(page, "/scenarios.html?s=day");
  await page.waitForTimeout(800);
  // The page under the last card, far from the (off-page) lamp.
  const at = await page.evaluate(() => {
    const r = document.querySelector(".cards article:last-child")?.getBoundingClientRect();
    return [(r?.x ?? 0) + 20, (r?.bottom ?? 0) + 40] as [number, number];
  });
  const lamp = { type: "point", x: -400, y: -400, height: 200, radius: 600, strength: 0.5 };
  // Encoded (sRGB) value of the page, averaged over its channels.
  const encoded = (c: number[]) => ((c[0] ?? 0) + (c[1] ?? 0) + (c[2] ?? 0)) / 765;
  await drawn(page, () =>
    page.evaluate(() => (window as unknown as { penumbra: Scene }).penumbra.setLights([])),
  );
  const day = encoded((await samplePixels(page, [at]))[0] ?? []);
  const light = async (lights: object[]) => {
    // Night's shading is loaded and compiled at its first use: on a slow host
    // that outlasted a fixed wait, and "dark" was sampled in daylight.
    await drawn(page, () =>
      page.evaluate((ls) => {
        const scene = (window as unknown as { penumbra: Scene }).penumbra;
        scene.setLights(ls);
        scene.setNight(1);
      }, lights),
    );
    return encoded((await samplePixels(page, [at]))[0] ?? []);
  };
  const dark = await light([lamp]);
  const filled = await light([lamp, { type: "ambient", strength: 0.3 }]);
  const moon = await light([
    {
      type: "directional",
      angle: 120,
      elevation: 35,
      color: "#a9c2ff",
      intensity: 0.5,
      strength: 0.5,
    },
  ]);
  // Night multiplies the page and its text alike, by k = night / day of
  // their encoded colours. The page's muted body text (#645c52) on its page
  // (#efe9e1) then keeps this contrast (WCAG, on linearised values).
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const contrast = (lit: number) => {
    const k = lit / day;
    const page = lin((0xe9 / 255) * k);
    const ink = lin((0x5c / 255) * k);
    return (page + 0.05) / (ink + 0.05);
  };
  test.info().annotations.push({
    type: "night fill",
    description: JSON.stringify({
      day,
      dark,
      filled,
      moon,
      contrast: [contrast(dark), contrast(filled)],
    }),
  });
  expect(contrast(filled)).toBeGreaterThanOrEqual(3);
  expect(filled).toBeGreaterThan(dark * 2);
  expect(moon).toBeGreaterThan(dark * 2);
});

test("glare: a lamp glows where it hangs, and nowhere else", async ({ page }) => {
  const at: [number, number] = [Math.round(1280 * 0.36), Math.round(800 * 0.42)];
  const points: [number, number][] = [at, [at[0] + 30, at[1]], [at[0] + 400, at[1] + 300]];
  const sample = async (glare: number) => {
    await waitForScene(page, `/lab.html?light=lamp&haze=0&theme=dark&glare=${glare}`);
    await page.waitForTimeout(800);
    return samplePixels(page, points);
  };
  const off = await sample(0);
  const on = await sample(1);
  test.info().annotations.push({
    type: "glare",
    description: `off ${off.map((c) => c.join(",")).join(" | ")}; on ${on.map((c) => c.join(",")).join(" | ")}`,
  });
  const [core = [], near = [], far = []] = on;
  const [core0 = [], near0 = [], far0 = []] = off;
  expect(lum(core) - lum(core0)).toBeGreaterThan(40);
  expect(lum(near) - lum(near0)).toBeGreaterThan(8);
  expect(lum(core)).toBeGreaterThan(lum(near));
  expect(Math.abs(lum(far) - lum(far0))).toBeLessThan(4);
});

test("night: a lamp's shadow is the room without that lamp, never darker", async ({ page }) => {
  // At night a lamp's shadow is where its light doesn't arrive: the spot is
  // lit by everything else (the fill), exactly as if the lamp were off. The
  // shadow used to be counted twice (the lamp's light taken out of the room
  // *and* the day-time shadow multiplied on top), so a full shadow came out
  // (1 − strength) × as bright as the room with no lamp at all.
  await waitForScene(page, "/scenarios.html?s=day");
  await page.waitForTimeout(800);
  // The page in the gap right of the hero card (24 px high), with a low lamp
  // left of the card at its middle: the card's shadow, scaled by
  // 80 / (80 − 24) ≈ 1.4 about the lamp, covers the gap in full umbra.
  const r = await page.evaluate(() => {
    const b = document.querySelector(".intro")?.getBoundingClientRect();
    return { x: b?.x ?? 0, right: b?.right ?? 0, cy: (b?.y ?? 0) + (b?.height ?? 0) / 2 };
  });
  const at: [number, number] = [r.right + 20, r.cy];
  const fill = { type: "ambient", strength: 0.3 };
  const lamp = {
    type: "point",
    x: r.x - 100,
    y: r.cy,
    height: 80,
    size: 10,
    radius: 3000,
    strength: 0.5,
  };
  const light = async (lights: object[]) => {
    await page.evaluate((ls) => {
      const scene = (window as unknown as { penumbra: Scene }).penumbra;
      scene.setLights(ls);
      scene.setNight(1);
    }, lights);
    // Night's shaders compile in the background (loaded on first use).
    await page.evaluate(() => (window as unknown as { penumbra: Scene }).penumbra.settled());
    await page.waitForTimeout(800);
    return (await samplePixels(page, [at]))[0] ?? [];
  };
  const off = await light([fill]);
  const shadowed = await light([fill, lamp]);
  test.info().annotations.push({
    type: "night shadow",
    description: `lamp off ${off.join(",")}; in its shadow ${shadowed.join(",")}`,
  });
  // The lamp's bounce off the floor may lift it a little; never darken it.
  expect(lum(shadowed)).toBeGreaterThanOrEqual(lum(off) - 1.5);
});
