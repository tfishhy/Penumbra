import { expect, test } from "@playwright/test";
import { box, drawn, samplePixels, waitForScene } from "./pixels.ts";

// Real-page robustness (roadmap 6.2): content clipped by overflow and
// scroll boxes, scroll boxes that scroll, fixed and sticky elements, and
// many elements. The default light sun casts shadows down and to the right.

test.use({ viewport: { width: 1280, height: 800 } });

const lum = ([r, g, b]: number[]) => 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);

test("clipped content casts no shadow: card C's hidden half and card B below the scroll box's fold", async ({
  page,
}) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(600);
  const clip = await box(page, "#clipper");
  const scroller = await box(page, "#scroller");
  const c = await box(page, "#card-c");
  const b = await box(page, "#card-b");
  // Just right of each hidden part, where its shadow would fall, and the
  // open page further right for reference.
  const [underC = [0, 0, 0], underB = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(page, [
    [c.right + 8, clip.bottom + 64],
    [b.right + 8, b.y + 40],
    [clip.right + 120, clip.bottom + 64],
  ]);
  test.info().annotations.push({
    type: "clipped",
    description: `beside C's hidden half ${underC.join(",")}, beside B (below the fold, ${b.y - scroller.bottom} px under the box) ${underB.join(",")}, open page ${open.join(",")}`,
  });
  expect(Math.abs(lum(underC) - lum(open))).toBeLessThan(4);
  expect(Math.abs(lum(underB) - lum(open))).toBeLessThan(4);
});

test("an element cut by a scroll box is square where it is cut", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  // A button like the card it is on, half out at the bottom: its round
  // corners were moved up to the cut, with the card's shade in them.
  await drawn(page, () =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "stage";
      stage.innerHTML = `<div data-depth="8" style="position:absolute;left:200px;top:200px;width:400px;height:200px;background:#fff;overflow:hidden">
        <div id="cut" data-depth="12" style="position:absolute;left:100px;top:120px;width:200px;height:160px;border-radius:60px;background:#fff"></div></div>`;
      const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
      penumbra.setLights([
        { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.05 },
      ]);
    }),
  );
  const cut = await box(page, "#cut");
  const card = cut.y + 80;
  const [corner, face] = await samplePixels(page, [
    [cut.right - 5, card - 6],
    [cut.cx, card - 30],
  ]);
  expect(Math.abs(lum(corner ?? []) - lum(face ?? []))).toBeLessThan(6);
});

test("what a card clips casts its shadow on the card only", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  // A high button at the lower edge of a card that clips: its shadow would
  // reach the page far under the card's own.
  const put = (overflow: string) =>
    drawn(page, () =>
      page.evaluate((overflow) => {
        const stage = document.querySelector<HTMLElement>(".stage");
        if (!stage) return;
        stage.className = "stage";
        stage.innerHTML = `<div id="clip" data-depth="6" style="position:absolute;left:200px;top:200px;width:300px;height:200px;background:#fff;overflow:${overflow}">
          <div id="b" data-depth="40" style="position:absolute;left:100px;top:80px;width:180px;height:60px;background:#fff"></div></div>`;
        const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
        penumbra.setLights([
          { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.05 },
        ]);
      }, overflow),
    );
  /** How much darker the page is beside the card, level with the button and not. */
  const beside = async () => {
    const [card, b] = [await box(page, "#clip"), await box(page, "#b")];
    const [at, off, on, face] = await samplePixels(page, [
      [card.right + 16, b.cy],
      [card.right + 16, card.y + 30],
      [b.right + 10, b.cy],
      [card.x + 30, card.y + 30],
    ]);
    return [lum(off ?? []) - lum(at ?? []), lum(face ?? []) - lum(on ?? [])];
  };
  await put("visible");
  expect((await beside())[0]).toBeGreaterThan(40);
  await put("hidden");
  const [outside, inside] = await beside();
  expect(Math.abs(outside ?? 99)).toBeLessThan(3);
  expect(inside).toBeGreaterThan(40); // on the card it is still there
});

test("a scroll box's content keeps its shadows when the box scrolls", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(600);
  const a = await box(page, "#card-a");
  const p: [number, number] = [a.right + 8, a.cy];
  const [before = [0, 0, 0]] = await samplePixels(page, [p]);
  // Scroll the box by 260 px: card A leaves, card B comes into view.
  await page.locator("#scroller").evaluate((el) => {
    el.scrollTop = 260;
  });
  await page.waitForTimeout(800);
  const b = await box(page, "#card-b");
  const [after = [0, 0, 0], besideB = [0, 0, 0]] = await samplePixels(page, [
    p,
    [b.right + 8, b.cy],
  ]);
  test.info().annotations.push({
    type: "inner scroll",
    description: `beside card A ${before.join(",")} → after scrolling ${after.join(",")}; beside card B now ${besideB.join(",")}`,
  });
  // Card A's shadow left with it, and card B (now in view) casts one.
  expect(lum(after) - lum(before)).toBeGreaterThan(20);
  expect(lum(after) - lum(besideB)).toBeGreaterThan(20);
});

test("fixed and sticky elements keep their shadows as the page scrolls", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(800);
  const header = await box(page, ".top");
  const sticky = await box(page, "#sticky");
  const [underHeader = [0, 0, 0], besideSticky = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(
    page,
    [
      [640, header.bottom + 4],
      [sticky.right + 6, sticky.cy],
      [sticky.right + 120, sticky.cy],
    ],
  );
  test.info().annotations.push({
    type: "fixed and sticky",
    description: `sticky at y ${Math.round(sticky.y)} after a 400 px scroll; under the header ${underHeader.join(",")}, beside the sticky note ${besideSticky.join(",")}, open ${open.join(",")}`,
  });
  expect(Math.round(sticky.y)).toBe(80);
  expect(lum(open) - lum(underHeader)).toBeGreaterThan(8);
  expect(lum(open) - lum(besideSticky)).toBeGreaterThan(20);
});

test("a fixed card inside a transformed box scrolls with it, shadow included", async ({ page }) => {
  await waitForScene(page, "/robust.html");
  await page.waitForTimeout(600);
  const start = await box(page, "#held-fixed");
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(800);
  const card = await box(page, "#held-fixed");
  // Beside the card where it is now, beside where it was (still 400 px
  // lower on screen if it were treated as viewport-fixed), and open page.
  const [beside = [0, 0, 0], left = [0, 0, 0], open = [0, 0, 0]] = await samplePixels(page, [
    [card.right + 6, card.cy],
    [card.right + 6, card.cy + 400],
    [card.right + 120, card.cy],
  ]);
  test.info().annotations.push({
    type: "fixed in a transform",
    description: `card y ${Math.round(start.y)} → ${Math.round(card.y)}; beside it ${beside.join(",")}, where it was ${left.join(",")}, open ${open.join(",")}`,
  });
  expect(Math.round(start.y - card.y)).toBe(400); // the browser scrolled it
  expect(lum(open) - lum(beside)).toBeGreaterThan(20);
  expect(Math.abs(lum(left) - lum(open))).toBeLessThan(4);
});

test("1200 lit elements: every one gets a slab and a shadow", async ({ page }) => {
  await waitForScene(page, "/robust.html?many=1200");
  await page.waitForTimeout(800);
  const stats = await page.evaluate(() =>
    (window as unknown as { penumbra: { stats(): { slabs: number } } }).penumbra.stats(),
  );
  const chip = await box(page, ".chip");
  const [beside = [0, 0, 0], top = [0, 0, 0]] = await samplePixels(page, [
    [chip.right + 3, chip.bottom + 2],
    [chip.cx, chip.cy],
  ]);
  test.info().annotations.push({
    type: "many",
    description: `slabs ${stats.slabs}; first chip ${top.join(",")}, its shadow corner ${beside.join(",")}`,
  });
  expect(stats.slabs).toBeGreaterThanOrEqual(1200);
  expect(lum(top) - lum(beside)).toBeGreaterThan(8);
});

// Roadmap 7.4: a change to one element rescans its subtree, not the page.
// getComputedStyle is counted (the rescan's cost: ~10 ms at 1,200 elements
// when every lit element is re-read).
test("a change to one of 1,200 elements rescans only its subtree", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { styleReads: number };
    w.styleReads = 0;
    const original = window.getComputedStyle.bind(window);
    window.getComputedStyle = (el: Element, pseudo?: string | null) => {
      w.styleReads++;
      return original(el, pseudo);
    };
  });
  await waitForScene(page, "/robust.html?many=1200");
  const slabs = () =>
    page.evaluate(
      () =>
        (window as unknown as { penumbra: { stats(): { slabs: number } } }).penumbra.stats().slabs,
    );
  const frames = () =>
    page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
        ),
    );
  await expect.poll(slabs).toBeGreaterThan(1200);
  // (After some loads a full reading waits for the next frame, on an idle page
  // the first change: that one isn't counted.)
  await page.evaluate(() => {
    const [first] = document.querySelectorAll<HTMLElement>(".chip");
    if (first) first.dataset.depth = "7";
  });
  await frames();
  const before = await slabs();
  const reads = () => page.evaluate(() => (window as unknown as { styleReads: number }).styleReads);

  // Raise one chip and add one: a few style reads, not 1,200.
  await page.evaluate(() => {
    (window as unknown as { styleReads: number }).styleReads = 0;
    const chips = document.querySelectorAll<HTMLElement>(".chip");
    const first = chips[0];
    if (first) first.dataset.depth = "12";
    const added = document.createElement("div");
    added.className = "chip";
    added.dataset.depth = "6";
    document.querySelector("#many")?.append(added);
  });
  await expect.poll(slabs).toBe(before + 1);
  await frames();
  const incremental = await reads();
  test.info().annotations.push({ type: "style reads", description: `one change: ${incremental}` });
  expect(incremental).toBeLessThan(60);

  // A new stylesheet still rescans everything: hiding the chips drops them.
  await page.evaluate(() => {
    const style = document.createElement("style");
    style.textContent = ".chip { display: none; }";
    document.head.append(style);
  });
  await expect.poll(slabs).toBeLessThan(50);
});

// A GPU device lost while the page runs (driver reset, GPU process crash),
// simulated by destroying the scene's device from outside: the scene must
// carry on with the CSS fallback, keeping its lights.
test("a lost GPU device falls back to CSS box-shadows, keeping the lights", async ({ page }) => {
  await waitForScene(page, "/fixture.html?theme=light");
  type Scene = {
    mode: string;
    gpu: { device: GPUDevice } | null;
    setLight(l: { angle: number }): void;
  };
  const scene = await page.evaluateHandle(
    () => (window as unknown as { penumbra: Scene }).penumbra,
  );
  expect(await scene.evaluate((s) => s.mode)).toBe("webgpu");
  await scene.evaluate((s) => s.setLight({ angle: 315 })); // shadows toward the top-left
  await scene.evaluate((s) => s.gpu?.device.destroy());
  await expect.poll(() => scene.evaluate((s) => s.mode), { timeout: 45_000 }).toBe("css");
  expect(await scene.evaluate((s) => s.gpu)).toBeNull();
  await expect(page.locator("canvas[data-penumbra-overlay]")).toHaveCount(0);
  const shadow = await page
    .locator(".card")
    .first()
    .evaluate((el) => getComputedStyle(el).boxShadow);
  test.info().annotations.push({ type: "after loss", description: shadow });
  expect(shadow).not.toBe("none");
  expect(shadow).toMatch(/-\d/); // the 315° sun survived: negative offsets
});

test("lights past 8 are dropped with one warning per scene", async ({ page }) => {
  const warnings: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "warning" && m.text().includes("dropped")) warnings.push(m.text());
  });
  await waitForScene(page, "/fixture.html?theme=light");
  const lamps = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ type: "point", x: 100 + 60 * i, y: 200 }));
  type Scene = { setLights(l: object[]): void };
  const scene = await page.evaluateHandle(
    () => (window as unknown as { penumbra: Scene }).penumbra,
  );
  await scene.evaluate((s, l) => s.setLights(l), lamps(10));
  await expect.poll(() => warnings.length, { timeout: 45_000 }).toBe(1);
  expect(warnings[0]).toContain("2 light(s) dropped: at most 8");
  // More changes, more frames: still one warning.
  await scene.evaluate((s, l) => s.setLights(l), lamps(11));
  await page.waitForTimeout(500);
  expect(warnings).toHaveLength(1);
});

// How menus and toasts often go: they fade, then turn hidden once they have.
test("an element that fades out and then turns hidden takes its shadow with it", async ({
  page,
}) => {
  await waitForScene(page, "/fixture.html?theme=light");
  const slabs = () =>
    page.evaluate(
      () =>
        (window as unknown as { penumbra: { stats(): { slabs: number } } }).penumbra.stats().slabs,
    );
  const before = await slabs();
  await page.evaluate(() => {
    document.head.insertAdjacentHTML(
      "beforeend",
      `<style>#menu { transition: opacity 0.2s, visibility 0s 0.2s }
        #menu.closed { opacity: 0; visibility: hidden }</style>`,
    );
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div id="menu" data-depth="20" style="position:absolute;left:20px;top:20px;width:80px;height:60px;background:#fff"></div>`,
    );
  });
  await expect.poll(slabs).toBe(before + 1);
  await page.evaluate(() => document.querySelector("#menu")?.classList.add("closed"));
  await expect.poll(slabs, { timeout: 10_000 }).toBe(before);
  // And back.
  await page.evaluate(() => document.querySelector("#menu")?.classList.remove("closed"));
  await expect.poll(slabs, { timeout: 10_000 }).toBe(before + 1);
});
