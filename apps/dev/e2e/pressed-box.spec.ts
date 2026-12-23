import { expect, test } from "@playwright/test";
import { box, drawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 102.6: what a lit box clips is lit only where that box is, told by its
// height at rest: pressed, it was lower, and what is on it lost its shadow.
test("what is on a card that clips keeps its shadow while the card is pressed", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          button { position: absolute; left: 80px; top: 80px; width: 320px; height: 200px; overflow: hidden; border: 0; border-radius: 12px; background: #fff }
          i { position: absolute; left: 60px; top: 50px; width: 120px; height: 60px; background: #fff }</style>
        <button data-depth="14" data-depth-press="3"><i data-depth="8"></i></button>`;
    }),
  );
  await quiet(page);
  const chip = await box(page, "i");
  const shade = async () =>
    (
      await samplePixels(page, [
        [chip.cx, chip.bottom + 4],
        [380, 260],
      ])
    ).map(([r]) => r) as [number, number];
  const [rest, face] = await shade();
  await page.mouse.move(350, 250);
  await page.mouse.down();
  await page.waitForTimeout(600); // the press eases in
  await quiet(page);
  const [pressed] = await shade();
  test.info().annotations.push({ type: "shade", description: `${face}: ${rest}, ${pressed}` });
  expect(face - rest).toBeGreaterThan(25);
  expect(Math.abs(pressed - rest)).toBeLessThan(12);
});
