import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// M3.3 materials: highlights are a lighten layer on top of the shadows.
// The engine bevels every element's outline (a quarter round a couple of
// CSS px wide): the rim facing the light catches it, the far rim turns away.
// Rims are only a few pixels wide, so this file renders at 2× (as on most
// laptops): every CSS px is 2 device px.
test.use({ deviceScaleFactor: 2 });

type LightSpec = Record<string, unknown> & { type: string };

async function setLights(page: Page, lights: LightSpec[]) {
  await page.evaluate((lights) => {
    const w = window as unknown as { penumbra: { setLights(l: unknown[]): void } };
    w.penumbra.setLights(lights);
  }, lights);
}

async function setMaterial(page: Page, selector: string, material: string) {
  await page.evaluate(
    ([selector, material]) =>
      document.querySelector(selector)?.setAttribute("data-material", material),
    [selector, material] as const,
  );
}

/**
 * Brightness (red channel) of the dark button's face, of the brightest pixel
 * on its top rim and of the darkest on its bottom rim, plus the page just
 * above it (where the button's contact shadow falls on the card).
 * Columns are sampled every half CSS px, i.e. every device pixel.
 */
async function rims(page: Page) {
  const b = await box(page, "#click-me");
  const x = b.x + b.width * 0.3; // clear of the rounded corners and the text
  const steps = (from: number, to: number) =>
    Array.from(
      { length: Math.round((to - from) * 2) + 1 },
      (_, i) => [x, from + i / 2] as [number, number],
    );
  // From the first device pixel fully inside the button (its edge pixel is
  // part card, part button).
  const top = steps(b.y + 0.5, b.y + 4);
  const bottom = steps(b.bottom - 4, b.bottom - 0.5);
  // The face: inside the 8 px padding, past the widest bevel (3 px) and
  // clear of the label (whose glyphs depend on the machine's fonts).
  const px = await samplePixels(page, [[x, b.y + 5], [b.cx, b.y - 2], ...top, ...bottom]);
  const red = px.map((p) => p[0]);
  const face = red[0] ?? 0;
  return {
    face,
    above: red[1] ?? 0,
    top: Math.max(...red.slice(2, 2 + top.length)) - face,
    bottom: Math.min(...red.slice(2 + top.length)) - face,
    bottomMax: Math.max(...red.slice(2 + top.length)) - face,
  };
}

async function rimsFor(page: Page, material: string) {
  await setMaterial(page, "#click-me", material);
  // Two consecutive equal readings: the new material has been drawn.
  let last = "";
  let result = await rims(page);
  await expect(async () => {
    result = await rims(page);
    const key = JSON.stringify(result);
    const settled = key === last;
    last = key;
    expect(settled).toBe(true);
  }).toPass();
  return result;
}

test.beforeEach(async ({ page }) => {
  await waitForScene(page);
});

test("matte rims: lit edge facing the light, shaded edge away from it", async ({ page }) => {
  // Default lights: the sun is up and to the left (135°), plus sky light.
  const matte = await rimsFor(page, "matte");
  const values = JSON.stringify(matte); // printed if an assertion fails
  expect(matte.top, values).toBeGreaterThan(4);
  // The far rim darkens the face by RIM_SHADE × rim × the tilt away, a few
  // percent: on this near-black button (red ≈ 29) that is about 2 levels.
  // (An older bound of −3 held only while the overlay rendered at half
  // resolution under emulated DPR, and the button's shadow bled in.)
  expect(matte.bottom, values).toBeLessThan(-1);
  test.info().annotations.push({ type: "matte rims", description: JSON.stringify(matte) });
});

test("gloss catches more light on its rim than matte", async ({ page }) => {
  const matte = await rimsFor(page, "matte");
  const gloss = await rimsFor(page, "gloss");
  expect(gloss.top, JSON.stringify({ matte, gloss })).toBeGreaterThan(matte.top + 5);
  expect(gloss.face).toBeLessThanOrEqual(matte.face + 2); // the flat face is unchanged
  test.info().annotations.push({ type: "gloss rims", description: JSON.stringify(gloss) });
});

test("glass lets light through (paler contact shadow) and glints all round", async ({ page }) => {
  const matte = await rimsFor(page, "matte");
  const glass = await rimsFor(page, "glass");
  // Its contact shadow on the (white) card above is lighter: 65% of the
  // light passes through, so it should be about 0.35 as deep as matte's.
  const depth = (r: { above: number }) => 255 - r.above;
  expect(depth(matte), JSON.stringify({ matte, glass })).toBeGreaterThan(6);
  expect(depth(glass), JSON.stringify({ matte, glass })).toBeLessThan(depth(matte) * 0.6);
  // Fresnel: grazing edges reflect, on the side away from the light too.
  expect(glass.bottomMax).toBeGreaterThan(15);
  test.info().annotations.push({ type: "glass rims", description: JSON.stringify(glass) });
  const b = await box(page, "#click-me");
  await page.screenshot({
    path: test.info().outputPath("glass-button.png"),
    clip: { x: b.x - 16, y: b.y - 16, width: b.width + 32, height: b.height + 32 },
  });
});

test("a glossy surface shows a sheen under the cursor light", async ({ page }) => {
  const card = await box(page, ".card.tall");
  // A dark card (highlights show best on dark surfaces), lit only by the cursor.
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".card.tall");
    if (el) el.style.background = "#1d1d1f";
  });
  await setLights(page, [{ type: "cursor", strength: 0 }]);
  // Low on the card, away from its text.
  const spot: [number, number] = [card.cx, card.bottom - 50];
  const away: [number, number] = [card.cx, card.bottom - 200];
  await page.mouse.move(...spot);

  const read = async () => {
    const [at, far] = await samplePixels(page, [spot, away]);
    return { at: at?.[0] ?? 0, far: far?.[0] ?? 0 };
  };
  await setMaterial(page, ".card.tall", "matte");
  let matte = await read();
  await expect(async () => {
    matte = await read();
    expect(matte.at).toBeLessThan(40); // the bare dark face (#1d1d1f = 29)
  }).toPass();
  await setMaterial(page, ".card.tall", "gloss");
  await expect(async () => {
    const gloss = await read();
    expect(gloss.at).toBeGreaterThan(matte.at + 20); // the sheen is right under the pointer
    expect(gloss.at).toBeGreaterThan(gloss.far + 15); // and falls off around it
    test.info().annotations.push({ type: "sheen", description: JSON.stringify({ matte, gloss }) });
  }).toPass();
  await page.screenshot({
    path: test.info().outputPath("sheen.png"),
    clip: { x: card.x - 16, y: card.y - 16, width: card.width + 32, height: card.height + 32 },
  });
});

/** Red channel down a column across the button's top and bottom rims, every device pixel. */
async function rimProfile(page: Page, material: string) {
  await setMaterial(page, "#click-me", material);
  const b = await box(page, "#click-me");
  const x = b.x + b.width * 0.3;
  const column = (from: number) =>
    Array.from({ length: 12 }, (_, i) => [x, from + i / 2] as [number, number]);
  const read = async () =>
    (await samplePixels(page, [...column(b.y + 0.25), ...column(b.bottom - 6)])).map((p) => p[0]);
  let last: number[] = [];
  await expect(async () => {
    const now = await read();
    const settled = now.join() === last.join();
    last = now;
    expect(settled).toBe(true);
  }).toPass();
  return last;
}

test("half-res lighting shades rims exactly: medium matches high", async ({ page }) => {
  // Two loads at DPR 2: ~50 s in software alone, more under a parallel run.
  test.setTimeout(120_000);
  // Frosted has the widest bevel (3 CSS px): at 2× a medium-quality lighting
  // texel is 1 CSS px, so without the composite's bevel band its rim would be
  // interpolated (measured: off by up to 8 levels).
  await waitForScene(page, "/fixture.html?quality=high");
  const high = await rimProfile(page, "frosted");
  await waitForScene(page, "/fixture.html?quality=medium");
  const medium = await rimProfile(page, "frosted");
  const diff = Math.max(...high.map((v, i) => Math.abs(v - (medium[i] ?? 0))));
  expect(diff).toBeLessThanOrEqual(2);
});
