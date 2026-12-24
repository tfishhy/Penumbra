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

for (const [how, css] of [
  ["CSS zoom", "zoom:2;left:50px;top:30px"],
  // Roadmap 105.3.
  ["a transform", "transform:scale(2);transform-origin:0 0;left:100px;top:60px"],
])
  test(`a list under ${how} shows its cards whole`, async ({ page }) => {
    await build(
      page,
      `<div class="list" style="${css};width:200px;height:120px"><div class="card" data-depth="8" style="left:60px;top:15px;width:110px;height:80px"></div></div>`,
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

// Roadmap 105.1: of `element.animate()` (what Motion and others use) no event tells.
test("a card that a script animates on a key takes its light along", async ({ page }) => {
  await build(
    page,
    `<div id="go"></div>
     <div id="around"><div class="card" data-depth="8" style="left:100px;top:150px"></div></div>
     <div class="card" id="turns" data-depth="8" style="left:600px;top:350px"></div>`,
  );
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const on = { duration: 60_000, fill: "forwards" } as const;
    document.querySelector("#go")?.addEventListener("keydown", () => {
      const el = document.querySelector("#around");
      const a = el?.animate([{ transform: "none" }, { transform: "translateX(300px)" }], on);
      const b = document.querySelector("#turns")?.animate({ rotate: ["0deg", "90deg"] }, on);
      // (Nearly still, two thirds of the way.)
      for (const it of [a, b]) {
        if (!it) continue;
        it.currentTime = 40_000;
        it.playbackRate = 0.001;
      }
    });
  });
  // (Read before a picture is taken: that writes a style, which is an event.)
  const written = () =>
    page.evaluate(() => [
      document.querySelector("[data-penumbra-night]")?.textContent ?? "",
      (document.querySelector("#turns") as HTMLElement).style.getPropertyValue("--penumbra-lamp"),
    ]);
  const [layers, lamp] = await written();
  await page.evaluate(() =>
    document
      .querySelector("#go")
      ?.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true })),
  );
  // (On a busy machine it is a while until its next frame.)
  await expect.poll(async () => (await written())[0]).not.toBe(layers);
  await expect.poll(async () => (await written())[1]).not.toBe(lamp); // turned back: it falls away from the lamp still
  const [middle, left, right] = await face(page, 300, 150);
  test.info().annotations.push({ type: "animated", description: `${middle}, ${left}, ${right}` });
  expect(Math.abs(left - middle)).toBeLessThan(4);
  expect(Math.abs(right - middle)).toBeLessThan(4);
  await page.evaluate(() => {
    for (const a of document.getAnimations()) a.cancel();
  });
  await expect.poll(async () => (await written())[1]).toBe(lamp);
});

// Roadmap 105.2: the cut-outs of the cards that scroll under a header ran across it.
for (const [name, theme, night] of [
  ["by day on a dark page", "dark", 0],
  ["by night", "dark", 1],
  ["on a light page", "light", 0],
] as const)
  test(`a header that stays is lit alike over all that passes under it, ${name}`, async ({
    page,
  }) => {
    await waitForScene(page, `/lab.html?light=lamp&theme=${theme}&haze=0&renderer=css`);
    const dark = theme === "dark";
    await build(
      page,
      `<style>body { height: 2000px; background: ${dark ? "#14161c" : "#ddd"} }
         header, b { position: fixed; z-index: 5; top: 0; height: 60px; background: ${dark ? "#22252e" : "#ccc"} }
         header { left: 0; width: 700px } b { position: sticky; display: block; margin-left: 720px }</style>
       <header data-depth="16"></header><b></b>
       ${[60, 260, 460, 660, 860, 1060].map((x) => `<div class="card" data-depth="8" style="left:${x}px;top:160px;height:160px"></div>`).join("")}
       <div class="card" data-depth="8" data-material="emissive" style="left:360px;top:160px;width:60px;background:#fa4"></div>`,
    );
    await page.evaluate((night) => {
      const { penumbra } = window as unknown as {
        penumbra: { setLights(l: object[], o?: object): void; setNight(n: number): void };
      };
      penumbra.setNight(night);
      // Far off, so that its light is as good as even along a card's edge.
      const at = { x: 640, y: 900, height: 900, size: 40, radius: 3000 };
      penumbra.setLights([{ type: "point", ...at, intensity: 1.5, strength: 0.6, color: "#fb6" }]);
    }, night);
    await page.waitForTimeout(700);
    const rules = () =>
      page.evaluate(() => document.querySelector("style[data-penumbra-night]")?.textContent);
    // (What keeps a header lit is loaded, and on a busy machine later than that.)
    if (dark) await expect.poll(rules).toContain("data-penumbra-patch");
    const before = await rules();
    await page.evaluate(() => scrollTo(0, 200));
    await page.waitForTimeout(300);
    // On cards, between them, on their shadows and on the one that glows.
    const points = [20, 80, 130, 190, 230, 280, 330, 390, 480, 560, 640, 800, 960, 1010, 1060];
    const px = await samplePixels(
      page,
      points.map((x) => [x, 30]),
    );
    const reds = px.map(([r]) => r);
    test.info().annotations.push({ type: "along the header", description: reds.join(", ") });
    // From one to the next only as much as the light itself falls off.
    const steps = reds.slice(1).map((v, i) => Math.abs(v - (reds[i] as number)));
    expect(Math.max(...steps)).toBeLessThan(5);
    expect(await rules()).toBe(before); // nothing painted anew
  });

const setLights = (page: Page, lights: object[]) =>
  page.evaluate((lights) => {
    (window as unknown as { penumbra: { setLights(l: object[]): void } }).penumbra.setLights(
      lights,
    );
  }, lights);

/** The windows for the bars in the sheets over the layers, as paths (css-bars.ts). */
const windows = (page: Page) =>
  page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>("[data-penumbra-patch] > :last-child");
    return (sheet?.style.clipPath.match(/M/g)?.length ?? 1) - 1;
  });
const cardsAt = (tops: number[], style = "") =>
  tops
    .map(
      (y) =>
        `<div class="card" data-depth="8" style="box-sizing:border-box;left:100px;top:${y}px;${style}"></div>`,
    )
    .join("");

test("a header that slides away takes its window in the lamp's layers along", async ({ page }) => {
  await build(
    page,
    `<style>body { height: 1600px } header { position: fixed; z-index: 5; inset: 0 0 auto; height: 60px;
       background: #22252e; transition: transform .2s } .away { transform: translateY(-100%) }</style>
     <header></header>${cardsAt([20, 160])}`,
  );
  await expect.poll(() => windows(page)).toBe(1);
  const face = async () =>
    red(
      await samplePixels(page, [
        [160, 30],
        [160, 90],
      ]),
    );
  const [under, below] = await face();
  await page.evaluate(() => document.querySelector("header")?.classList.add("away"));
  await page.waitForTimeout(600);
  // The card that was under it is lit as one card, all of it.
  const [top, middle] = await face();
  test.info().annotations.push({
    type: "header, card",
    description: `${under}, ${below}; then ${top}, ${middle}`,
  });
  expect(Math.abs(top - middle)).toBeLessThan(5);
});

test("cards in a shell that is fixed are no bars over each other", async ({ page }) => {
  await build(
    page,
    `<main style="position:fixed;inset:0 0 0 40px;overflow:auto">${cardsAt([20, 160, 300])}</main>`,
  );
  await page.waitForTimeout(600);
  expect(await page.locator("[data-penumbra-patch]").count()).toBe(0);
});

test("a dialog's shadow is cut out of the lamp's light as any other", async ({ page }) => {
  await build(
    page,
    `${cardsAt([20, 160])}<div style="position:fixed;inset:0;z-index:9"><div data-depth="30"
       style="position:absolute;left:300px;top:200px;width:240px;height:160px;background:#2a2d36"></div></div>`,
  );
  const cuts = () =>
    page.evaluate(() => {
      const rules = document.querySelector("style[data-penumbra-night]")?.textContent ?? "";
      return /width='24\d(\.\d)?' height='16\d|240px 160px/.test(rules);
    });
  await expect.poll(cuts).toBe(true);
  expect(await page.locator("[data-penumbra-patch]").count()).toBe(0);
});

test("a cut-out is as round as each corner of its element", async ({ page }) => {
  await build(page, cardsAt([200], "border-radius:40px 0 40px 0"));
  const at = { x: 400, y: 200, height: 300, size: 40, radius: 1500 };
  await setLights(page, [{ type: "point", ...at, intensity: 1.5, strength: 0.6, color: "#fff" }]);
  await page.waitForTimeout(500);
  // In the square corner, on its face, and in its middle.
  const [corner, middle] = red(
    await samplePixels(page, [
      [216, 204],
      [160, 250],
    ]),
  );
  test.info().annotations.push({ type: "corner", description: `${corner}, ${middle}` });
  expect(Math.abs(corner - middle)).toBeLessThan(5);
});

test("the shadow of a card that is clipped doesn't lie over a toast", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0&renderer=css");
  await build(
    page,
    `<style>body { background: #eee }</style>
     ${cardsAt([200], "background:#fff;clip-path:inset(0 round 14px)")}
     <div style="position:fixed;left:190px;top:240px;width:120px;height:40px;background:#fc8"></div>`,
  );
  await setLights(page, [
    { type: "directional", angle: 135, elevation: 45, strength: 0.6, softness: 0.3 },
  ]);
  await page.waitForTimeout(700);
  const px = await samplePixels(
    page,
    [195, 205, 222, 226, 232, 300].map((x) => [x, 260]),
  );
  test.info().annotations.push({ type: "the toast", description: px.join(" / ") });
  for (const c of px) expect(c).toEqual([255, 204, 136]);
});

test("a column that stays in a list has a window no longer than the list", async ({ page }) => {
  await build(
    page,
    `<div class="list"><div style="width:600px;height:900px;position:relative">
       <div style="position:sticky;left:0;z-index:1;width:70px;height:900px;background:#333"></div>
       <b data-depth="4" style="position:absolute;left:50px;top:20px;width:60px;height:30px;background:#7ad"></b>
     </div></div>`,
  );
  // (The list is 140 px high, less its scrollbar.)
  const down = () =>
    page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>("[data-penumbra-patch] > :last-child");
      const [, v] = sheet?.style.clipPath.match(/M[^M]*?v ?([\d.]+)[^M]*"\)$/) ?? [];
      return Number(v);
    });
  await expect.poll(down).toBeGreaterThan(100);
  expect(await down()).toBeLessThanOrEqual(140);
});

test("a menu over the whole screen is lit alike, also when it is opened by `hidden`", async ({
  page,
}) => {
  await build(
    page,
    `${cardsAt([20, 160])}<nav hidden style="position:fixed;inset:0;z-index:9;background:#22252e"></nav>`,
  );
  const at = { x: 400, y: 200, height: 300, size: 40, radius: 1500 };
  await setLights(page, [{ type: "point", ...at, intensity: 1.5, strength: 0.6, color: "#fb6" }]);
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector("nav")?.removeAttribute("hidden"));
  await page.waitForTimeout(500);
  // Across the edges of the first card.
  const line = red(
    await samplePixels(
      page,
      [80, 95, 105, 160, 215, 226, 240].map((x) => [x, 70]),
    ),
  ) as number[];
  test.info().annotations.push({ type: "the menu", description: line.join(", ") });
  expect(Math.max(...line) - Math.min(...line)).toBeLessThan(6);
});

test("a header after a table with a first column that stays has its window", async ({ page }) => {
  const rows = Array.from(
    { length: 20 },
    (_, i) => `<tr><td style="position:sticky;left:0;background:#333">${i}</td><td>x</td></tr>`,
  ).join("");
  await build(
    page,
    `<div class="list" style="top:300px"><table>${rows}</table></div>${cardsAt([20, 160])}
     <header style="position:fixed;inset:0 0 auto;height:60px;background:#22252e"></header>`,
  );
  await expect.poll(() => windows(page)).toBe(1);
});

test("a header and tabs at the bottom each have a band of their own", async ({ page }) => {
  await build(
    page,
    `<style>body { height: 2000px } header, footer { position: fixed; z-index: 5; left: 0; right: 0;
       height: 60px; background: #22252e } header { top: 0 } footer { bottom: 0 }</style>
     <header></header><footer></footer>${cardsAt([20, 160, 300, 440, 580, 720, 860, 1000])}`,
  );
  const at = { x: 160, y: 600, height: 900, size: 40, radius: 3000 };
  await setLights(page, [{ type: "point", ...at, intensity: 1.5, strength: 0.6, color: "#fb6" }]);
  await expect
    .poll(() => page.locator('[data-penumbra-patch="tint"]').count(), { timeout: 5000 })
    .toBe(2);
  // Scrolled: over a card, its shadow and what is between two.
  await page.evaluate(() => scrollTo(0, 130));
  await page.waitForTimeout(400);
  const { height } = page.viewportSize() ?? { height: 720 };
  for (const y of [20, height - 40]) {
    const line = red(
      await samplePixels(
        page,
        [60, 95, 104, 160, 215, 224, 260].map((x) => [x, y]),
      ),
    ) as number[];
    test.info().annotations.push({ type: `at ${y}`, description: line.join(", ") });
    expect(Math.max(...line) - Math.min(...line)).toBeLessThan(5);
  }
});

// Roadmap 107.2: the light a night's lamps add lies over the shadows on a card, and they
// were as dark as by day: a button looked printed on, and a field flat.
test("by night a button's shadow on its card is as dark as the room there", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0&night=1&renderer=css");
  await build(
    page,
    `<div class="card" data-depth="8" style="box-sizing:border-box;left:100px;top:100px;width:300px;height:200px;padding:0">
       <b data-depth="10" style="position:absolute;left:60px;top:40px;width:80px;height:40px;background:#456"></b>
       <i data-depth="-10" style="position:absolute;left:180px;top:40px;width:80px;height:80px;background:#2a2d36"></i></div>`,
  );
  const at = { x: 560, y: 210, height: 160, size: 10, radius: 0 };
  await setLights(page, [{ type: "point", ...at, intensity: 2, strength: 0.5, color: "#fff" }]);
  await page.waitForTimeout(900);
  const [shadow, card, wall, floor] = red(
    await samplePixels(page, [
      [100 + 54, 160], // left of the button, away from the lamp
      [100 + 30, 160],
      [100 + 255, 180], // under the wall of the hole that is nearest to it
      [100 + 200, 180],
    ]),
  );
  test.info().annotations.push({
    type: "shadow, card; wall, floor",
    description: `${shadow}, ${card}; ${wall}, ${floor}`,
  });
  expect(shadow).toBeLessThan(0.4 * card);
  expect(wall).toBeLessThan(0.4 * floor);
});

// Roadmap 107.3: that was for lamps and spotlights only.
for (const [name, light] of [
  ["a tube", { type: "tube", x1: 460, y1: 60, x2: 460, y2: 360, height: 160, size: 10 }],
  ["a panel", { type: "area", x: 590, y: 210, width: 60, depth: 200, height: 160 }],
  ["the cursor light", { type: "cursor", height: 160, size: 10, radius: 0 }],
] as const)
  test(`by night a button's shadow by ${name} is as dark as the room there`, async ({ page }) => {
    await waitForScene(page, "/lab.html?light=lamp&theme=dark&haze=0&night=1&renderer=css");
    await build(
      page,
      `<div class="card" data-depth="8" style="box-sizing:border-box;left:100px;top:100px;width:300px;height:200px;padding:0">
         <b data-depth="10" style="position:absolute;left:60px;top:40px;width:80px;height:40px;background:#456"></b></div>`,
    );
    await setLights(page, [{ ...light, intensity: 2, strength: 0.5, color: "#fff" }]);
    await page.mouse.move(550, 200);
    await page.mouse.move(560, 210);
    await page.waitForTimeout(900);
    const [shadow, card] = red(
      await samplePixels(page, [
        [100 + 55, 160], // left of the button, away from the light
        [100 + 30, 160],
      ]),
    );
    test.info().annotations.push({ type: "shadow, card", description: `${shadow}, ${card}` });
    expect(shadow).toBeLessThan(0.7 * card);
  });

// Roadmap 107.7: by night a light page had the lamp's light and not its colour. A sheet
// with holes can't say it: 101, 102, 104 where WebGPU has 93, 82, 68.
test("a warm lamp by night lights a light page in its colour", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0&night=1&renderer=css");
  await build(
    page,
    `<style>body { background: #f2efe9 !important }</style>
     <div class="card" data-depth="8" style="left:40px;top:300px;background:#fff"></div>`,
  );
  const lamp = { type: "point", y: 120, height: 220, size: 40, radius: 0, strength: 0.5 };
  await setLights(page, [{ ...lamp, x: 500, intensity: 1.4, color: "#ffd9a8" }]);
  await page.waitForTimeout(900);
  const [near, far] = await samplePixels(page, [
    [500, 120],
    [500, 520],
  ]);
  test.info().annotations.push({ type: "near, far", description: `${near}; ${far}` });
  // What is left of the blue, of the red: less the fainter the light, as in the shader.
  expect((near?.[2] ?? 0) / (near?.[0] ?? 1)).toBeLessThan(0.92);
  expect((far?.[2] ?? 0) / (far?.[0] ?? 1)).toBeLessThan(0.8);
  expect(near?.[0]).toBeGreaterThan(200);
});

// Roadmap 107.8: as a gradient its light was an ellipse, bright in the middle only.
test("a tube lights the page along all of its length", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0&night=1&renderer=css");
  await build(page, "<style>body { background: #eee !important }</style>");
  const tube = { type: "tube", x1: 200, y1: 300, x2: 900, y2: 300, height: 90, size: 8 };
  await setLights(page, [{ ...tube, intensity: 1, strength: 0.4, color: "#fff" }]);
  await page.waitForTimeout(900);
  const [middle, end, past] = red(
    await samplePixels(page, [
      [550, 300],
      [210, 300],
      [40, 300],
    ]),
  );
  test.info().annotations.push({
    type: "middle, end, past it",
    description: `${middle}, ${end}, ${past}`,
  });
  expect(middle).toBeGreaterThan(150);
  expect(middle - end).toBeLessThan(8);
  expect(past).toBeLessThan(0.6 * middle);
});
