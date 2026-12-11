import { expect, test } from "@playwright/test";
import { box, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 16.4: in the CSS fallback a tube light casts shadows as the GPU
// does: straight away from the tube, fading with distance, and not grown
// along it. The same checks run on both renderers.
const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

for (const renderer of ["webgpu", "css"]) {
  test(`a tube's shadows run straight away from it (${renderer})`, async ({ page }) => {
    // A vertical neon tube 100 px up at the stage's middle. The tall card
    // (48 px up) stands left of it, the frosted "Clear" card (30 px) right.
    await waitForScene(page, `/lab.html?light=tube&haze=0&theme=light&renderer=${renderer}`);
    await page.waitForTimeout(800);
    const c = await box(page, ".glass.clear");
    const t = await box(page, ".tall");
    const [open, near, far, tallFar] = (await samplePixels(page, [
      [c.cx, c.y - 70], // the open page
      [c.right + 12, c.cy], // just past Clear, away from the tube
      [c.right + 90, c.cy], // further out
      [t.x - 30, t.cy], // past the tall card's far side
    ])) as Rgb[];
    const ref = luma(open ?? [0, 0, 0]);
    const dark = (p: Rgb | undefined) => ref - luma(p ?? [0, 0, 0]);
    test.info().annotations.push({
      type: "tube",
      description: `darkening near ${dark(near)}, far ${dark(far)}, past tall ${dark(tallFar)}`,
    });
    // A shadow beside the card, fading with distance (GPU 29 → 11; before
    // 16.4 the fallback scaled the whole shadow about one point of the
    // tube: 43 → 35, barely fading).
    expect(dark(near)).toBeGreaterThan(20);
    expect(dark(far)).toBeLessThan(28);
    expect(dark(far)).toBeLessThan(dark(near) - 8);
    // Past the tall card: a shadow, not the deep blob a uniform scale made
    // there (GPU 36; before 80).
    expect(dark(tallFar)).toBeGreaterThan(25);
    expect(dark(tallFar)).toBeLessThan(60);
  });
}
