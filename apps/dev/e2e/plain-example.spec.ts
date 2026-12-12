import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { expect, test } from "@playwright/test";
import { samplePixels } from "./pixels.ts";

// Roadmap 22.4: examples/plain is a page with no build step: an import map
// points "penumbra-light/element" at the built package. The preview server
// serves only apps/dev, so the test serves the repository's files itself
// under /__plain/ (same origin: WebGPU needs a secure context, which
// localhost is).

const ROOT = join(import.meta.dirname, "..", "..", "..");
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".wgsl": "text/plain",
  ".map": "application/json",
};

test.use({ viewport: { width: 1280, height: 800 } });

test("the plain-HTML example reaches WebGPU, lights its cards and switches moods", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.route("**/__plain/**", async (route) => {
    const rel = normalize(new URL(route.request().url()).pathname.replace(/^\/__plain\//, ""));
    if (rel.startsWith("..")) return route.fulfill({ status: 403 });
    try {
      const body = await readFile(join(ROOT, rel));
      await route.fulfill({ body, contentType: TYPES[extname(rel)] ?? "application/octet-stream" });
    } catch {
      await route.fulfill({ status: 404 });
    }
  });
  await page.goto("/__plain/examples/plain/index.html");
  // The element's scene starts WebGPU (not the CSS fallback).
  await expect
    .poll(() => page.evaluate(() => document.querySelector("penumbra-scene")?.scene?.mode), {
      timeout: 30_000,
    })
    .toBe("webgpu");
  // A card's shadow: the page just below the 24 px glossy card is darker
  // than open page far from the cards.
  const card = await page.locator(".card").nth(1).boundingBox();
  if (!card) throw new Error("no card");
  const below: [number, number] = [card.x + card.width / 2, card.y + card.height + 6];
  const open: [number, number] = [640, 790];
  const luma = ([r, g, b]: number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
  await expect(async () => {
    const [s = [], o = []] = await samplePixels(page, [below, open]);
    expect(luma(o) - luma(s)).toBeGreaterThan(10);
  }).toPass({ timeout: 30_000 });
  // A mood button sets the scene's attributes.
  await page.getByRole("button", { name: "Neon night" }).click();
  const scene = page.locator("penumbra-scene");
  await expect(scene).toHaveAttribute("preset", "neon-night");
  await expect(scene).toHaveAttribute("night", "0.9");
  // Late in the ease, the far page has gone dark.
  await expect(async () => {
    const [o = []] = await samplePixels(page, [open]);
    expect(luma(o)).toBeLessThan(60);
  }).toPass({ timeout: 40_000 });
  expect(errors).toEqual([]);
});
