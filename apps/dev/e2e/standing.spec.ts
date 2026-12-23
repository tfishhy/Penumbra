import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 96.3: what stands on a light keeps its words. The colour of a
// coloured light lay over raised elements outside of the share their text
// leaves (glowCap), and what stands on an emissive card was veiled in full.
test.use({ viewport: { width: 1300, height: 250 } });

const luminance = (c: Rgb) => {
  const [r = 0, g = 0, b = 0] = c.map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// (First four: plain, emissive violet and orange, a light. From the ninth: a
// glowing edge, live colours, a chase, two colours.)
for (const [from, theme] of [
  [0, "light"],
  [8, "light"],
  [8, "dark"],
] as const) {
  test(`buttons, badges and fields on lights stay readable (${theme}, from ${from})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await waitForScene(page, `/standing.html?theme=${theme}&from=${from}&count=4`);
    await page.evaluate(() =>
      (
        window as unknown as { penumbra: { gpu: { device: GPUDevice } } }
      ).penumbra.gpu.device.queue.onSubmittedWorkDone(),
    );
    const labels = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("[data-k]")].flatMap((e) => {
        const ink = e.querySelector("i")?.getBoundingClientRect();
        const kind = e.dataset.k ?? "";
        // (Muted text and outlines are drawn by the card's own colours.)
        if (!ink || kind === "muted" || kind === "label" || kind === "ghost") return [];
        const on = e.closest<HTMLElement>("[data-name]")?.dataset.name;
        return { name: `${kind} on ${on}`, x: ink.x + 6, y: ink.y + 6 };
      }),
    );
    const pixels = await samplePixels(
      page,
      labels.flatMap(({ x, y }): [number, number][] => [
        [x, y],
        [x, y - 9],
      ]),
    );
    labels.forEach(({ name }, i) => {
      const ratio = contrast(pixels[2 * i] ?? [0, 0, 0], pixels[2 * i + 1] ?? [0, 0, 0]);
      // (A field is in its own shade as well, which costs it some. Before:
      // buttons and badges down to 2.5, fields to 2.6; 3.5 at the least now.)
      expect.soft(ratio, name).toBeGreaterThan(name.startsWith("field") ? 3.2 : 3.6);
    });
  });
}
