import { expect, type Page, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// M4 bounce light, on glow.html: an orange emissive button, a card next to
// it, a far card and a tall wall under it. Each check compares the lit page
// with the same page rendered with ?bounce=0, so shadows and highlights
// cancel out and only the glow's veil is left.

/** How much a point was tinted toward orange: the blue channel's drop. */
const tint = (glow: Rgb, plain: Rgb) => plain[2] - glow[2];

async function sample(page: Page, path: string, points: [number, number][]) {
  await waitForScene(page, path);
  return samplePixels(page, points);
}

/** Points of interest, from the layout. */
async function layout(page: Page) {
  await waitForScene(page, "/glow.html?bounce=0");
  const glow = await box(page, "#glow");
  const near = await box(page, "#near");
  const far = await box(page, "#far");
  const wall = await box(page, "#wall");
  // Below the cards' text, clear of their rims.
  const y = near.bottom - 24;
  // The page below the wall, and the point just as far above the button.
  const gap = wall.bottom + 30 - glow.bottom;
  return {
    nearLeft: [near.x + 14, y] as [number, number],
    nearRight: [near.right - 14, y] as [number, number],
    farLeft: [far.x + 14, y] as [number, number],
    shadowed: [glow.cx, glow.bottom + gap] as [number, number],
    open: [glow.cx, glow.y - gap] as [number, number],
  };
}

/** Sample the points without and with bounce (polling until the glow is drawn). */
async function compare(page: Page, points: [number, number][], query = "") {
  const plain = await sample(page, `/glow.html?bounce=0${query}`, points);
  await waitForScene(page, `/glow.html?quality=medium${query}`);
  let lit: Rgb[] = [];
  // The bounce code arrives as a separate chunk: the glow appears a frame
  // or two after the scene is ready.
  await expect(async () => {
    lit = await samplePixels(page, points);
    expect(tint(lit[0] ?? [0, 0, 0], plain[0] ?? [0, 0, 0])).not.toBe(0);
  }).toPass({ timeout: 90_000 });
  return { plain, lit };
}

test("a glowing button tints the card next to it, fading with distance", async ({ page }) => {
  const p = await layout(page);
  const { plain, lit } = await compare(page, [p.nearLeft, p.nearRight, p.farLeft]);
  const [left, right, far] = [0, 1, 2].map((i) => tint(lit[i] ?? [0, 0, 0], plain[i] ?? [0, 0, 0]));
  expect(left, "the near card's side facing the button turns orange").toBeGreaterThan(10);
  expect(right ?? 0, "less so on its far side").toBeLessThan((left ?? 0) / 2);
  expect(Math.abs(far ?? 0), "the far card is out of reach").toBeLessThanOrEqual(2);
  // Orange: red is kept while blue drops.
  const near = lit[0] ?? [0, 0, 0];
  expect(near[0]).toBeGreaterThan(near[2] + 8);
});

test("a tall element casts a glow shadow", async ({ page }) => {
  const p = await layout(page);
  // The same distance from the button: above it in the open, below it
  // behind the wall (depth 40).
  const { plain, lit } = await compare(page, [p.open, p.shadowed]);
  const open = tint(lit[0] ?? [0, 0, 0], plain[0] ?? [0, 0, 0]);
  const shadowed = tint(lit[1] ?? [0, 0, 0], plain[1] ?? [0, 0, 0]);
  expect(open).toBeGreaterThan(10);
  expect(shadowed, `open ${open}, behind the wall ${shadowed}`).toBeLessThan(open / 3);
});

test("data-emission sets the glow colour", async ({ page }) => {
  const p = await layout(page);
  // A cyan glow: red drops instead of blue.
  const plain = await sample(page, "/glow.html?bounce=0", [p.nearLeft]);
  await waitForScene(page, "/glow.html");
  await page.evaluate(() =>
    document.querySelector("#glow")?.setAttribute("data-emission", "#00c8ff"),
  );
  await expect(async () => {
    const [lit] = await samplePixels(page, [p.nearLeft]);
    const before = plain[0] ?? [0, 0, 0];
    const after = lit ?? [0, 0, 0];
    // (> 6: since roadmap 0.4 the glow fades like a light above the page,
    // so the card's near side, ~60 px away, gets less of it than before.)
    expect(before[0] - after[0], "red drops").toBeGreaterThan(6);
    expect(Math.abs(before[2] - after[2]), "blue stays").toBeLessThan(4);
  }).toPass({ timeout: 90_000 });
});

test("pages without emitters never load the bounce code", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await waitForScene(page, "/fixture.html");
  await page.waitForTimeout(500);
  expect(requested.filter((url) => /bounce/.test(url))).toEqual([]);

  // An emissive element appearing loads it, and the GPU pass then runs.
  await page.evaluate(() =>
    document.querySelector("#click-me")?.setAttribute("data-material", "emissive"),
  );
  await expect.poll(() => requested.some((url) => /bounce/.test(url))).toBe(true);
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const w = window as unknown as {
            penumbra: { stats(): { gpu: { bounceMs: number | null } | null } };
          };
          const gpu = w.penumbra.stats().gpu;
          return gpu === null || gpu.bounceMs !== null; // no timestamp support: skip
        }),
      // A software frame and its timing readback, in a loaded run.
      { timeout: 30_000 },
    )
    .toBe(true);
});
