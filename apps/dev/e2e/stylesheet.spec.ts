import { expect, type Page, test } from "@playwright/test";
import { box, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 92.3: penumbra-light/css. The page has no attribute about the
// lighting in its markup (but #own, on purpose): its stylesheet has all of it.
test.use({ viewport: { width: 1000, height: 760 } });

const lit = (page: Page, id: string, name = "data-depth") =>
  page.locator(`#${id}`).getAttribute(name);
const add = (page: Page, id: string, name: string) =>
  page.evaluate(
    ([id, name]) => document.getElementById(id ?? "")?.classList.add(name ?? ""),
    [id, name],
  );

for (const renderer of ["webgpu", "css"])
  test(`a page lit by its stylesheet (${renderer})`, async ({ page }) => {
    await waitForScene(page, `/stylesheet.html?renderer=${renderer}`);
    expect(await lit(page, "card")).toBe("12");
    expect(await lit(page, "leather", "data-texture")).toBe("leather");
    expect(await lit(page, "leather", "data-material")).toBe("gloss");
    expect(await lit(page, "line", "data-depth-shape")).toBe("frame");
    expect(await lit(page, "field")).toBe("-8");
    expect(await lit(page, "sign", "data-light")).toBe("#ff8a1f");
    expect(await lit(page, "own")).toBe("3");
    // What is in a card doesn't inherit its height.
    expect(await page.locator("#card h2").getAttribute("data-depth")).toBeNull();
    // And it is drawn: a shadow under the card (the sun is above it).
    const b = await box(page, "#card");
    const [shade, bare] = await samplePixels(page, [
      [b.cx, b.bottom + 6],
      [b.cx, b.y - 40],
    ]);
    expect((bare?.[1] ?? 0) - (shade?.[1] ?? 0)).toBeGreaterThan(15);
  });

test("it follows classes, elements, the stylesheet and the window", async ({ page }) => {
  await waitForScene(page, "/stylesheet.html");
  await add(page, "card", "on");
  await expect.poll(() => lit(page, "card")).toBe("40");
  // Gone with the class that gave it.
  await page.evaluate(() => document.querySelector("#card")?.setAttribute("class", ""));
  await expect.poll(() => lit(page, "card")).toBeNull();
  // A new element, and one whose own attribute the page takes away.
  await page.evaluate(() => {
    document
      .querySelector("main")
      ?.insertAdjacentHTML("beforeend", '<p class="card" id="new"></p>');
    document.querySelector("#own")?.removeAttribute("data-depth");
  });
  await expect.poll(() => lit(page, "new")).toBe("12");
  await expect.poll(() => lit(page, "own")).toBe("12");
  // A variable of the page's own, in an inline style.
  await page.evaluate(() => document.querySelector("main")?.setAttribute("style", "--raise: 7"));
  await expect.poll(() => lit(page, "new")).toBe("7");
  await page.evaluate(() => document.querySelector("main")?.removeAttribute("style"));
  // A rule put in from a script, found at the next change of any kind.
  await page.evaluate(() => {
    document.styleSheets[0]?.insertRule("#new { --lit-depth: 5 }", 0);
    document.styleSheets[0]?.insertRule("p#new.card { --lit-bevel: 9 }", 0);
    document.querySelector("#new")?.classList.add("any");
  });
  await expect.poll(() => lit(page, "new", "data-bevel")).toBe("9");
  await expect.poll(() => lit(page, "new")).toBe("5");
  await page.setViewportSize({ width: 600, height: 760 });
  await expect.poll(() => lit(page, "own")).toBe("2");
});

test("a card rises with :hover, and eases as with data-depth-hover", async ({ page }) => {
  await waitForScene(page, "/stylesheet.html");
  expect(await lit(page, "lift")).toBe("12");
  await page.locator("#lift").hover();
  await expect.poll(() => lit(page, "lift")).toBe("40");
  expect(await lit(page, "lift", "data-depth-hover")).toBe("40");
  await page.mouse.move(5, 5);
  await expect.poll(() => lit(page, "lift")).toBe("12");
});

test("a transition of the height is followed on its way", async ({ page }) => {
  await waitForScene(page, "/stylesheet.html");
  const heights = await page.evaluate(async () => {
    const el = document.querySelector<HTMLElement>("#ease");
    const seen = new Set<number>();
    const watch = new MutationObserver(() => seen.add(Number(el?.dataset.depth)));
    if (el) watch.observe(el, { attributeFilter: ["data-depth"] });
    // (Long: in software a frame can take most of a second.)
    if (el) el.style.transitionDuration = "5s";
    el?.classList.add("on");
    while (el?.dataset.depth !== "40") await new Promise((r) => setTimeout(r, 20));
    return [...seen];
  });
  expect(heights.length).toBeGreaterThan(1); // on its way, not only there
  for (const h of heights) expect(h).toBeGreaterThan(11.9);
  expect(heights).toEqual([...heights].sort((a, b) => a - b));
});

test("the scheme changes the room", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await waitForScene(page, "/stylesheet.html");
  const ground = async () => (await samplePixels(page, [[20, 700]]))[0]?.[1] ?? 0;
  const day = await ground();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(ground, { timeout: 30_000 }).toBeLessThan(day * 0.7);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(ground, { timeout: 30_000 }).toBeGreaterThan(day * 0.9);
});

test("it takes back what it wrote, and nothing runs meanwhile", async ({ page }) => {
  await waitForScene(page, "/stylesheet.html");
  const asked = await page.evaluate(async () => {
    let n = 0;
    const real = window.getComputedStyle;
    window.getComputedStyle = (...a) => {
      n++;
      return real(...a);
    };
    // Text and a style that moves something: neither can change a height.
    const h2 = document.querySelector<HTMLElement>("#card h2");
    // (The first change may find a full reading still waiting for a frame, from
    // when the page was loaded: once, and not what is counted.)
    for (let i = -2; i < 10; i++) {
      if (i === 0) n = 0;
      if (h2) {
        h2.textContent = `${i}`;
        h2.style.opacity = `${1 - i / 100}`;
      }
      await new Promise((r) => requestAnimationFrame(r));
    }
    window.getComputedStyle = real;
    return n;
  });
  // (The engine may read a style or two of its own.)
  expect(asked).toBeLessThan(10);
  await page.evaluate(() => (window as unknown as { css: { destroy(): void } }).css.destroy());
  expect(await lit(page, "card")).toBeNull();
  expect(await lit(page, "own")).toBe("3");
});

test("<penumbra-scene css> reads the stylesheets, while it has the attribute", async ({ page }) => {
  await waitForScene(page, "/element.html?css=");
  await page.addStyleTag({ content: "#card h2 { --lit-depth: 6 }" });
  const h2 = page.locator("#card h2");
  await expect.poll(() => h2.getAttribute("data-depth")).toBe("6");
  await page.evaluate(() => document.querySelector("penumbra-scene")?.removeAttribute("css"));
  await expect.poll(() => h2.getAttribute("data-depth")).toBeNull();
});
