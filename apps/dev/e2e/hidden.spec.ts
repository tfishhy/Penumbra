import { expect, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// Owner review, 2026-12-24: a neon sign that another choice had hidden left its
// glow and a pale plate behind. An attribute the engine doesn't watch hid it, at
// once, as on a page under reduced motion: no transition ended to say so.
for (const renderer of ["webgpu", "css"])
  test(`a sign that is hidden at once leaves nothing behind (${renderer})`, async ({ page }) => {
    await waitForScene(page, "/outlines.html");
    await page.evaluate(async (renderer) => {
      document.body.innerHTML = `<style>
          body { margin: 0; background: #e8e8e8 }
          .sign { position: absolute; left: 200px; top: 80px; width: 160px; height: 40px; border-radius: 20px; background: #ff4fb3; visibility: hidden }
          main[data-on] .sign { visibility: visible }
          button { position: absolute; left: 20px; top: 300px }
        </style><penumbra-scene theme="light" renderer="${renderer}" quality="medium">
          <penumbra-light type="point" x="60" y="260" height="120" radius="300"></penumbra-light>
          <main data-on><div class="sign" data-depth="4" data-material="emissive"></div><button>Switch</button></main>
        </penumbra-scene>`;
      const main = document.querySelector("main") as HTMLElement;
      document
        .querySelector("button")
        ?.addEventListener("click", () => main.toggleAttribute("data-on"));
      const { scene } = document.querySelector("penumbra-scene") as unknown as {
        scene: { ready: Promise<unknown>; settled(): Promise<unknown> };
      };
      (window as unknown as { penumbra: unknown }).penumbra = scene;
      await scene.ready;
      await scene.settled();
    }, renderer);
    const { cx, cy, y } = await box(page, ".sign");
    // How pink it is right above the sign, and how its place differs from the page beside it.
    const left = async () => {
      const [above, on, beside] = await samplePixels(page, [
        [cx, y - 6],
        [cx, cy],
        [cx + 260, cy],
      ]);
      const [r = 0, g = 0] = above ?? [];
      return Math.max(r - g, Math.abs((on?.[1] ?? 0) - (beside?.[1] ?? 0)));
    };
    await expect.poll(left, { timeout: 30_000 }).toBeGreaterThan(25);
    const button = page.getByRole("button", { name: "Switch" });
    await button.click();
    await expect.poll(left, { timeout: 30_000 }).toBeLessThan(8);
    // And it is there again with its light.
    await button.click();
    await expect.poll(left, { timeout: 30_000 }).toBeGreaterThan(25);
  });
