import { expect, test } from "@playwright/test";
import { box, drawn, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 102.2: with WebGPU a field's shadow fell on its own focus ring, which
// is there to be seen: blue came out as dark grey on two of its sides.
test("a focus ring keeps its colour, and the shadow starts beyond it", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>
        body { margin: 0; background: #e8e8e8 }
        input, i { position: absolute; left: 80px; width: 220px; height: 44px; box-sizing: border-box; border: 0; border-radius: 8px; background: #fff }
        input { top: 80px }
        input:focus { outline: 4px solid #3b82f6 }
        i { top: 200px }
        input:focus + i { box-shadow: 0 0 0 4px #3b82f6 }
      </style><input data-depth="8" /><i data-depth="8"></i>`;
    }),
  );
  const field = await box(page, "input");
  const other = await box(page, "i");
  const rings = () =>
    samplePixels(page, [
      [field.cx, field.bottom + 2],
      [field.right + 2, field.cy],
      [other.cx, other.bottom + 2],
      [field.cx, field.bottom + 7], // past the ring
      [40, 400],
    ]);
  const [shade] = await rings();
  expect(shade?.[0]).toBeLessThan(200); // in its shadow, without a ring
  await drawn(page, () => page.locator("input").focus());
  const [below, beside, sibling, past, open] = await rings();
  test.info().annotations.push({
    type: "ring",
    description: `below ${below}, beside ${beside}, sibling ${sibling}; past it ${past}, page ${open}`,
  });
  // #3b82f6, a little lit at most.
  for (const [r, , b] of [below, beside, sibling] as [number, number, number][]) {
    expect(Math.abs(r - 0x3b)).toBeLessThan(30);
    expect(b).toBeGreaterThan(0xf6 - 25);
  }
  expect((open?.[0] ?? 0) - (past?.[0] ?? 0)).toBeGreaterThan(25);
  // And back again.
  await drawn(page, () => page.locator("input").blur());
  const [after] = await rings();
  expect(Math.abs((after?.[0] ?? 0) - (shade?.[0] ?? 0))).toBeLessThan(4);
});
