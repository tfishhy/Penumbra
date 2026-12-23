import { expect, type Page, test } from "@playwright/test";
import { samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 103.9: without WebGPU a lamp's light is in layers over the page, cut out
// round what is lit. They were measured when the page changed what is lit, and not when
// that moved: a list was scrolled, a style or a class was set, a transition ran.
const red = (px: number[][]) => px.map(([r]) => r) as [number, number, number, number];
const build = (page: Page, body: string) =>
  page.evaluate((body) => {
    document.body.innerHTML = `<style>
      body { margin: 0; background: #14161c }
      .card { position: absolute; width: 120px; height: 100px; background: #2a2d36 }
      .list { position: absolute; left: 100px; top: 150px; width: 300px; height: 140px; overflow: auto }
    </style>${body}`;
  }, body);

test.beforeEach(async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0&renderer=css");
});

/** The face of a card in its middle and by its sides: one colour, if the holes are where it is. */
const face = async (page: Page, x: number, y: number) =>
  red(
    await samplePixels(page, [
      [x + 60, y + 30],
      [x + 12, y + 30],
      [x + 108, y + 30],
    ]),
  );

test("the lamp's layers go with a list that scrolls", async ({ page }) => {
  await build(
    page,
    `<div class="list"><div class="card" data-depth="8" style="left:20px;top:20px"></div>
      <div class="card" data-depth="8" style="left:230px;top:20px"></div>
      <div style="width:900px;height:1px"></div></div>`,
  );
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    (document.querySelector(".list") as HTMLElement).scrollLeft = 80;
  });
  await page.waitForTimeout(400);
  // The second is at 250 now; of the first there are 60 px, up to 160.
  const [middle, left, right] = await face(page, 250, 170);
  // Past the list, where the rest of the first one is hidden, it is as beside that.
  const [hidden, page0] = red(
    await samplePixels(page, [
      [80, 200],
      [80, 140],
    ]),
  );
  test.info().annotations.push({
    type: "scrolled",
    description: `${middle}, ${left}, ${right}; past the list ${hidden}, page ${page0}`,
  });
  expect(Math.abs(left - middle)).toBeLessThan(4);
  expect(Math.abs(right - middle)).toBeLessThan(4);
  expect(Math.abs(hidden - page0)).toBeLessThan(4);
});

test("and with a card that a style, a class or a transition moves", async ({ page }) => {
  await build(
    page,
    `<style>.there { translate: 0 60px } #c { transition: left .3s linear }</style>
    <div class="card" id="c" data-depth="8" style="left:100px;top:100px"></div>`,
  );
  await page.waitForTimeout(500);
  const found: string[] = [];
  const check = async (what: string, x: number, y: number) => {
    await page.waitForTimeout(700);
    const [middle, left, right] = await face(page, x, y);
    found.push(`${what} ${middle}, ${left}, ${right}`);
    expect.soft(Math.abs(left - middle), what).toBeLessThan(4);
    expect.soft(Math.abs(right - middle), what).toBeLessThan(4);
  };
  const card = page.locator("#c");
  await card.evaluate((el) => {
    el.style.transform = "translateX(70px)";
  });
  await check("style", 170, 100);
  await card.evaluate((el) => el.classList.add("there"));
  await check("class", 170, 160);
  await card.evaluate((el) => {
    el.style.left = "180px";
  });
  await check("transition", 250, 160);
  test.info().annotations.push({ type: "moved", description: found.join("; ") });
});

test("a word on a dark page has no dark box behind it by a lamp", async ({ page }) => {
  await build(
    page,
    `<h1 data-depth="5" data-depth-shape="text" style="position:absolute;left:200px;top:200px;margin:0;width:260px;font-size:40px;color:#cde">Lit</h1>`,
  );
  await page.waitForTimeout(500);
  const [inside, outside] = red(
    await samplePixels(page, [
      [440, 225], // in its box, past its letters
      [475, 225],
    ]),
  );
  test.info().annotations.push({ type: "behind the word", description: `${inside}, ${outside}` });
  expect(Math.abs(inside - outside)).toBeLessThan(4);
});

test("a card that a script turns back has its shadow turned back", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&renderer=css");
  await build(
    page,
    `<div class="card" id="c" data-depth="8" style="left:100px;top:100px;rotate:90deg"></div>
     <div class="card" id="other" data-depth="8" style="left:400px;top:100px"></div>`,
  );
  await page.waitForTimeout(500);
  const shadows = () =>
    page.evaluate(() =>
      ["#c", "#other"].map((q) => getComputedStyle(document.querySelector(q) as Element).boxShadow),
    );
  const [turned, straight] = await shadows();
  expect(turned).not.toBe(straight);
  await page.locator("#c").evaluate((el) => {
    el.style.rotate = "none";
  });
  await page.waitForTimeout(300);
  const [now] = await shadows();
  expect(now).toBe(straight);
});

// Roadmap 104.1: a menu or a tag that isn't lit had the edges of the cards under it on
// its face, where the lamp's layers are cut out round those.
test("a menu over lit cards is lit by the lamp, all of it alike", async ({ page }) => {
  await build(
    page,
    `<div class="card" data-depth="8" style="left:400px;top:200px"></div>
     <div class="card" data-depth="8" style="left:560px;top:200px"></div>
     <div id="menu" style="position:absolute;z-index:5;left:460px;top:230px;width:160px;height:120px;background:#22252e"></div>`,
  );
  // (On the first card, between the two, on the second, and below them.)
  const colours = async () =>
    red(
      await samplePixels(page, [
        [490, 260],
        [540, 260],
        [590, 260],
        [540, 335],
      ]),
    );
  await page.waitForTimeout(1200);
  const there = await colours();
  // Opened later, by a class.
  await page.evaluate(() => {
    const menu = document.querySelector("#menu") as HTMLElement;
    menu.style.display = "none";
  });
  await page.waitForTimeout(400);
  const closed = await colours();
  await page.evaluate(() => {
    const menu = document.querySelector("#menu") as HTMLElement;
    menu.style.display = "";
  });
  await page.waitForTimeout(400);
  const opened = await colours();
  test.info().annotations.push({
    type: "the menu's face",
    description: `${there}; closed ${closed}; opened ${opened}`,
  });
  // (34 is its own colour: the lamp's light was cut away from it, or in parts.)
  for (const face of [there, opened]) {
    expect(Math.max(...face) - Math.min(...face)).toBeLessThan(6);
    expect(Math.min(...face)).toBeGreaterThan(40);
  }
});

test("a card that floats without an end takes the lamp's cut-outs along", async ({ page }) => {
  await build(
    page,
    `<style>@keyframes float { from { transform: translateX(0) } to { transform: translateX(160px) } }
      #c { animation: float 4s steps(2, jump-none) infinite alternate }</style>
    <div class="card" id="c" data-depth="8" style="left:300px;top:200px"></div>`,
  );
  await page.waitForTimeout(500);
  // Two places, 160 px apart: seen in each.
  const found: number[][] = [];
  for (const x of [300, 460]) {
    await page.waitForFunction(
      (x) => Math.abs((document.querySelector("#c")?.getBoundingClientRect().left ?? 0) - x) < 1,
      x,
    );
    await page.waitForTimeout(300);
    found.push(await face(page, x, 200));
  }
  test.info().annotations.push({ type: "in both places", description: found.join(" and ") });
  // (The lamp is about as far from both.)
  expect(Math.abs((found[0]?.[0] ?? 0) - (found[1]?.[0] ?? 99))).toBeLessThan(10);
  for (const [middle = 0, left = 0, right = 0] of found) {
    expect(Math.abs(left - middle)).toBeLessThan(4);
    expect(Math.abs(right - middle)).toBeLessThan(4);
  }
});

// Roadmap 104.5: the lamp's light on a dark page was dimmed by the night's layer over
// it, and halved over the whole page by a button that glows somewhere in it.
test("a lamp at night is as bright beside a button that glows", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0&night=1&renderer=css");
  const at = async (button: string) => {
    await build(
      page,
      `<button ${button} data-depth="4" style="position:absolute;left:640px;top:300px;width:80px;height:36px;border:0;background:#4461f2"></button>`,
    );
    await page.waitForTimeout(1500);
    return (red(await samplePixels(page, [[300, 200]])) as number[])[0] as number;
  };
  const [alone, beside] = [await at(""), await at('data-light="#6f8bff"')];
  test.info().annotations.push({ type: "the page", description: `${alone}, ${beside}` });
  expect(alone).toBeGreaterThan(46); // (20 is the page's own)
  expect(alone - beside).toBeLessThan(6);
});

// Following what moves must cost nothing once it is still.
const idle = (page: Page) =>
  page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await wait(600);
    let asked = 0;
    const real = window.requestAnimationFrame;
    window.requestAnimationFrame = (f) => {
      asked++;
      return real.call(window, f);
    };
    await wait(500);
    window.requestAnimationFrame = real;
    return asked;
  });

test("nothing runs on for an animation that is paused, or goes with a scroll", async ({ page }) => {
  await build(
    page,
    `<style>@keyframes go { to { transform: translateX(90px) } }
      #a { animation: go 5s paused } #b { animation: go linear; animation-timeline: view() }</style>
    <div class="card" id="a" data-depth="8" style="left:100px;top:100px"></div>
    <div class="card" id="b" data-depth="8" style="left:400px;top:100px"></div>`,
  );
  expect(await idle(page)).toBeLessThan(3);
});

test("a card that is moved by a script while a light changes asks for one frame at a time", async ({
  page,
}) => {
  await build(
    page,
    `<button data-light="#6f8bff" data-depth="4" style="position:absolute;left:500px;top:300px;width:80px;height:36px"></button>
     <div class="card" id="c" data-depth="8" style="left:100px;top:100px"></div>`,
  );
  await page.waitForTimeout(900);
  const asked = await page.evaluate(async () => {
    document
      .querySelector("button")
      ?.animate({ opacity: [1, 0.6] }, { duration: 1000, iterations: Infinity });
    const card = document.querySelector("#c") as HTMLElement;
    const frame = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < 20; i++) {
      card.style.left = `${100 + 4 * i}px`;
      await frame();
    }
    let asked = 0;
    const real = window.requestAnimationFrame;
    window.requestAnimationFrame = (f) => {
      asked++;
      return real.call(window, f);
    };
    for (let i = 0; i < 20; i++) await new Promise((r) => real.call(window, r));
    window.requestAnimationFrame = real;
    return asked / 20;
  });
  test.info().annotations.push({ type: "asked for a frame", description: `${asked}` });
  expect(asked).toBeLessThan(3);
});

const shadowOf = (page: Page, q: string) =>
  page.locator(q).evaluate((el) => (el as HTMLElement).style.getPropertyValue("--penumbra-lamp"));

test("a slow move is followed, and the longer of two transitions to its end", async ({ page }) => {
  await build(
    page,
    `<style>#slow { transition: translate 40s linear } #two { transition: opacity .1s, translate 8s linear }</style>
    <div class="card" id="slow" data-depth="8" style="left:100px;top:100px"></div>
    <div class="card" id="two" data-depth="8" style="left:300px;top:300px"></div>`,
  );
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const two = document.querySelector("#two") as HTMLElement;
    Object.assign(two.style, { opacity: "0.9", translate: "240px 0" });
  });
  await page.waitForTimeout(500);
  // (The first is over by now, the second still on its way.)
  const early = await shadowOf(page, "#two");
  await expect.poll(() => shadowOf(page, "#two"), { timeout: 5000 }).not.toBe(early);
  await page.waitForFunction(() => !document.querySelector("#two")?.getAnimations().length);
  await page.waitForTimeout(300);
  const before = await shadowOf(page, "#slow");
  await page.evaluate(() => {
    (document.querySelector("#slow") as HTMLElement).style.translate = "120px 0"; // 3 px a second
  });
  await expect.poll(() => shadowOf(page, "#slow"), { timeout: 10_000 }).not.toBe(before);
});

test("a list under CSS zoom shows its cards whole", async ({ page }) => {
  await build(
    page,
    `<div class="list" style="zoom:2;left:50px;top:30px;width:200px;height:120px"><div class="card" data-depth="8" style="left:60px;top:15px;width:110px;height:80px"></div></div>`,
  );
  await page.waitForTimeout(500);
  // (220 to 440, 90 to 250 on the screen.)
  const [a, b, c] = red(
    await samplePixels(page, [
      [240, 170],
      [330, 170],
      [420, 170],
    ]),
  );
  test.info().annotations.push({ type: "its face", description: `${a}, ${b}, ${c}` });
  expect(Math.max(a, b, c) - Math.min(a, b, c)).toBeLessThan(6);
});

// Roadmap 104.4: a list that scrolls had the browser paint the lamp's layer over the
// whole page at each step, and load a picture for each card at its edge.
test("a list that scrolls changes only its own part of the lamp's layers", async ({ page }) => {
  await build(
    page,
    `<div class="list" style="height:200px">${[0, 1, 2, 3, 4, 5]
      .map(
        (i) =>
          `<div class="card" data-depth="8" style="left:20px;top:${20 + 120 * i}px;border-radius:12px"></div>`,
      )
      .join("")}</div>
    <div class="card" data-depth="8" style="left:600px;top:200px;border-radius:12px"></div>`,
  );
  await page.waitForTimeout(500);
  const step = (top: number) =>
    page.evaluate(async (top) => {
      (document.querySelector(".list") as HTMLElement).scrollTop = top;
      await new Promise((done) => setTimeout(done, 200));
      const rules = document.querySelector("style[data-penumbra-night]")?.textContent ?? "";
      const pictures = [...new Set(rules.match(/url\("[^"]*"\)/g))].sort();
      return { rules: rules.split("\n"), pictures };
    }, top);
  const [before, after] = [await step(10), await step(47)];
  expect(before.rules.length).toBe(6); // the layer, the list's part and those around it
  const changed = before.rules.flatMap((rule, i) => (rule === after.rules[i] ? [] : [i]));
  expect(changed).toEqual([1]);
  expect(after.pictures).toEqual(before.pictures);
});
