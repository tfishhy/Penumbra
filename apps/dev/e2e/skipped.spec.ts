import { expect, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 54.5: sections with content-visibility: auto. The browser lays
// them out when they come near; asking for a box in one makes it do so at
// once, which is what the page wanted to be spared.
test.use({ viewport: { width: 900, height: 600 } });

test("sections the browser skips are lit when they come near, and not laid out before", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&quality=low");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const style = document.createElement("style");
    style.textContent = `section { content-visibility: auto; contain-intrinsic-size: auto 300px; padding: 40px }
      .box { width: 300px; height: 320px; background: #fff }`;
    document.head.append(style);
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = '<section><div class="box" data-depth="14"></div></section>'.repeat(60);
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.2 },
    ]);
  });
  await page.waitForTimeout(300);
  await quiet(page);
  const slabs = () =>
    page.evaluate(
      () =>
        (window as unknown as { penumbra: { stats(): { slabs: number } } }).penumbra.stats().slabs,
    );
  expect(await slabs()).toBeGreaterThan(0);
  expect(await slabs()).toBeLessThan(12);

  await page.evaluate(() => window.scrollTo(0, 9000));
  await page.waitForTimeout(400);
  await quiet(page);
  expect(await slabs()).toBeLessThan(12);
  // Beside whichever box is in the middle of the screen now.
  const box = await page.evaluate(() => {
    const all = [...document.querySelectorAll(".box")].map((el) => el.getBoundingClientRect());
    const r = all.find((r) => r.top < 280 && r.bottom > 320);
    return r && { right: r.right };
  });
  expect(box).toBeTruthy();
  const [near = [0, 0, 0], far = [0, 0, 0]] = await samplePixels(page, [
    [(box?.right ?? 0) + 6, 300],
    [(box?.right ?? 0) + 200, 300],
  ]);
  expect(far[1] - near[1]).toBeGreaterThan(40);
});
