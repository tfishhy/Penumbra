import { expect, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// A reflective floor (roadmap 13.2). On a glossy page a raised element
// shows a faint mirror image just below its outline; off, nothing changes.

test.use({ viewport: { width: 1280, height: 800 } });

interface Scene {
  setFloor(floor: { gloss?: number }): void;
}

const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("a glossy page reflects a raised element just below it", async ({ page }) => {
  test.setTimeout(90_000);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=dark");
  await page.waitForTimeout(800);
  // "Clear" (frosted, 30 px up): its reflection lies about 0.75 × 30 px
  // below its bottom edge.
  const box = await page.locator(".glass.clear").boundingBox();
  if (!box) throw new Error("no .glass.clear");
  const below: [number, number] = [
    Math.round(box.x + box.width * 0.3),
    Math.round(box.y + box.height + 14),
  ];
  const far: [number, number] = [640, 790];
  const [matteBelow = [], matteFar = []] = await samplePixels(page, [below, far]);
  const set = (gloss: number) =>
    page.evaluate((g) => {
      (window as unknown as { penumbra: Scene }).penumbra.setFloor({ gloss: g });
    }, gloss);
  await set(1);
  await page.waitForTimeout(1200);
  const [glossBelow = [], glossFar = []] = await samplePixels(page, [below, far]);
  await set(0);
  await page.waitForTimeout(800);
  const [backBelow = []] = await samplePixels(page, [below]);
  test.info().annotations.push({
    type: "gloss",
    description: `below ${matteBelow.join(",")} → ${glossBelow.join(",")} → ${backBelow.join(",")}; far ${matteFar.join(",")} → ${glossFar.join(",")}`,
  });
  expect(lum(glossBelow)).toBeGreaterThan(lum(matteBelow) + 6);
  // Far from every element the page is unchanged.
  expect(Math.abs(lum(glossFar) - lum(matteFar))).toBeLessThanOrEqual(2);
  // Back to matte: as before.
  expect(Math.abs(lum(backBelow) - lum(matteBelow))).toBeLessThanOrEqual(2);
});

// Roadmap 14.2: a lamp over a glossy page shows its own soft mirror image,
// REFLECT_DROP (0.75) × its height below where it hangs.
test("a lamp over a glossy page leaves a soft bright patch below it", async ({ page }) => {
  test.setTimeout(90_000);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=dark");
  // A lamp over open page (right of the "Low" card, above "Clear"), 160 px
  // up: its image lands 120 px below it.
  const lamp = { x: 1150, y: 200, height: 160 };
  await page.evaluate((l) => {
    const scene = (window as unknown as { penumbra: { setLights(x: object[]): void } }).penumbra;
    scene.setLights([
      { type: "point", x: l.x, y: l.y, height: l.height, size: 30, radius: 900, strength: 0.6 },
    ]);
  }, lamp);
  await page.waitForTimeout(1000);
  const sheen: [number, number] = [lamp.x, lamp.y + 120];
  const far: [number, number] = [640, 790];
  const [matteSheen = [], matteFar = []] = await samplePixels(page, [sheen, far]);
  await page.evaluate(() => {
    (window as unknown as { penumbra: Scene }).penumbra.setFloor({ gloss: 1 });
  });
  await page.waitForTimeout(1200);
  const [glossSheen = [], glossFar = []] = await samplePixels(page, [sheen, far]);
  test.info().annotations.push({
    type: "lamp sheen",
    description: `below the lamp ${matteSheen.join(",")} → ${glossSheen.join(",")}; far ${matteFar.join(",")} → ${glossFar.join(",")}`,
  });
  expect(lum(glossSheen)).toBeGreaterThan(lum(matteSheen) + 10);
  expect(Math.abs(lum(glossFar) - lum(matteFar))).toBeLessThanOrEqual(3);
});

// A text-shaped element mirrors its letters, not its box (found while
// making the 14.5 recipes: a heading left a pale plate on a glossy page).
test("a text-shaped heading reflects its letters, not a plate", async ({ page }) => {
  test.setTimeout(90_000);
  const reflect: string[] = [];
  page.on("request", (r) => {
    if (/reflect/.test(r.url())) reflect.push(r.url());
  });
  await waitForScene(page, "/letters.html?theme=dark");
  await page.waitForTimeout(1000); // let the first frames settle
  const box = await page.locator("#title").boundingBox();
  if (!box) throw new Error("no #title");
  // Inside the heading's box, above the x-height letters ("men" of Lumen):
  // a plate's reflection would cover it, the letters' does not reach it.
  const above: [number, number] = [
    Math.round(box.x + box.width * 0.62),
    Math.round(box.y + box.height * 0.22),
  ];
  const [matte = []] = await samplePixels(page, [above]);
  await page.evaluate(() => {
    (window as unknown as { penumbra: Scene }).penumbra.setFloor({ gloss: 0.8 });
  });
  // The reflection's shader loads on first use: wait for it, then for
  // frames drawn with it (slow on a loaded software renderer).
  await expect.poll(() => reflect.length, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  const [glossy = []] = await samplePixels(page, [above]);
  test.info().annotations.push({
    type: "letters",
    description: `${above.join(",")}: ${matte.join(",")} → ${glossy.join(",")}`,
  });
  expect(Math.abs(lum(glossy) - lum(matte))).toBeLessThanOrEqual(4);
});
