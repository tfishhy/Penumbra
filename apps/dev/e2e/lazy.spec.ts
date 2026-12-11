import { expect, type Page, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Room again (roadmap 13.1). Code only some pages use is loaded on first
// use: element shapes (the mask registry), embossed text's DOM side, and
// night's shading. A plain page fetches none of it; a page that asks for
// one fetches that chunk, and only then.

test.use({ viewport: { width: 1280, height: 800 } });

const LAZY = /\/(mask-registry|emboss-dom|night)[^/]*\.js/;

const chunks = (page: Page) => {
  const seen = new Set<string>();
  page.on("request", (r) => {
    const m = r.url().match(LAZY);
    if (m?.[1]) seen.add(m[1]);
  });
  return seen;
};

test("a plain page loads no shape, emboss or night code", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await page.waitForTimeout(800);
  test.info().annotations.push({ type: "plain", description: [...seen].join(",") || "none" });
  expect([...seen]).toEqual([]);
});

test("night's shading loads once the page goes dark", async ({ page }) => {
  test.setTimeout(60_000);
  const seen = chunks(page);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  expect(seen.has("night")).toBe(false);
  await page.evaluate(() => {
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(1);
  });
  await expect.poll(() => seen.has("night"), { timeout: 10_000 }).toBe(true);
  test.info().annotations.push({ type: "night", description: [...seen].join(",") });
  expect(seen.has("mask-registry")).toBe(false);
});

test("shapes and embossed text load their code", async ({ page }) => {
  test.setTimeout(60_000);
  const seen = chunks(page);
  await waitForScene(page, "/letters.html");
  await expect.poll(() => seen.has("mask-registry"), { timeout: 10_000 }).toBe(true);
  await waitForScene(page, "/presets.html");
  await expect.poll(() => seen.has("emboss-dom"), { timeout: 10_000 }).toBe(true);
  test.info().annotations.push({ type: "shapes", description: [...seen].join(",") });
});
