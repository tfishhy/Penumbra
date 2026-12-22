import { expect, type Page, test } from "@playwright/test";
import { box, drawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 63: what a component library opens over the page (a menu, a
// dialog, a toast), at the end of <body> and without a height of its own.
test.use({ viewport: { width: 900, height: 600 } });

/** Two cards, one above the other, with a gap a menu from the first goes over. */
const cards = async (page: Page, query = "") => {
  await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0${query}`);
  await drawn(page, () =>
    page.evaluate(() => {
      document.querySelector("#toolbar")?.remove();
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "stage";
      stage.innerHTML = [100, 300]
        .map(
          (top) =>
            `<div class="card" data-depth="12" style="position:absolute;left:200px;top:${top}px;width:400px;height:160px;background:#fff"></div>`,
        )
        .join("");
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.05 },
      ]);
    }),
  );
};
/** A menu's place: over the gap between the cards, and the edges of both. */
const MENU = "left:300px;top:200px;width:160px;height:180px";
const ROWS = '<div style="height:60px">One</div><div style="height:60px">Two</div>';
/** Down its right side, where nothing is written: how far from its own white. */
const across = async (page: Page) => {
  const points = Array.from({ length: 16 }, (_, i): [number, number] => [450, 206 + i * 11]);
  return Math.max(...(await samplePixels(page, points)).map((c) => 255 - c[1]));
};
const append = (page: Page, html: string, to = "body") =>
  drawn(page, () =>
    page.evaluate(
      ({ html, to }) => document.querySelector(to)?.insertAdjacentHTML("beforeend", html),
      { html, to },
    ),
  );

/** As the libraries put them there. */
const KINDS = {
  "a menu, as Radix's": `<div style="position:absolute;${MENU}"><div id="p" style="height:100%;background:#fff">${ROWS}</div></div>`,
  "a menu, as Material UI's": `<div role="presentation" style="position:fixed;inset:0;z-index:1300"><div style="position:fixed;inset:0;z-index:-1"></div><div id="p" style="position:absolute;${MENU};background:#fff">${ROWS}</div></div>`,
  "a list, as Ant Design's": `<div><div><div id="p" style="position:absolute;z-index:1050;${MENU};background:#fff">${ROWS}</div></div></div>`,
  "a dialog, as Mantine's": `<div data-portal="true"><div><div style="position:fixed;inset:0;z-index:200;background:#0009"></div><div style="position:fixed;inset:0;z-index:200"><section id="p" style="position:absolute;${MENU};background:#fff">${ROWS}</section></div></div></div>`,
};
for (const [name, html] of Object.entries(KINDS))
  test(`${name} is over the cards it covers`, async ({ page }) => {
    await cards(page);
    await append(page, html);
    expect(await across(page)).toBeLessThan(3);
    // Its panel, and nothing else of it.
    expect(await page.locator("#p").getAttribute("data-depth")).not.toBeNull();
    expect(await page.locator("[data-depth]").count()).toBe(3);
  });

test("what dims the page behind a dialog doesn't put its light out", async ({ page }) => {
  await cards(page);
  // Bootstrap's: black, and see-through by its opacity. Only the dialog is lit.
  await append(
    page,
    `<div style="position:fixed;inset:0;z-index:1050;background:#000;opacity:.5"></div>
     <div role="dialog" style="position:fixed;inset:0;z-index:1055"><div id="p" style="position:absolute;${MENU};background:#fff">${ROWS}</div></div>`,
  );
  expect(await page.locator("[data-depth]").count()).toBe(3);
  // A card's shadow is still there, dimmed.
  const card = await box(page, ".card");
  const [shadow, open] = await samplePixels(page, [
    [card.right + 6, card.cy],
    [card.right + 80, card.cy],
  ]);
  expect((open?.[1] ?? 0) - (shadow?.[1] ?? 0)).toBeGreaterThan(20);
});

test("a menu casts its shadow, and leaves none when it is gone", async ({ page }) => {
  await cards(page);
  const before = await page.screenshot();
  await append(page, KINDS["a menu, as Radix's"]);
  const [under, far] = await samplePixels(page, [
    [470, 280],
    [540, 280],
  ]);
  expect((far?.[1] ?? 0) - (under?.[1] ?? 0)).toBeGreaterThan(40);
  await drawn(page, () =>
    page.evaluate(() => document.querySelector("#p")?.parentElement?.remove()),
  );
  expect((await page.screenshot()).equals(before)).toBe(true);
});

test("a menu that was in the page all along, shown by a class", async ({ page }) => {
  await cards(page);
  await append(
    page,
    `<style>#p { display: none } #p.show { display: block }</style><div id="p" style="position:absolute;z-index:1000;left:100px;top:100px;width:160px;height:180px;background:#fff">${ROWS}</div>`,
    ".card",
  ).catch(() => {}); // (nothing to draw yet)
  await drawn(page, () => page.evaluate(() => document.querySelector("#p")?.classList.add("show")));
  expect(await across(page)).toBeLessThan(3);
});

test("a menu kept in the page stands over what it opens on next", async ({ page }) => {
  await cards(page);
  await append(page, KINDS["a list, as Ant Design's"]);
  const menu = page.locator("#p");
  const first = Number(await menu.getAttribute("data-depth"));
  await drawn(page, () =>
    page.evaluate(() => {
      document.head.insertAdjacentHTML("beforeend", "<style>.shut { display: none }</style>");
      document.querySelector("#p")?.parentElement?.classList.add("shut");
    }),
  );
  await drawn(page, () =>
    page.evaluate(() => {
      for (const card of document.querySelectorAll<HTMLElement>(".card")) card.dataset.depth = "40";
      document.querySelector("#p")?.parentElement?.classList.remove("shut");
    }),
  );
  expect(Number(await menu.getAttribute("data-depth"))).toBe(first + 28);
  expect(await across(page)).toBeLessThan(3);
});

test("a menu taken out and put back is a new one", async ({ page }) => {
  await cards(page);
  await append(page, KINDS["a menu, as Radix's"]);
  const menu = page.locator("#p");
  const first = Number(await menu.getAttribute("data-depth"));
  // As Tippy does: the same element, kept in between.
  await drawn(page, () =>
    page.evaluate(() => {
      const menu = document.querySelector("#p")?.parentElement;
      Object.assign(window, { menu });
      menu?.remove();
    }),
  );
  await drawn(page, () =>
    page.evaluate(() => {
      document.querySelector(".stage")?.append(document.createElement("i"));
      for (const card of document.querySelectorAll<HTMLElement>(".card")) card.dataset.depth = "40";
    }),
  );
  await drawn(page, () =>
    page.evaluate(() => document.body.append((window as unknown as { menu: Node }).menu)),
  );
  expect(Number(await menu.getAttribute("data-depth"))).toBe(first + 28);
  expect(await across(page)).toBeLessThan(3);
});

test("a dialog that was in the page, fading in", async ({ page }) => {
  await cards(page);
  // Bootstrap's: shown by its style first, then by a class, with a transition.
  await page.evaluate(
    ({ place, rows }) =>
      document.body.insertAdjacentHTML(
        "beforeend",
        `<style>#m { display: none; opacity: 0; transition: opacity .15s } #m.show { opacity: 1 }</style>
         <div id="m" style="position:fixed;inset:0;z-index:1055"><div id="p" style="position:absolute;${place};background:#fff">${rows}</div></div>`,
      ),
    { place: MENU, rows: ROWS },
  );
  await quiet(page);
  await drawn(page, () =>
    page.evaluate(async () => {
      const m = document.querySelector<HTMLElement>("#m");
      if (!m) return;
      m.style.display = "block";
      await new Promise(requestAnimationFrame);
      m.classList.add("show");
    }),
  );
  await page.waitForTimeout(300);
  await quiet(page);
  expect(await across(page)).toBeLessThan(3);
});

test("a toast put into their list, over the page", async ({ page }) => {
  await cards(page);
  await page.evaluate((place) => {
    const list = `<ol id="toasts" style="position:fixed;z-index:9999;margin:0;padding:0;list-style:none;${place}"></ol>`;
    document.querySelector(".stage")?.insertAdjacentHTML("beforeend", list);
  }, MENU);
  await quiet(page);
  await append(page, `<li id="p" style="height:180px;background:#fff">Saved</li>`, "#toasts");
  expect(await across(page)).toBeLessThan(3);
});

test("what is outside of the scene's root", async ({ page }) => {
  await waitForScene(page, "/element.html");
  const card = await box(page, "penumbra-scene [data-depth]");
  await append(
    page,
    `<div style="position:absolute;z-index:50;left:${card.x + 20}px;top:${card.y + 20}px;width:${card.width}px;height:${card.height + 30}px;background:#fff" id="p"></div>`,
  );
  const points = Array.from({ length: 12 }, (_, i): [number, number] => [
    card.x + 60,
    card.y + 24 + (i * (card.height + 22)) / 11,
  ]);
  const seen = (await samplePixels(page, points)).map((c) => c[1]);
  expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(4);
});

test("a bar that was left unlit stays so, whatever class it gets", async ({ page }) => {
  // The lab's own toolbar: fixed, with a face and a z-index, there from the start.
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await quiet(page);
  await page.evaluate(() => document.querySelector("#toolbar")?.classList.add("scrolled"));
  await quiet(page);
  expect(await page.locator("#toolbar[data-depth], #toolbar [data-depth]").count()).toBe(0);
});

test("parts of the page are left as they are", async ({ page }) => {
  await cards(page);
  const parts = [
    // In the flow; a dot on a card; a label on a card, far from any other; asked for.
    `<div style="height:40px;width:100px;background:#fff">Row</div>`,
    `<div style="position:absolute;z-index:3;left:380px;top:-6px;width:14px;height:14px;background:red"></div>`,
    `<div style="position:absolute;z-index:3;left:20px;top:20px;width:80px;height:24px;background:gold">New</div>`,
    `<div data-unlit style="position:absolute;z-index:3;left:20px;top:120px;width:80px;height:90px;background:gold">Mine</div>`,
  ];
  await page.evaluate(
    (html) => document.querySelector(".card")?.insertAdjacentHTML("beforeend", html),
    parts.join(""),
  );
  await quiet(page);
  expect(await page.locator("[data-depth]").count()).toBe(2);
});

/** A bar over the top of the cards, scrolled so that a card's edge is under it. */
const bar = async (page: Page, css: string, inner = "") => {
  await cards(page);
  await drawn(page, () =>
    page.evaluate(
      ({ css, inner }) => {
        const stage = document.querySelector<HTMLElement>(".stage");
        if (!stage) return;
        stage.style.height = "2000px";
        for (const card of stage.querySelectorAll(".card"))
          card.innerHTML =
            '<div data-depth="5" style="position:absolute;left:60px;top:20px;width:90px;height:40px;background:#fff"></div>';
        stage.insertAdjacentHTML(
          "afterbegin",
          `<div id="bar" data-depth="7" style="z-index:10;top:0;height:60px;background:#fff;${css}">${inner}</div>`,
        );
        window.scrollTo(0, 80 + stage.getBoundingClientRect().top);
      },
      { css, inner },
    ),
  );
};
for (const position of ["fixed", "sticky"])
  test(`cards pass under a ${position} bar that is lower than they are`, async ({ page }) => {
    await bar(page, `position:${position};left:0;width:100%`);
    const { y, height } = await box(page, "#bar");
    // Along two lines of its face: over a card's edge, and over its button's.
    const points = [0.35, 0.8].flatMap((t) =>
      Array.from({ length: 40 }, (_, i): [number, number] => [170 + i * 12, y + height * t]),
    );
    const seen = (await samplePixels(page, points)).map((c) => c[1]);
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(4);
  });

test("a bar no scroll brings the cards under keeps the height it was given", async ({ page }) => {
  // At the foot of a page that doesn't scroll, wide enough to be over them.
  await cards(page);
  const shadow = async () => {
    const { right, cy } = await box(page, "#bar");
    const [at, off] = await samplePixels(page, [
      [right + 12, cy],
      [right + 60, cy],
    ]);
    return (off?.[1] ?? 0) - (at?.[1] ?? 0);
  };
  await drawn(page, () =>
    page.evaluate(() =>
      document
        .querySelector(".stage")
        ?.insertAdjacentHTML(
          "beforeend",
          '<div id="bar" data-depth="7" style="position:fixed;z-index:10;bottom:10px;left:0;width:700px;height:60px;background:#fff"></div>',
        ),
    ),
  );
  // 7 px high, its shadow ends 7 px beside it.
  expect(Math.abs(await shadow())).toBeLessThan(4);
  // On a long page they pass under it: it is higher, and its shadow longer.
  await drawn(page, () =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>(".stage");
      if (stage) stage.style.height = "2000px";
      for (const card of document.querySelectorAll<HTMLElement>(".card")) card.style.top = "900px";
    }),
  );
  expect(await shadow()).toBeGreaterThan(20);
});

test("a bar beside the cards keeps the height it was given", async ({ page }) => {
  await bar(page, "position:fixed;left:0;width:150px;height:400px");
  // Beside it, in the gap between the two cards.
  const y = (await box(page, ".card")).bottom + 20;
  const shadow = async () => (await samplePixels(page, [[164, y]]))[0]?.[1] ?? 0;
  const beside = await shadow();
  // With a card that passes under it, it is higher: a longer shadow.
  await drawn(page, () =>
    page.evaluate(() => {
      const card = document.querySelector<HTMLElement>(".card");
      if (card) card.style.left = "100px";
    }),
  );
  expect(beside - (await shadow())).toBeGreaterThan(20);
});
