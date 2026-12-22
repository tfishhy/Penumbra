import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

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
