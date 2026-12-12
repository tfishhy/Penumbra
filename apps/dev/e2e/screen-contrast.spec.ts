import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 18.3: a room lit by a screen at night. 17.3's dark-page sheets
// suggested the screen greyed the page and cost its text contrast; measured,
// the screen's light raises it (the room is dark by the scenario's choice:
// night 1, a 0.05 fill; api.md: a 0.3 fill keeps muted text at 3:1). This
// guards that: the hero heading's contrast with the screen on is at least
// its contrast with only the fill.
const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

async function headingContrast(page: import("@playwright/test").Page) {
  const box = await page.locator("h1").first().boundingBox();
  if (!box) throw new Error("no heading");
  const points: [number, number][] = [];
  for (let i = 0; i < 48; i++)
    for (let j = 0; j < 8; j++)
      points.push([box.x + (i * box.width) / 47, box.y + (j * box.height) / 7]);
  const l = (await samplePixels(page, points)).map(lum).sort((a, b) => a - b);
  return (
    ((l[Math.floor(l.length * 0.98)] ?? 0) + 0.05) / ((l[Math.floor(l.length * 0.3)] ?? 0) + 0.05)
  );
}

test("a screen's light never lowers the text's contrast", async ({ page }) => {
  await waitForScene(page, "/scenarios.html?s=screen");
  await page.waitForTimeout(800);
  const lit = await headingContrast(page);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
      { type: "ambient", strength: 0.05, color: "#9fb8ff" },
    ]),
  );
  await page.waitForTimeout(800);
  const dark = await headingContrast(page);
  test.info().annotations.push({ type: "contrast", description: `${lit} vs ${dark}` });
  expect(lit).toBeGreaterThanOrEqual(dark);
});
