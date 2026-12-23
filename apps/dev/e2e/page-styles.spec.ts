import { expect, test } from "@playwright/test";
import { box, waitForScene } from "./pixels.ts";

// Roadmap 102.5: what a page's stylesheet says of every canvas and svg was said
// of the engine's own too, and moved the lighting off its elements.
const THEIRS = `canvas, svg { margin: 12px; padding: 6px; border: 4px solid red; max-width: 40%; background: #fff8 }
  svg path { fill: none }`;

test("the page's styles for its canvases leave the lighting where it is", async ({ page }) => {
  await waitForScene(page, "/fixture.html");
  const canvas = "canvas[data-penumbra-overlay]";
  const before = await box(page, canvas);
  await page.addStyleTag({ content: THEIRS });
  await page.waitForTimeout(300);
  expect(await box(page, canvas)).toEqual(before);
  const { background, border } = await page.locator(canvas).evaluate((el) => ({
    background: getComputedStyle(el).backgroundColor,
    border: getComputedStyle(el).borderTopWidth,
  }));
  expect(background).toBe("rgba(0, 0, 0, 0)");
  expect(border).toBe("0px");
});

test("without WebGPU its styles for icons leave the shadows of cut shapes in place", async ({
  page,
}) => {
  await waitForScene(page, "/outlines.html?renderer=css");
  await page.addStyleTag({ content: THEIRS });
  await page.waitForTimeout(500);
  const [shape, shadow, fill] = await page.evaluate(() => {
    const at = (el: Element | null) => {
      const r = el?.getBoundingClientRect();
      return r && [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const svgs = [...document.querySelectorAll("svg[data-penumbra-cutout]")];
    const own = at(document.querySelector("#badge"));
    const mine = svgs.find((s) => `${at(s)}` === `${own}`) ?? null;
    const path = svgs[0]?.querySelector("path");
    return [own, at(mine), path && getComputedStyle(path).fill];
  });
  expect(shadow).toEqual(shape);
  expect(fill).toBe("rgb(0, 0, 0)");
});

// Roadmap 103.8: and what it says of every `div`: a background there lay over the
// whole page, on the box the lighting is in.
for (const renderer of ["webgpu", "css"])
  test(`the page's styles for every div leave the page to be seen (${renderer})`, async ({
    page,
  }) => {
    await waitForScene(page, `/lab.html?light=lamp&theme=light&renderer=${renderer}`);
    const looks = () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "[data-penumbra-overlay-anchor], [data-penumbra-layers], [data-penumbra-layers] div",
          ),
        ].map((el) => {
          const s = getComputedStyle(el);
          return [
            s.backgroundColor,
            s.borderTopWidth,
            s.padding,
            s.margin,
            s.position,
            s.pointerEvents,
            s.filter,
          ].join(" ");
        }),
      );
    const before = await looks();
    expect(before.length).toBeGreaterThan(0);
    await page.addStyleTag({
      content:
        "div { background: #fff; border: 2px solid red; padding: 9px; margin: 9px; filter: blur(2px); pointer-events: auto }",
    });
    await page.waitForTimeout(500);
    expect(await looks()).toEqual(before);
  });
