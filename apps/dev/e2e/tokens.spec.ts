import { expect, type Page, test } from "@playwright/test";
import { advance, quiet, samplePixels, waitForScene, waitForStillScene } from "./pixels.ts";

// Roadmap 57: heights kept in the stylesheet, as a design system keeps its
// colours: data-depth="var(--raise)".
test.use({ viewport: { width: 900, height: 600 } });

/** How far the shadow of the box (its right side at 260) reaches, px. */
const reach = async (page: Page, y = 260) => {
  await page.waitForTimeout(300);
  await quiet(page);
  const row = await samplePixels(
    page,
    Array.from({ length: 120 }, (_, i): [number, number] => [262 + i, y]),
  );
  const bare = row[119]?.[1] ?? 0;
  return row.filter((c) => bare - c[1] > 20).length;
};

for (const renderer of ["webgpu", "css"])
  test(`a height from the stylesheet, changed by a class, a theme and a media query (${renderer})`, async ({
    page,
  }) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const style = document.createElement("style");
      style.textContent = `:root { --raise: 10 } .high { --raise: 30 } .flat { --raise: 0 }
        @media (max-width: 700px) { :root { --raise: 40 } }
        .box { position: absolute; left: 100px; top: 200px; width: 160px; height: 120px; background: #fff }`;
      document.head.append(style);
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = '<div class="box" data-depth="var(--raise)"></div>';
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.05 },
      ]);
    });
    const low = await reach(page);
    expect(low).toBeGreaterThan(5);
    await page.evaluate(() => document.querySelector(".box")?.classList.add("high"));
    const high = await reach(page);
    expect(high).toBeGreaterThan(low * 2);
    await page.evaluate(() => {
      document.querySelector(".box")?.classList.remove("high");
      document.documentElement.classList.add("flat");
    });
    expect(await reach(page)).toBeLessThan(3);
    await page.evaluate(() => document.documentElement.classList.remove("flat"));
    await page.setViewportSize({ width: 640, height: 600 });
    expect(await reach(page)).toBeGreaterThan(high);
  });

for (const renderer of ["webgpu", "css"])
  test(`a round edge and a texture from the stylesheet (${renderer})`, async ({ page }) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&renderer=${renderer}`);
    await page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const style = document.createElement("style");
      style.textContent = `:root { --round: 0; --grain: none } .soft { --round: 30; --grain: ribbed }
        .box { position: absolute; left: 100px; top: 200px; width: 160px; height: 160px; background: #808080 }`;
      document.head.append(style);
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML =
        '<div class="box" data-depth="10" data-bevel="var(--round)" data-texture="var(--grain)"></div>';
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([{ type: "directional", angle: 90, elevation: 40, strength: 0.4 }]);
    });
    const face = async () => {
      const row = await samplePixels(
        page,
        Array.from({ length: 60 }, (_, i): [number, number] => [150 + i, 280]),
      );
      const [edge, far] = await samplePixels(page, [
        [106, 212],
        [254, 212],
      ]);
      const reds = row.map(([r]) => r);
      return [Math.max(...reds) - Math.min(...reds), (edge?.[0] ?? 0) - (far?.[0] ?? 0)] as const;
    };
    await page.waitForTimeout(300);
    const [level, square] = await face();
    expect(level).toBeLessThan(4);
    expect(Math.abs(square)).toBeLessThan(8);
    await page.evaluate(() => document.querySelector(".box")?.classList.add("soft"));
    await expect.poll(async () => (await face())[0], { timeout: 30_000 }).toBeGreaterThan(6);
    await expect.poll(async () => (await face())[1], { timeout: 30_000 }).toBeGreaterThan(12);
  });

test("a key whose depth changes goes there, and doesn't jump", async ({ page }) => {
  await waitForStillScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML =
      '<button id="key" data-depth="30" data-depth-press="4" style="position:absolute;left:100px;top:200px;width:160px;height:120px;border:0;background:#fff"></button>';
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.05 },
    ]);
  });
  /** How far its shadow reaches, px. */
  const reach = async () => {
    const row = await samplePixels(
      page,
      Array.from({ length: 60 }, (_, i): [number, number] => [262 + i, 260]),
    );
    const bare = row[59]?.[1] ?? 0;
    return row.filter((c) => bare - c[1] > 20).length;
  };
  // (Its code is fetched in real time.)
  for (let i = 0; i < 4; i++) {
    await advance(page, 200);
    await page.waitForTimeout(200);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
    );
  }
  const up = await reach();
  expect(up).toBeGreaterThan(20);
  await page.evaluate(() => {
    const key = document.querySelector<HTMLElement>("#key");
    if (key) key.dataset.depth = "4";
  });
  // (The first frame only starts it.)
  await advance(page, 32);
  await advance(page, 32);
  const between = await reach();
  expect(between).toBeGreaterThan(8); // on its way
  expect(between).toBeLessThan(up);
  await advance(page, 600);
  expect(await reach()).toBeLessThan(8);
});
