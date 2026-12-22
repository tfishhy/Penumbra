import { expect, type Page, test } from "@playwright/test";
import { quiet, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 46: colours in any notation a stylesheet may use, and themes
// switched by a class on <html>.
test.use({ viewport: { width: 900, height: 600 } });

const GRID = Array.from({ length: 30 * 20 }, (_, i): [number, number] => [
  15 + 30 * (i % 30),
  15 + 30 * Math.floor(i / 30),
]);
const NOTATIONS = {
  rgb: { page: "rgb(19, 21, 31)", card: "rgb(48, 53, 68)", brand: "rgb(230, 97, 214)" },
  modern: {
    page: "color(srgb 0.0745 0.0824 0.1216)",
    card: "color(srgb 0.1882 0.2078 0.2667)",
    brand: "color(srgb 0.902 0.3804 0.8392)",
  },
};
type Colours = { page: string; card: string; brand: string };

async function open(page: Page, c: Colours, query: string) {
  await waitForScene(page, `/fixture.html?theme=dark${query}`);
  await page.evaluate((c) => {
    const style = document.createElement("style");
    style.textContent = `:root, body { background: ${c.page} !important }
      .card { background: ${c.card} !important; color: ${c.card} !important }
      #sign { position: fixed; left: 600px; top: 420px; width: 140px; height: 50px; background: ${c.brand} }`;
    document.head.append(style);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<b id="sign" data-depth="10" data-light="${c.brand}" data-glare="0.5"></b>`,
    );
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      { type: "point", x: 300, y: 250, height: 160, intensity: 0.8, color: c.brand },
    ]);
  }, c);
  await page.waitForTimeout(300);
  await quiet(page);
  return samplePixels(page, GRID);
}
const most = (a: Rgb[], b: Rgb[]) =>
  Math.max(...a.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - (b[i]?.[c] ?? 0))))));

for (const query of ["", "&renderer=css", "&worker=1"])
  test(`a page is lit the same whatever notation its colours are in ${query}`, async ({ page }) => {
    const rgb = await open(page, NOTATIONS.rgb, query);
    const other = await open(page, NOTATIONS.modern, query);
    expect(most(rgb, other)).toBeLessThanOrEqual(2);
  });

for (const [query, over] of [
  ["", 0],
  ["", 0.2],
  ["&renderer=css", 0.2],
] as const)
  test(`a class on <html> switches the page's theme, in ${over} s ${query}`, async ({ page }) => {
    const css = `html { background: #f3efe8 } html.dark { background: #101218 }
      body { background: none !important; transition: none }
      .card { background: #fff !important } .dark .card { background: #262a36 !important }`;
    const go = async (dark: "at once" | "later") => {
      await waitForScene(page, `/fixture.html?theme=light${query}`);
      await page.evaluate(
        ({ css, dark, over }) => {
          const root = document.documentElement;
          if (dark === "at once") root.classList.add("dark");
          const style = document.createElement("style");
          style.textContent = `${css} html, .card { transition: background-color ${over}s }`;
          document.head.append(style);
          const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
          penumbra.setLights([{ type: "point", x: 300, y: 250, height: 160, color: "#ffb060" }]);
        },
        { css, dark, over },
      );
      await page.waitForTimeout(400);
      await quiet(page);
      if (dark === "later") {
        await page.evaluate(() => document.documentElement.classList.add("dark"));
        await page.waitForTimeout(500);
        await quiet(page);
      }
      return samplePixels(page, GRID);
    };
    const there = await go("at once");
    const switched = await go("later");
    expect(most(there, switched)).toBeLessThanOrEqual(2);
  });
