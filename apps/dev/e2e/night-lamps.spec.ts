import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 108: elements that are lights, by night, in both renderers.
const PAGE = `<style>body { margin: 0; background: var(--page) }
    div { position: absolute; box-sizing: border-box; width: 150px; height: 96px; border-radius: 14px; background: var(--card) }</style>
  <div data-depth="12" data-backlight="#ff4fa0" style="left:100px;top:100px"></div>
  <div data-depth="12" data-light="#4fd0ff" style="left:480px;top:100px;background:#4fd0ff"></div>
  <div data-depth="12" data-material="emissive" style="left:480px;top:300px;background:#ff7a3d"></div>
  <div data-depth="14" style="left:300px;top:260px;clip-path:polygon(0 0,100% 0,80% 100%,20% 100%)"></div>`;
const LIGHT = "--page:#eceae6;--card:#fff";
const DARK = "--page:#15171c;--card:#2a2d35";

async function open(page: Page, css: boolean, colours: string, night: number) {
  const theme = colours === DARK ? "dark" : "light";
  await waitForScene(
    page,
    `/lab.html?light=lamp&theme=${theme}&haze=0&night=${night}${css ? "&renderer=css" : ""}`,
  );
  await page.evaluate(
    ([body, colours]) => {
      document.documentElement.style.cssText = colours ?? "";
      document.body.innerHTML = body ?? "";
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x: 350, y: -60, height: 260, size: 40, radius: 0 };
      penumbra.setLights([{ type: "point", ...at, intensity: 0.7, strength: 0.4, color: "#fff" }]);
    },
    [PAGE, colours],
  );
  if (css) await page.waitForTimeout(900);
  else await quiet(page);
}
const pinker = ([r = 0, g = 0]: readonly number[] = []) => r - g;

for (const css of [false, true]) {
  const by = css ? " without WebGPU" : "";
  test(`a backlight shows by night, round its card and not on it${by}`, async ({ page }) => {
    await open(page, css, LIGHT, 0.9);
    const [middle, side, near, off] = await samplePixels(page, [
      [175, 160],
      [130, 185],
      [90, 150], // 10 px from its edge
      [72, 150], // 28 px
    ]);
    test.info().annotations.push({
      type: "face: middle, side; 10 px, 28 px off",
      description: [middle, side, near, off].join(" | "),
    });
    // With WebGPU the light it throws back was a spot on the middle of its face.
    expect(Math.abs(pinker(middle) - pinker(side))).toBeLessThan(6);
    // And its halo was gone where the night was dark: 6 px up it fell off in 10.
    expect(pinker(near)).toBeGreaterThan(50);
    expect(pinker(off)).toBeGreaterThan(20);
  });

  test(`what shines in its own colour keeps it by night${by}`, async ({ page }) => {
    await open(page, css, DARK, 0.9);
    const [lamp, emits] = await samplePixels(page, [
      [555, 160],
      [555, 360],
    ]);
    test.info().annotations.push({ type: "lamp, emissive", description: `${lamp} | ${emits}` });
    // #4fd0ff was 75, 151, 176 with WebGPU; #ff7a3d was 235, 146, 103 without it.
    expect(lamp?.[2]).toBeGreaterThan(225);
    expect(emits?.[0]).toBeGreaterThan(240);
    expect(emits?.[2]).toBeLessThan(75);
  });
}

test("without WebGPU a backlight's halo by day is as wide as with it", async ({ page }) => {
  await open(page, true, LIGHT, 0);
  const halo = (
    await samplePixels(page, [
      [96, 150], // 4, 25 and 55 px from the card
      [75, 150],
      [45, 150],
    ])
  ).map(pinker);
  test.info().annotations.push({ type: "4, 25, 55 px off", description: halo.join(", ") });
  // With WebGPU 53, 47 and 30; it was 26, 17 and 9.
  expect(halo[0]).toBeGreaterThan(38);
  expect(halo[1]).toBeGreaterThan(30);
  expect(halo[2]).toBeGreaterThan(15);
});

test("without WebGPU no box shows round a cut-out card", async ({ page }) => {
  await open(page, true, DARK, 0);
  const [corner, beside] = await samplePixels(page, [
    [306, 345], // in its box's corner, past its outline
    [294, 345], // out of the box
  ]);
  test.info().annotations.push({ type: "in, out", description: `${corner} | ${beside}` });
  corner?.forEach((v, i) => {
    expect(Math.abs(v - (beside?.[i] ?? 0))).toBeLessThan(5);
  });
});

test("without WebGPU a backlight's halo stays under a header, in its list, and goes with the scene", async ({
  page,
}) => {
  await open(page, true, LIGHT, 0.9);
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<header data-depth="16" style="position:fixed;left:0;top:0;width:100%;height:150px;background:#fff;z-index:5"></header>
       <section style="position:absolute;left:760px;top:260px;width:200px;height:120px;overflow:auto">
         <div data-depth="12" data-backlight="#ff4fa0" style="left:25px;top:70px"></div><p style="height:400px"></section>`,
    );
  });
  await page.waitForTimeout(700);
  const [header, below, inList, past] = await samplePixels(page, [
    [90, 140], // on the header, where the halo is under it
    [90, 165],
    [775, 370],
    [775, 395], // the card goes on here, and the list doesn't
  ]);
  test.info().annotations.push({
    type: "on the header, under it; in the list, past it",
    description: [header, below, inList, past].join(" | "),
  });
  expect(pinker(header)).toBeLessThan(15);
  expect(pinker(below)).toBeGreaterThan(50);
  expect(pinker(inList)).toBeGreaterThan(50);
  expect(pinker(past)).toBeLessThan(15);
  // Nothing of it is left once the scene is gone.
  const left = await page.evaluate(() => {
    const { penumbra } = window as unknown as { penumbra: { destroy(): void } };
    penumbra.destroy();
    window.scrollTo(0, 10);
    return document.querySelectorAll("[data-penumbra-layers]").length;
  });
  expect(left).toBe(0);
});
