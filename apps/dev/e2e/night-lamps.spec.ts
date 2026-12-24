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
const grey = ([r = 0, g = 0, b = 0]: readonly number[] = []) => (r + g + b) / 3;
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

// Roadmap 112.2: the light that a night adds is held to what a card's words bear.
for (const css of [false, true])
  test(`a dark card by a lamp keeps its words readable by night${css ? " without WebGPU" : ""}`, async ({
    page,
  }) => {
    await waitForScene(
      page,
      `/lab.html?light=lamp&theme=dark&haze=0&night=1${css ? "&renderer=css" : ""}`,
    );
    await page.evaluate(() => {
      document.documentElement.style.cssText = "";
      document.body.innerHTML = `<style>body { margin: 0; background: #15171c; font: 14px sans-serif }
          div { position: absolute; box-sizing: border-box; padding: 14px; border-radius: 12px; background: #2a2d35 }</style>
        <div data-depth="8" style="left:60px;top:100px;width:360px;height:240px;color:#8b93a5">Muted words
          <div data-depth="8" style="left:180px;top:120px;width:120px;height:60px;background:#3a3f4c;color:#fff">Button</div></div>
        <div data-depth="8" style="left:480px;top:100px;width:360px;height:240px;color:#e6e8ee">Clear words</div>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x: 450, y: 200, height: 200, size: 30, radius: 0 };
      penumbra.setLights([{ type: "point", ...at, intensity: 1.4, strength: 0.5, color: "#fff" }]);
    });
    if (css) await page.waitForTimeout(1200);
    else await quiet(page);
    const [muted, clear, button] = (
      await samplePixels(page, [
        [400, 200],
        [500, 200],
        [350, 270],
      ])
    ).map(grey);
    test.info().annotations.push({
      type: "muted, clear, button on the muted one",
      description: [muted, clear, button].join(" | "),
    });
    // (Without WebGPU it was as bright as the other: 79, where the card itself is 47.)
    expect(muted ?? 255).toBeLessThan(62);
    expect(muted ?? 0).toBeGreaterThan(35);
    expect(clear ?? 0).toBeGreaterThan(68);
    // What stands on it has the light that it bears itself.
    expect(button ?? 0).toBeGreaterThan(72);
  });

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

test("without WebGPU a backlight's halo stays under a header, goes on past its list, and goes with the scene", async ({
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
    [775, 395], // the card goes on here, and the list doesn't: light does
  ]);
  test.info().annotations.push({
    type: "on the header, under it; in the list, past it",
    description: [header, below, inList, past].join(" | "),
  });
  expect(pinker(header)).toBeLessThan(15);
  expect(pinker(below)).toBeGreaterThan(50);
  expect(pinker(inList)).toBeGreaterThan(50);
  // (With WebGPU 208 132 169 there in the list, and 160 97 123 past it.)
  expect(pinker(past)).toBeGreaterThan(20);
  expect(pinker(past)).toBeLessThan(pinker(inList));
  // Nothing of it is left once the scene is gone.
  const left = await page.evaluate(() => {
    const { penumbra } = window as unknown as { penumbra: { destroy(): void } };
    penumbra.destroy();
    window.scrollTo(0, 10);
    return document.querySelectorAll("[data-penumbra-layers]").length;
  });
  expect(left).toBe(0);
});

// Roadmap 109.2: only beams and spotlights had a haze without WebGPU, and by day only.
test("without WebGPU a lamp's haze is as bright as with it, by day and by night", async ({
  page,
}) => {
  const read = async (query: string, night: number, haze: number) => {
    await waitForScene(page, `/lab.html?light=lamp&theme=dark&haze=0&night=${night}${query}`);
    await page.evaluate((haze) => {
      document.documentElement.style.cssText = "--page:#15171c";
      document.body.innerHTML = "<style>body { margin: 0; background: var(--page) }</style>";
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x: 450, y: 200, height: 160, size: 20, radius: 0 };
      penumbra.setLights([{ type: "point", ...at, intensity: 0.8, color: "#ffcf90", haze }]);
    }, haze);
    if (query) await page.waitForTimeout(900);
    else await quiet(page);
    return samplePixels(page, [
      [450, 210],
      [560, 260],
      [450, 420],
    ]);
  };
  for (const night of [0, 0.9]) {
    const [css, gpu] = [await read("&renderer=css", night, 0.6), await read("", night, 0.6)];
    const none = await read("&renderer=css", night, 0);
    test.info().annotations.push({
      type: `night ${night}: without, with; no haze`,
      description: [css, gpu, none].map((c) => c.join(" ")).join(" | "),
    });
    css.forEach((c, i) => {
      for (let k = 0; k < 3; k++)
        expect(Math.abs((c[k] ?? 0) - (gpu[i]?.[k] ?? 0))).toBeLessThan(20);
    });
    expect((css[0]?.[0] ?? 0) - (none[0]?.[0] ?? 0)).toBeGreaterThan(40);
  }
});

// The shadow of a wide card was as dark as if the lamp were as bright at its edge as
// in its middle: 30 beside a page of 91, and 53 with WebGPU.
test("without WebGPU a wide card's shadow by night is no darker than with it", async ({ page }) => {
  const read = async (query: string) => {
    await waitForScene(page, `/lab.html?light=lamp&theme=light&haze=0&night=0.8${query}`);
    await page.evaluate(() => {
      document.documentElement.style.cssText = "--page:#f2efe9";
      document.body.innerHTML = `<style>body { margin: 0; background: var(--page) }</style>
        <div data-depth="12" style="position:absolute;left:300px;top:70px;width:540px;height:220px;border-radius:14px;background:#fff"></div>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x: 450, y: 60, height: 180, size: 20, radius: 0 };
      penumbra.setLights([
        { type: "point", ...at, intensity: 1.2, strength: 0.5, color: "#ffcf90" },
      ]);
    });
    if (query) await page.waitForTimeout(900);
    else await quiet(page);
    return (await samplePixels(page, [[851, 200]]))[0] ?? [0, 0, 0];
  };
  const [css, gpu] = [await read("&renderer=css"), await read("")];
  test.info().annotations.push({ type: "without, with", description: `${css} | ${gpu}` });
  css.forEach((v, i) => {
    expect(Math.abs(v - (gpu[i] ?? 0))).toBeLessThan(16);
  });
});

// Roadmap 109.4: a dialog is over everything on the page, so over the night's layer too.
test("without WebGPU a dialog has the night on it, and is a dialog as before", async ({ page }) => {
  for (const moon of [false, true]) {
    await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0&night=0.9&renderer=css");
    await page.evaluate((moon) => {
      document.documentElement.style.cssText = "--page:#eceae6";
      document.body.innerHTML = `<style>body { margin: 0; height: 1600px; background: var(--page) }
          dialog { box-sizing: border-box; width: 300px; height: 160px; border: 0; padding: 0; background: #fff }</style>
        <dialog id="one" data-depth="30"><button autofocus>Close</button></dialog>
        <dialog id="two" data-depth="30" style="height:60px"></dialog>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        moon
          ? { type: "directional", intensity: 0.1, strength: 0.3 }
          : { type: "point", x: 100, y: 100, height: 160, radius: 0, color: "#ffcf90" },
      ]);
    }, moon);
    const face = async () => {
      await page.waitForTimeout(700);
      const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
      const at = await samplePixels(page, [
        [width / 2 + 100, height / 2 - 50], // the first alone
        [width / 2 + 100, height / 2], // both
      ]);
      return at.map(([r = 0, g = 0, b = 0]) => (r + g + b) / 3);
    };
    const open = (id: string) =>
      page.evaluate((id) => document.querySelector<HTMLDialogElement>(id)?.showModal(), id);
    await open("#one");
    const [one = 0] = await face();
    expect(one).toBeLessThan(140); // it was 255
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BUTTON");
    await open("#two"); // over the sheets, which go on top again
    const [under = 0, second = 0] = await face();
    expect(second).toBeLessThan(140);
    expect(Math.abs(under - one)).toBeLessThan(30); // (once, not twice; the other's shadow is on it)
    await page.mouse.wheel(0, 200);
    expect(Math.abs(((await face())[1] ?? 0) - second)).toBeLessThan(30);
    // Moved by a script, with no other light that follows it.
    await page.evaluate(() => {
      const two = document.querySelector<HTMLElement>("#two");
      if (two) two.style.transform = "translate(0, 200px)";
    });
    await page.waitForTimeout(300);
    const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
    const [moved = []] = await samplePixels(page, [[width / 2 + 100, height / 2 + 200]]);
    expect(moved[0]).toBeLessThan(150);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    // Taken away while it is open, as a framework does.
    await page.evaluate(() => {
      const one = document.querySelector<HTMLDialogElement>("#one");
      one?.showModal();
      setTimeout(() => one?.remove(), 400);
    });
    await expect(page.locator("[data-penumbra-top]").last()).toBeAttached();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await expect(page.locator("[data-penumbra-top]")).toHaveCount(0);
  }
});

// Roadmap 107.11: a box-shadow is as dark all round a card, so of one half in a cone the
// other half had a shadow in the dark, darker than the night.
test("without WebGPU a card half in a spotlight has no shadow where it isn't lit", async ({
  page,
}) => {
  for (const dark of [false, true]) {
    const theme = dark ? "dark" : "light";
    await waitForScene(page, `/lab.html?light=lamp&theme=${theme}&haze=0&night=1&renderer=css`);
    await page.evaluate((dark) => {
      document.documentElement.style.cssText = `--page:${dark ? "#15171c" : "#f2efe9"}`;
      document.body.innerHTML = `<style>body { margin: 0; background: var(--page) }</style>
        <div data-depth="16" style="position:absolute;left:140px;top:150px;width:660px;height:120px;border-radius:12px;background:${dark ? "#2a2d35" : "#fff"}"></div>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x: 250, y: 20, height: 200, target: { x: 250, y: 270 }, cone: 30 };
      penumbra.setLights([
        { type: "spot", ...at, intensity: 1.5, strength: 0.5, color: "#ffe2b0" },
      ]);
    }, dark);
    await page.waitForTimeout(1200);
    const [inCone = [], lit = [], out = [], beside = []] = await samplePixels(page, [
      [250, 276], // its shadow, in the light
      [250, 310], // under that
      [690, 276], // its shadow, where there is no light
      [690, 330],
    ]);
    const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0) / 3;
    test.info().annotations.push({
      type: `${theme}: shadow and light in the cone; shadow and night out of it`,
      description: [inCone, lit, out, beside].join(" | "),
    });
    expect(sum(lit) - sum(inCone)).toBeGreaterThan(dark ? 20 : 60);
    expect(Math.abs(sum(out) - sum(beside))).toBeLessThan(4);
  }
});

// Roadmap 109.6: with WebGPU what a coloured lamp adds to a dark page was dimmed by its
// weakest channel: beside a blue tube 46, 86, 105 were 36, 66, 81, and its core was grey.
test("by night a coloured tube lights a dark page as brightly with WebGPU as without", async ({
  page,
}) => {
  const read = async (query: string) => {
    await waitForScene(page, `/lab.html?light=lamp&theme=dark&haze=0&night=1${query}`);
    await page.evaluate(() => {
      document.documentElement.style.cssText = "--page:#15171c";
      document.body.innerHTML = "<style>body { margin: 0; background: var(--page) }</style>";
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x1: 200, y1: 300, x2: 700, y2: 300, height: 90, size: 6, radius: 0 };
      penumbra.setLights([{ type: "tube", ...at, intensity: 1, color: "#3080ff", glare: 1 }]);
    });
    if (query) await page.waitForTimeout(900);
    else await quiet(page);
    return samplePixels(page, [
      [450, 300], // the tube
      [450, 350], // the page beside it
      [450, 400],
    ]);
  };
  const [css, gpu] = [await read("&renderer=css"), await read("")];
  test.info().annotations.push({
    type: "without, with",
    description: `${css.join(" ")} | ${gpu.join(" ")}`,
  });
  expect(Math.min(...(gpu[0] ?? []))).toBeGreaterThan(200);
  for (const i of [1, 2]) expect((css[i]?.[2] ?? 0) - (gpu[i]?.[2] ?? 0)).toBeLessThan(25);
});

test("without WebGPU the night comes on with a dialog that fades in", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0&night=0.9&renderer=css");
  await page.evaluate(() => {
    document.body.innerHTML = `<style>@keyframes in { from { opacity: 0 } }
      dialog { box-sizing: border-box; width: 300px; height: 160px; border: 0; background: #fff; animation: in 0.5s }</style>
      <dialog data-depth="30"></dialog>`;
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([{ type: "point", x: 60, y: 60, height: 120, radius: 0 }]);
    document.querySelector("dialog")?.showModal();
  });
  await expect
    .poll(async () => {
      const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
      return ((await samplePixels(page, [[width / 2 + 100, height / 2]]))[0] ?? [])[0];
    })
    .toBeLessThan(150);
  expect(
    await page
      .locator("[data-penumbra-top]")
      .last()
      .evaluate((e) => e.style.opacity),
  ).toBe("1");
});

test("without WebGPU a word keeps its shadow in a spotlight by night", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0&night=1&renderer=css");
  await page.evaluate(() => {
    document.body.innerHTML = `<h1 data-depth="14" data-depth-shape="text" style="position:absolute;left:200px;top:200px;margin:0;font:800 90px system-ui">Word</h1>
      <div data-depth="10" style="position:absolute;left:560px;top:200px;width:120px;height:90px;background:#fff"></div>`;
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    const at = { x: 400, y: 40, height: 300, target: { x: 400, y: 260 }, cone: 45 };
    penumbra.setLights([{ type: "spot", ...at, intensity: 1.5, strength: 0.5 }]);
  });
  await page.waitForTimeout(1200);
  expect(await page.locator("h1").evaluate((e) => getComputedStyle(e).textShadow)).toMatch(
    /0\.[3-9]/,
  );
});

// Roadmap 109.3: what a lamp's shadow leaves on a dark page. A bar at the screen's edge was
// in one layer with the lamp, and lost its light there as well; and a white lamp's light
// lay over the shadows it casts.
test("without WebGPU a lamp's shadow by night keeps a bar's light, and none of the lamp's", async ({
  page,
}) => {
  const read = async (bar: boolean, lamp: boolean) => {
    await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0&night=1&renderer=css");
    await page.evaluate(
      ([bar, lamp]) => {
        document.documentElement.style.cssText = "--page:#15171c";
        document.body.innerHTML = `<style>body { margin: 0; background: var(--page) }</style>
          <div data-depth="24" style="position:absolute;left:300px;top:300px;width:300px;height:120px;border-radius:12px;background:#2a2d35"></div>`;
        const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
        const at = { x: 450, y: 480, height: 140, size: 10, radius: 0, strength: 0.5 };
        penumbra.setLights([
          ...(lamp ? [{ type: "point", ...at, intensity: 1, color: "#ffffff" }] : []),
          ...(bar ? [{ type: "overhead", height: 400, strength: 0.2, color: "#6090ff" }] : []),
        ]);
      },
      [bar, lamp],
    );
    await page.waitForTimeout(1200);
    // In the lamp's shadow over the card, and the page far to its side.
    const [shadow = [], page2 = []] = await samplePixels(page, [
      [450, 291],
      [250, 291],
    ]);
    return { shadow, page: page2 };
  };
  const [both, bar, lamp] = [
    await read(true, true),
    await read(true, false),
    await read(false, true),
  ];
  test.info().annotations.push({
    type: "shadow | page: both, the bar, the lamp",
    description: [both, bar, lamp].map((r) => `${r.shadow} | ${r.page}`).join("; "),
  });
  expect((both.shadow[2] ?? 0) / (bar.page[2] ?? 1)).toBeGreaterThan(0.6);
  expect((lamp.shadow[1] ?? 0) / (lamp.page[1] ?? 1)).toBeLessThan(0.5);
});

// Roadmap 113.1: at dusk as much as by night a lamp's light falls off, and lights level off together.
test("without WebGPU a dark page at dusk is as dark away from its lights as with it", async ({
  page,
}) => {
  const lit = async (night: number, lights: object[]) => {
    await waitForScene(page, `/lab.html?light=lamp&theme=dark&haze=0&night=${night}&renderer=css`);
    await page.evaluate((lights) => {
      document.documentElement.style.cssText = "";
      document.body.innerHTML = "<style>body { margin: 0; background: #15171c }</style>";
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights(lights);
    }, lights);
    await page.waitForTimeout(1000);
    return (
      await samplePixels(page, [
        [450, 150],
        [800, 560],
        [450, 40],
      ])
    ).map(grey);
  };
  const tube = { type: "tube", x1: 250, y1: 300, x2: 650, y2: 300, height: 90, size: 6 };
  const [beside, far] = await lit(0.8, [
    { ...tube, strength: 0.4, intensity: 1, color: "#58d0ff" },
  ]);
  const lamp = { type: "point", x: 450, y: 300, height: 200, size: 20, radius: 0, strength: 0.4 };
  const bar = { type: "overhead", height: 260, offset: 40, intensity: 0.9, color: "#7fa8ff" };
  const [, , both] = await lit(1, [{ ...lamp, intensity: 1, color: "#ffd9a8" }, bar]);
  test.info().annotations.push({
    type: "150 px from a tube, far from it; under a bar with a lamp",
    description: [beside, far, both].join(" | "),
  });
  // With WebGPU 24, 12 and 65; it was 29, 18 and 82.
  expect(beside).toBeLessThan(26);
  expect(far).toBeLessThan(15);
  expect(both).toBeLessThan(77);
  expect(both).toBeGreaterThan(55);
});

// Roadmap 113.3: the light under a raised card falls on lower ones beside it, and not over their words.
for (const css of [false, true])
  test(`a backlight lights the lower card beside it by night${css ? " without WebGPU" : ""}`, async ({
    page,
  }) => {
    await waitForScene(
      page,
      `/lab.html?light=lamp&theme=light&haze=0&night=0.9${css ? "&renderer=css" : ""}`,
    );
    await page.evaluate(() => {
      document.documentElement.style.cssText = "";
      const card = (depth: number, x: number, more = "") =>
        `<div data-depth="${depth}" ${more} style="position:absolute;left:${x}px;top:200px;width:200px;height:200px;border-radius:12px;background:#fff"></div>`;
      document.body.innerHTML = `<style>body { margin: 0; background: #f2efe9 }</style>
        ${card(8, 90)}${card(20, 300, `data-backlight="#ffb020"`)}${card(18, 510)}
        <i style="position:absolute;left:270px;top:280px;width:12px;height:40px;background:#222"></i>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      const at = { x: 400, y: -200, height: 260, size: 30, radius: 0 };
      penumbra.setLights([{ type: "point", ...at, intensity: 0.8, strength: 0.4, color: "#fff" }]);
    });
    if (css) await page.waitForTimeout(1200);
    else await quiet(page);
    const [low, far, ink, high] = await samplePixels(page, [
      [284, 300], // 16 px from it, on the card that is no higher than its light
      [110, 300],
      [276, 300], // a dark mark there
      [516, 300], // on the one that is higher
    ]);
    test.info().annotations.push({
      type: "the lower card near it, far from it, a mark on it, the higher card",
      description: [low, far, ink, high].join(" | "),
    });
    const warm = ([r = 0, , b = 0]: readonly number[] = []) => r - b;
    // (Without WebGPU it was as dark as far from it, 34.)
    expect(grey(low)).toBeGreaterThan(grey(far) + 40);
    expect(warm(low)).toBeGreaterThan(30);
    expect(grey(ink)).toBeLessThan(80);
    expect(warm(high)).toBeLessThan(warm(low) / 2);
  });
