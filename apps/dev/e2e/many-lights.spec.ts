import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 48.1: eight lights are drawn at once; a page may have more, and
// those near the screen are drawn.
test.use({ viewport: { width: 900, height: 600 } });

async function open(page: Page, query = "") {
  const said: string[] = [];
  page.on("console", (m) => m.type() === "warning" && said.push(m.text()));
  await waitForScene(page, `/lab.html?light=sun&theme=dark&haze=0${query}`);
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = Array.from(
      { length: 14 },
      (_, i) =>
        `<div style="height:600px;position:relative"><b class="lit" data-depth="8" data-light="#ff4fa0" style="position:absolute;left:300px;top:250px;width:200px;height:60px;background:#ff4fa0"></b>
         <i style="position:absolute;left:700px;top:100px;width:10px;height:10px">${i % 2 ? `<penumbra-light color="#4f8bff" radius="200" intensity="1"></penumbra-light>` : ""}</i></div>`,
    ).join("");
  });
  return said;
}
/** How pink the page is beside the nth sign, and how blue beside its lamp. */
async function at(page: Page, n: number) {
  await page.evaluate((n) => {
    const el = document.querySelectorAll(".lit")[n];
    window.scrollTo(0, window.scrollY + (el?.getBoundingClientRect().top ?? 0) - 250);
  }, n);
  await page.waitForTimeout(150);
  await quiet(page);
  const [sign = [0, 0, 0], lamp = [0, 0, 0]] = await samplePixels(page, [
    [400, 235],
    [720, 130],
  ]);
  return { pink: sign[0] - sign[1], blue: lamp[2] - lamp[0] };
}

for (const query of ["", "&worker=1"])
  test(`every sign down a long page is lit when it is seen ${query}`, async ({ page }) => {
    const said = await open(page, query);
    const first = await at(page, 1);
    expect(first.pink).toBeGreaterThan(20);
    expect(first.blue).toBeGreaterThan(20);
    for (const n of [7, 13, 1]) {
      const now = await at(page, n);
      expect(Math.abs(now.pink - first.pink)).toBeLessThanOrEqual(3);
      expect(Math.abs(now.blue - first.blue)).toBeLessThanOrEqual(3);
    }
    expect(said.filter((t) => t.includes("dropped"))).toEqual([]);
  });
