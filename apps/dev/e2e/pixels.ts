import type { Page } from "@playwright/test";

export type Rgb = [number, number, number];

/**
 * Take one screenshot and read the RGB of several CSS-pixel points from it.
 * The PNG is decoded inside the browser (no image library needed).
 */
export async function samplePixels(page: Page, points: [number, number][]): Promise<Rgb[]> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob();
      const bitmap = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0);
      // The screenshot is what is on screen (the visual viewport) in device
      // px. Not bitmap.width / innerWidth: on a phone page wider than the
      // screen innerWidth is the widened layout viewport (760 on a 390 px
      // screen), and visualViewport.width leaves out a desktop scrollbar.
      const v = window.visualViewport;
      const scale = window.devicePixelRatio * (v?.scale ?? 1); // screenshot px per CSS px
      const ox = v?.offsetLeft ?? 0;
      const oy = v?.offsetTop ?? 0;
      // One getImageData for the whole image, then index into it: per-point
      // calls are far too slow for dense grids.
      const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      return points.map(([x, y]) => {
        const i = (Math.floor((y - oy) * scale) * bitmap.width + Math.floor((x - ox) * scale)) * 4;
        return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0] as [number, number, number];
      });
    },
    { png, points },
  );
}

/**
 * Wait until the dev page reports the scene ready.
 *
 * Pages default to quality "auto", which measures GPU time and picks the
 * resolution. SwiftShader takes hundreds of ms a frame, so auto would drop
 * to "low" part-way through a test and change the pixels under it. Pixel
 * tests pin "medium" unless the path names a quality.
 */
export async function waitForScene(page: Page, path = "/"): Promise<void> {
  if (!/[?&]quality=/.test(path)) path += `${path.includes("?") ? "&" : "?"}quality=medium`;
  await page.goto(path);
  await page.locator("#status[data-state='ready']").waitFor();
}

/** Bounding box of a selector, as plain numbers. */
export async function box(page: Page, selector: string) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) throw new Error(`${selector} not laid out`);
  return {
    ...b,
    right: b.x + b.width,
    bottom: b.y + b.height,
    cx: b.x + b.width / 2,
    cy: b.y + b.height / 2,
  };
}
