import { expect, type Page, test } from "@playwright/test";
import { drawn, framesDrawn, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 32.2, 32.3: lights that hang from an element or point at one.
test.use({ viewport: { width: 1000, height: 700 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

async function open(page: Page, html: string, query = "") {
  await waitForScene(page, `/lab.html?light=spot&theme=dark&haze=0${query}`);
  await page.evaluate((html) => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (stage) {
      stage.className = "";
      stage.innerHTML = html;
    }
  }, html);
}
const setLights = (page: Page, lights: object[]) =>
  page.evaluate((lights) => {
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights(lights);
  }, lights);

/** The middle of what is brighter than `least`, in the part of the page around (x, y). */
async function middle(page: Page, [x, y]: [number, number], least: number, reach = 40) {
  const points: [number, number][] = [];
  for (let j = -reach; j <= reach; j++)
    for (let i = -reach; i <= reach; i++) points.push([x + i, y + j]);
  const px = await samplePixels(page, points);
  const lit = points.filter((_, i) => luma(px[i] ?? [0, 0, 0]) > least);
  if (!lit.length) return null;
  const mean = (k: 0 | 1) => lit.reduce((s, p) => s + p[k] + 0.5, 0) / lit.length;
  return [mean(0), mean(1)] as const;
}
const LAMP = {
  type: "point",
  at: "#lamp",
  height: 200,
  size: 12,
  glare: 1,
  radius: 500,
  strength: 0.4,
};

test("a lamp hangs from its element and moves with it, whatever moves it", async ({ page }) => {
  await open(
    page,
    `<div id="above" style="height:100px"></div>
     <div id="lamp" style="width:20px;height:20px;margin-left:200px"></div>
     <div style="height:2000px"></div>`,
  );
  await drawn(page, () => setLights(page, [LAMP]));
  const at = async (x: number, y: number) => {
    const m = await middle(page, [x, y], 200);
    expect(m, `lit around ${x}, ${y}`).not.toBeNull();
    expect(Math.abs((m?.[0] ?? 0) - x)).toBeLessThan(1);
    expect(Math.abs((m?.[1] ?? 0) - y)).toBeLessThan(1);
  };
  await at(210, 110);
  // Pushed down by what is above it.
  await drawn(page, () =>
    page.evaluate(() => {
      (document.querySelector("#above") as HTMLElement).style.height = "300px";
    }),
  );
  await at(210, 310);
  // A CSS transition takes it across; it arrives with it.
  await drawn(page, () =>
    page.evaluate(async () => {
      const lamp = document.querySelector("#lamp") as HTMLElement;
      lamp.style.transition = "translate 300ms";
      lamp.style.translate = "0px";
      lamp.getBoundingClientRect();
      lamp.style.translate = "400px";
      await new Promise((r) => lamp.addEventListener("transitionend", r, { once: true }));
    }),
  );
  await at(610, 310);
  // Taken off the page, it goes out; put back, it comes on.
  await drawn(page, () =>
    page.evaluate(() => {
      const lamp = document.querySelector("#lamp");
      Object.assign(window, { lamp });
      lamp?.remove();
    }),
  );
  expect(await middle(page, [610, 310], 60)).toBeNull();
  await drawn(page, () =>
    page.evaluate(() => {
      document.querySelector("#above")?.after((window as unknown as { lamp: Element }).lamp);
    }),
  );
  await at(610, 310);
});

test("a light on a fixed element stays with it as the page scrolls", async ({ page }) => {
  await open(
    page,
    `<div id="lamp" style="position:fixed;left:300px;top:200px;width:20px;height:20px"></div>
     <div style="height:3000px"></div>`,
  );
  await drawn(page, () => setLights(page, [LAMP]));
  await drawn(page, () => page.evaluate(() => window.scrollTo(0, 500)));
  const m = await middle(page, [310, 210], 200);
  expect(Math.abs((m?.[0] ?? 0) - 310)).toBeLessThan(1);
  expect(Math.abs((m?.[1] ?? 0) - 210)).toBeLessThan(1);
});

// Roadmap 35.4.
test("a light runs down a list as it is read", async ({ page }) => {
  await open(
    page,
    `<div style="height:3000px"></div>
     <div id="lamp" style="position:absolute;left:300px;top:200px;width:4px;height:1400px"></div>`,
  );
  await drawn(page, () => setLights(page, [{ ...LAMP, along: "scroll" }]));
  const at = async (y: number) => {
    const m = await middle(page, [302, y], 200);
    expect(Math.abs((m?.[0] ?? 0) - 302)).toBeLessThan(1);
    expect(Math.abs((m?.[1] ?? 0) - y)).toBeLessThan(1);
  };
  const scroll = (y: number) => drawn(page, () => page.evaluate((y) => window.scrollTo(0, y), y));
  await at(350); // level with the middle of the screen
  await scroll(600);
  await at(350);
  await scroll(1500); // the list ends at 1600
  await at(100);
  // Nothing is drawn while the page holds still.
  const frames = await framesDrawn(page);
  await page.waitForTimeout(600);
  expect(await framesDrawn(page)).toBe(frames);
});

test("a beam points at an element, and turns when it moves", async ({ page }) => {
  await open(
    page,
    `<div id="next" style="position:absolute;left:680px;top:380px;width:40px;height:40px"></div>`,
  );
  const beam = {
    type: "beam",
    shape: "ray",
    x: 400,
    y: 300,
    target: "#next",
    opening: 20,
    spread: 6,
    radius: 0,
    feather: 0,
    haze: 0.6,
  };
  // Along a circle around the light, the middle of what it lights.
  const angle = async () => {
    const steps = Array.from({ length: 1440 }, (_, i) => (i / 1440) * 2 * Math.PI);
    const px = await samplePixels(
      page,
      steps.map((a): [number, number] => [400 + 200 * Math.sin(a), 300 - 200 * Math.cos(a)]),
    );
    const v = px.map(luma);
    const half = (Math.min(...v) + Math.max(...v)) / 2;
    const lit = steps.filter((_, i) => (v[i] ?? 0) > half);
    const [s, c] = [Math.sin, Math.cos].map((f) => lit.reduce((sum, a) => sum + f(a), 0));
    return (Math.atan2(s ?? 0, c ?? 0) * 180) / Math.PI;
  };
  await drawn(page, () => setLights(page, [beam]));
  expect(Math.abs((await angle()) - (Math.atan2(300, -100) * 180) / Math.PI)).toBeLessThan(1);
  await drawn(page, () =>
    page.evaluate(() => {
      const next = document.querySelector("#next") as HTMLElement;
      next.style.left = "280px";
      next.style.top = "80px";
    }),
  );
  expect(Math.abs((await angle()) - (Math.atan2(-100, 200) * 180) / Math.PI)).toBeLessThan(1);
});

test("nothing is measured while nothing moves, though the light flickers", async ({ page }) => {
  await open(page, `<div id="lamp" style="width:20px;height:20px;margin:200px"></div>`);
  await drawn(page, () => setLights(page, [LAMP]));
  await setLights(page, [{ ...LAMP, flicker: 0.8 }]);
  const reads = await page.evaluate(async () => {
    const lamp = document.querySelector("#lamp") as HTMLElement;
    const { penumbra } = window as unknown as { penumbra: { stats(): { frames: number } } };
    await new Promise((r) => setTimeout(r, 500));
    let reads = 0;
    lamp.getBoundingClientRect = () => {
      reads++;
      return Element.prototype.getBoundingClientRect.call(lamp);
    };
    const from = penumbra.stats().frames;
    while (penumbra.stats().frames < from + 3) await new Promise((r) => setTimeout(r, 50));
    return reads;
  });
  expect(reads).toBe(0);
});

test("without WebGPU: a beam hung under an element follows it", async ({ page }) => {
  await open(
    page,
    `<div id="lamp" style="position:absolute;left:300px;top:80px;width:120px;height:30px"></div>`,
    "&renderer=css",
  );
  await setLights(page, [
    { type: "beam", at: "#lamp", from: "bottom", opening: 120, spread: 40, haze: 0.8 },
  ]);
  // The row 60 px under the opening: lit from 360 ± (60 + 60·tan 20°).
  const lit = async () => {
    const row = Array.from({ length: 1000 }, (_, x): [number, number] => [x, 170]);
    const v = (await samplePixels(page, row)).map(luma);
    const half = (Math.min(...v) + Math.max(...v)) / 2;
    const xs = v.flatMap((l, x) => (l > half && Math.max(...v) > 40 ? [x] : []));
    return [xs[0] ?? 0, xs.at(-1) ?? 0];
  };
  const expected = (x: number) => async () => {
    const [from = 0, to = 0] = await lit();
    expect(Math.abs((from + to) / 2 - x)).toBeLessThan(3);
    expect(Math.abs(to - from - 164)).toBeLessThan(16);
  };
  await expect(expected(360)).toPass();
  await page.evaluate(() => {
    (document.querySelector("#lamp") as HTMLElement).style.left = "600px";
  });
  await expect(expected(660)).toPass();
});

// Roadmap 33.2: a selector whose match changes with no change of markup.
const BUTTONS = [120, 460, 800]
  .map(
    (x, i) =>
      `<button id="b${i}" style="position:absolute;left:${x}px;top:${[420, 520, 380][i]}px;width:60px;height:40px;opacity:0"></button>`,
  )
  .join("");
/** A lamp on whatever has the focus, and the bright core that shows where it is. */
const FOCUS = { ...LAMP, at: ":focus" };
const core = (page: Page, near: [number, number]) => middle(page, near, 200);

test("a light follows the keyboard's focus, and goes out without one", async ({ page }) => {
  await open(page, BUTTONS);
  await drawn(page, () =>
    page.evaluate((light) => {
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([light]);
      (document.querySelector("#b0") as HTMLElement).focus();
    }, FOCUS),
  );
  for (const [i, x, y] of [
    [0, 150, 440],
    [1, 490, 540],
    [2, 830, 400],
  ] as const) {
    if (i > 0) await drawn(page, () => page.keyboard.press("Tab"));
    const m = await core(page, [x, y]);
    expect(m, `lit around button ${i}`).not.toBeNull();
    expect(Math.abs((m?.[0] ?? 0) - x)).toBeLessThan(1);
    expect(Math.abs((m?.[1] ?? 0) - y)).toBeLessThan(1);
  }
  await drawn(page, () =>
    page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()),
  );
  expect(await core(page, [830, 400])).toBeNull();
});

test("with `follow` it swings to the next; under reduced motion it jumps", async ({ page }) => {
  const run = async () => {
    await open(page, BUTTONS);
    await drawn(page, () =>
      page.evaluate(
        (light) => {
          const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
          penumbra.setLights([light]);
          (document.querySelector("#b0") as HTMLElement).focus();
        },
        // (Long: on a busy machine a picture is taken a second or two late.)
        { ...FOCUS, follow: 8000 },
      ),
    );
    await page.waitForTimeout(8500);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(1500);
    return page.evaluate(
      () => (document.querySelector("#b1") as HTMLElement) === document.activeElement,
    );
  };
  expect(await run()).toBe(true);
  expect(await core(page, [490, 540])).toBeNull(); // still on its way
  await expect.poll(() => core(page, [490, 540]), { timeout: 30_000 }).not.toBeNull();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await run();
  expect(await core(page, [490, 540])).not.toBeNull();
});

// Roadmap 33.4: lamps in the markup.
test("<penumbra-light> is the light it describes, hung from what it is in", async ({ page }) => {
  const grid = Array.from({ length: 100 * 70 }, (_, i): [number, number] => [
    5 + 10 * (i % 100),
    5 + 10 * Math.floor(i / 100),
  ]);
  const lamp = (inside: string) =>
    `<div style="display:flex;gap:40px;padding:80px 200px"><div id="lamp" style="width:160px;height:30px">${inside}</div>
     <div data-depth="12" style="width:200px;height:120px;background:#24222b"></div></div>`;
  const sky = { type: "ambient", strength: 0.3 };
  await open(page, lamp(""));
  await drawn(page, () =>
    setLights(page, [
      sky,
      { type: "beam", at: "#lamp", from: "bottom", spread: 60, haze: 0.5, glare: 0.4 },
    ]),
  );
  const want = await samplePixels(page, grid);

  await open(page, lamp(""));
  await drawn(page, () => setLights(page, [sky]));
  await drawn(page, () =>
    page.evaluate(() => {
      (document.querySelector("#lamp") as HTMLElement).innerHTML =
        '<penumbra-light type="beam" from="bottom" spread="60" haze="0.5" glare="0.4"></penumbra-light>';
    }),
  );
  const got = await samplePixels(page, grid);
  const off = got.map((c, i) => Math.max(...c.map((v, k) => Math.abs(v - (want[i]?.[k] ?? 0)))));
  expect(Math.max(...off)).toBeLessThanOrEqual(2);
  // It takes no space, and an attribute changes it while the page runs.
  expect(await page.locator("penumbra-light").boundingBox()).toBeNull();
  await drawn(page, () =>
    page.evaluate(() => document.querySelector("penumbra-light")?.setAttribute("off", "")),
  );
  const dark = await samplePixels(page, [[280, 160]]);
  expect(luma(dark[0] ?? [0, 0, 0])).toBeLessThan(luma(want[16 * 100 + 28] ?? [0, 0, 0]) - 20);
  // Back on, then gone with what it is in.
  await drawn(page, () =>
    page.evaluate(() => document.querySelector("penumbra-light")?.removeAttribute("off")),
  );
  await drawn(page, () =>
    page.evaluate(() => {
      const lamp = document.querySelector("#lamp");
      lamp?.replaceWith(lamp.cloneNode(false)); // an empty one, so nothing else moves
    }),
  );
  const gone = await samplePixels(page, [[280, 160]]);
  expect(Math.abs(luma(gone[0] ?? [0, 0, 0]) - luma(dark[0] ?? [0, 0, 0]))).toBeLessThan(6);
});
