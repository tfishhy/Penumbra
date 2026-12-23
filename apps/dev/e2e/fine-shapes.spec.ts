import { expect, test } from "@playwright/test";
import { drawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 103.4: on a fine screen a texel of a shape is several px, and an edge
// that slants went up in steps between them.
test.use({ deviceScaleFactor: 2, viewport: { width: 700, height: 400 } });

test("the slanted edge of a shape is straight on a fine screen", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }</style>
        <div data-depth="10" style="position:absolute;left:100px;top:40px;width:200px;height:200px;background:#fff;clip-path:polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)"></div>`;
    }),
  );
  await quiet(page);
  // Down the right side of the star's upper arm: from (200, 40) to (222, 110).
  // Where, along each row of px, white turns into shadow.
  const rows = Array.from({ length: 64 }, (_, i) => 75.25 + i / 2);
  const across = Array.from({ length: 70 }, (_, i) => 195.25 + i / 2);
  const px = await samplePixels(
    page,
    rows.flatMap((y) => across.map((x) => [x, y] as [number, number])),
  );
  const edge = rows.map((_, i) => {
    const row = px.slice(i * across.length, (i + 1) * across.length).map(([r]) => r);
    const k = row.findIndex((v, j) => v >= 175 && (row[j + 1] ?? 255) < 175);
    const [a, b] = [row[k] as number, row[k + 1] as number];
    return k + (a - 175) / (a - b);
  });
  // How far from the straight line through them they are, in px of the screen.
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const [mx, my] = [mean(rows), mean(edge)];
  const slope =
    mean(rows.map((x, i) => (x - mx) * ((edge[i] as number) - my))) /
    mean(rows.map((x) => (x - mx) ** 2));
  const off = Math.sqrt(
    mean(rows.map((x, i) => ((edge[i] as number) - my - slope * (x - mx)) ** 2)),
  );
  test.info().annotations.push({ type: "off a line", description: `${off.toFixed(3)} px` });
  expect(off).toBeLessThan(0.23);
});
