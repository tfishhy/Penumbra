import { fileURLToPath } from "node:url";
import { test } from "@playwright/test";

// The README and ADR 0004 images: the material showcase under each light and
// theme. Rendered by SwiftShader, which runs the same shaders as a real GPU,
// so the pixels match what a browser with WebGPU shows.

const out = (name: string) =>
  fileURLToPath(new URL(`../../../docs/images/${name}`, import.meta.url));

test.use({ viewport: { width: 1360, height: 640 }, deviceScaleFactor: 1 });

const shots = [
  ["sun", "light"],
  ["sun", "dark"],
  ["lamp", "light"],
  ["cursor", "dark"],
] as const;

for (const [light, theme] of shots) {
  test(`showcase ${light} ${theme}`, async ({ page }) => {
    await page.goto(`/showcase.html?light=${light}&theme=${theme}&quality=medium`);
    await page.locator("#status[data-state='ready']").waitFor();
    if (light === "cursor") {
      const gloss = await page.locator("#lit .tile").nth(1).boundingBox();
      if (gloss) await page.mouse.move(gloss.x + gloss.width * 0.5, gloss.y + gloss.height * 0.45);
    }
    await page.waitForTimeout(1000); // a few frames: SwiftShader is slow
    await page.screenshot({ path: out(`showcase-${light}-${theme}.png`) });
  });
}

// Close-ups at 2×: rims, chip shadows and glass, next to the CSS version.
test.describe("close-up", () => {
  test.use({ deviceScaleFactor: 2 });
  test("showcase close-up", async ({ page }) => {
    await page.goto("/showcase.html?light=sun&theme=light&quality=medium");
    await page.locator("#status[data-state='ready']").waitFor();
    await page.waitForTimeout(1000);
    for (const side of ["lit", "css"]) {
      // The glass and frosted tiles (row 2), with the toast above them.
      const b = await page.locator(`#${side} .tile`).nth(3).boundingBox();
      if (!b) throw new Error("tiles not laid out");
      await page.screenshot({
        path: out(`closeup-${side}.png`),
        clip: { x: b.x - 24, y: b.y - 96, width: b.width * 2 + 72, height: b.height + 128 },
      });
    }
  });
});

// Bounce light (M4): the glow bench page, light and dark, and the same page
// without bounce for comparison.
const glowShots = [
  ["glow-light", "theme=light"],
  ["glow-dark", "theme=dark"],
  ["glow-off", "theme=light&bounce=0"],
] as const;
test.describe("bounce", () => {
  test.use({ viewport: { width: 1280, height: 520 } });
  for (const [name, query] of glowShots) {
    test(name, async ({ page }) => {
      await page.goto(`/glow.html?${query}&quality=medium`);
      await page.locator("#status[data-state='ready']").waitFor();
      await page.waitForTimeout(1500); // the bounce chunk loads, then a frame
      await page.screenshot({ path: out(`${name}.png`) });
    });
  }
});

// The lighting presets (roadmap 5.2): the gallery page, all six at once.
test.describe("presets", () => {
  test.use({ viewport: { width: 1968, height: 848 } });
  test("preset gallery", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/presets.html?gallery=1&quality=medium");
    for (let k = 0; k < 6; k++)
      await page
        .frameLocator("iframe")
        .nth(k)
        .locator("#status[data-state='ready']")
        .waitFor({ state: "attached", timeout: 120_000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: out("presets-gallery.png") });
  });
});
