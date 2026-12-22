import { expect, type Page, test } from "@playwright/test";
import { waitForScene } from "./pixels.ts";

// Room again (roadmap 13.1). Code only some pages use is loaded on first
// use: element shapes (the mask registry), embossed text's DOM side,
// night's shading, the extended materials' shading (matx) and the worker
// renderer's main-thread side. Since 20.4, hover and press lifts too. A plain page fetches none of it; a page that
// asks for one fetches that chunk, and only then.

test.use({ viewport: { width: 1280, height: 800 } });

const LAZY = /\/(mask-registry|emboss-dom|night|matx|worker-renderer|animate-light|lift)[^/]*\.js/;

const chunks = (page: Page) => {
  const seen = new Set<string>();
  page.on("request", (r) => {
    const m = r.url().match(LAZY);
    if (m?.[1]) seen.add(m[1]);
  });
  return seen;
};

test("a plain page loads no shape, emboss, night, material or worker code", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await page.waitForTimeout(800);
  test.info().annotations.push({ type: "plain", description: [...seen].join(",") || "none" });
  expect([...seen]).toEqual([]);
});

test("night's shading loads once the page goes dark", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  expect(seen.has("night")).toBe(false);
  await page.evaluate(() => {
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(1);
  });
  await expect.poll(() => seen.has("night"), { timeout: 45_000 }).toBe(true);
  test.info().annotations.push({ type: "night", description: [...seen].join(",") });
  expect(seen.has("mask-registry")).toBe(false);
});

test("shapes and embossed text load their code", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/letters.html");
  await expect.poll(() => seen.has("mask-registry"), { timeout: 45_000 }).toBe(true);
  await waitForScene(page, "/presets.html");
  await expect.poll(() => seen.has("emboss-dom"), { timeout: 45_000 }).toBe(true);
  test.info().annotations.push({ type: "shapes", description: [...seen].join(",") });
});

test("extended materials load their shading", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await page.waitForTimeout(500);
  expect(seen.has("matx")).toBe(false);
  // The strip has a tile per material: paper, acrylic, velvet… among them.
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light&materials=1");
  await expect.poll(() => seen.has("matx"), { timeout: 45_000 }).toBe(true);
  test.info().annotations.push({ type: "materials", description: [...seen].join(",") });
});

test("the worker renderer loads only with the worker option", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/fixture.html?theme=light");
  await page.waitForTimeout(500);
  expect(seen.has("worker-renderer")).toBe(false);
  await waitForScene(page, "/fixture.html?theme=light&worker");
  await expect.poll(() => seen.has("worker-renderer"), { timeout: 45_000 }).toBe(true);
  test.info().annotations.push({ type: "worker", description: [...seen].join(",") });
});

// Roadmap 18.4: light animation (flicker, pulse, moving patterns, drifting
// dust) loads only when a light is animated. The lab's lamp holds still;
// its candle flickers.
test("light animation loads only for animated lights", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/lab.html?light=lamp&haze=0&theme=light");
  await page.waitForTimeout(800);
  expect(seen.has("animate-light")).toBe(false);
  await waitForScene(page, "/lab.html?light=candle&haze=0&theme=dark");
  await expect.poll(() => seen.has("animate-light"), { timeout: 45_000 }).toBe(true);
});

// Roadmap 20.4: hover and press lifts load with the first lifted element.
test("hover and press load their code with the first lifted element", async ({ page }) => {
  const seen = chunks(page);
  await waitForScene(page, "/tutorial.html?step=2");
  await page.waitForTimeout(800);
  expect(seen.has("lift")).toBe(false);
  await waitForScene(page, "/tutorial.html?step=3");
  await expect.poll(() => seen.has("lift"), { timeout: 45_000 }).toBe(true);
});

// Roadmap 27.4: the scene loads the renderer it uses, and only that one.
test("a page on the fallback never downloads the WebGPU renderer", async ({ page }) => {
  const seen = new Set<string>();
  page.on("request", (r) => {
    const m = r.url().match(/\/(webgpu|css-renderer)-[^/]*\.js/);
    if (m?.[1]) seen.add(m[1]);
  });
  await waitForScene(page, "/fixture.html?renderer=css");
  expect([...seen]).toEqual(["css-renderer"]);
  seen.clear();
  await waitForScene(page, "/fixture.html");
  expect([...seen]).toEqual(["webgpu"]);
});

test("a WebGPU renderer that fails to load leaves the page to the fallback", async ({ page }) => {
  await page.route(/\/webgpu-[^/]*\.js/, (route) => route.abort());
  await waitForScene(page, "/fixture.html");
  await expect(page.locator("#status")).toHaveAttribute("data-mode", "css");
});

// Roadmap 30.1: an app that creates its scene late can ask for the code early.
for (const gpu of [true, false]) {
  const chunk = gpu ? "webgpu" : "css-renderer";
  test(`preload fetches the ${chunk} chunk before the scene is created`, async ({ page }) => {
    if (!gpu)
      await page.addInitScript(() =>
        Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }),
      );
    const asked = async (query: string) => {
      await waitForScene(page, `/preload.html?wait=500${query}`);
      return page.evaluate((name) => {
        const at = performance
          .getEntriesByType("resource")
          .filter((r) => r.name.includes(`/${name}-`))
          .map((r) => r.startTime);
        const [created] = performance.getEntriesByName("create-scene");
        return { files: at.length, early: (created?.startTime ?? 0) - (at[0] ?? 0) };
      }, chunk);
    };
    const early = await asked("");
    expect(early.files).toBe(1); // and the scene used that one
    expect(early.early).toBeGreaterThan(300);
    expect((await asked("&preload=0")).early).toBeLessThanOrEqual(0);
  });
}
