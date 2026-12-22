import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 92.1: a card at `opacity: 0.4` lets light by, but it is no glass.
// As soon as the page had some glass, a faded card anywhere on it got glass's
// bright ring inside its shadow, and a shadow in its own colour.
test.use({ viewport: { width: 900, height: 600 } });

/** The page right of the card (its side at 260), through its shadow. */
async function shadow(page: Page, glass: boolean) {
  await page.evaluate((glass) => {
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.innerHTML = `<div data-depth="24" style="position:absolute;left:100px;top:150px;width:160px;height:140px;opacity:.4;background:#e02020"></div>
      ${glass ? '<div data-depth="24" data-material="glass" style="position:absolute;left:600px;top:150px;width:160px;height:140px;background:#2060e0"></div>' : ""}`;
  }, glass);
  await page.waitForTimeout(300);
  await quiet(page);
  return samplePixels(
    page,
    Array.from({ length: 50 }, (_, i): [number, number] => [262 + i, 240]),
  );
}

test("a faded card casts the shadow of a card, with glass on the page or without", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector(".stage");
    if (stage) stage.className = "stage";
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.3 },
    ]);
  });
  const alone = await shadow(page, false);
  const beside = await shadow(page, true);
  // (There is a shadow to compare.)
  expect((alone[49]?.[1] ?? 0) - (alone[4]?.[1] ?? 0)).toBeGreaterThan(25);
  const apart = alone.map((c, i) =>
    Math.max(...c.map((v, k) => Math.abs(v - (beside[i]?.[k] ?? 0)))),
  );
  expect(Math.max(...apart)).toBeLessThan(5);
});
