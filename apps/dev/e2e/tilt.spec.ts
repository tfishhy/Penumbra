import { expect, type Page, test } from "@playwright/test";
import { quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 56: elements turned in 3D, as cards are under a pointer.
test.use({ viewport: { width: 900, height: 600 } });

const put = (page: Page, html: string) =>
  page.evaluate((html) => {
    document.querySelector("#toolbar")?.remove();
    const style = document.createElement("style");
    style.textContent = `.box { position: absolute; top: 200px; width: 160px; height: 120px; background: #2b2832 }
      .box i { position: absolute; left: 100px; top: 60px; width: 40px; height: 40px; background: #2b2832 }`;
    document.head.append(style);
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = html;
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    // From the left.
    penumbra.setLights([
      { type: "directional", angle: 90, elevation: 40, strength: 0.6, softness: 0.2 },
    ]);
  }, html);
const lum = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("a face that leans to a light is brighter than one that turns away, and what is on it", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  const box = (x: number, turn: string) =>
    `<div class="box" data-depth="10" style="left:${x}px;${turn}"><i data-depth="4"></i></div>`;
  await put(
    page,
    box(40, "transform:perspective(900px) rotateY(-15deg)") +
      box(260, "") +
      box(480, "transform:perspective(900px) rotateY(15deg)") +
      // The same with the property of its own.
      box(700, "rotate:y 15deg"),
  );
  await page.waitForTimeout(300);
  await quiet(page);
  const xs = [40, 260, 480, 700];
  const faces = (
    await samplePixels(
      page,
      xs.map((x) => [x + 50, 230]),
    )
  ).map(lum);
  const on = (
    await samplePixels(
      page,
      xs.map((x) => [x + 118, 282]),
    )
  ).map(lum);
  for (const [to = 0, level = 0, away = 0, own = 0] of [faces, on]) {
    expect(to).toBeGreaterThan(level + 5);
    expect(away).toBeLessThan(level - 2);
    expect(Math.abs(own - away)).toBeLessThan(3);
  }
});

test("records turned under the pointer catch the lamp", async ({ page }) => {
  await waitForScene(page, "/tilt.html");
  const sleeve = page.locator(".records a").first();
  const r = await sleeve.boundingBox();
  if (!r) throw new Error("no sleeve");
  const face = async () => {
    await page.waitForTimeout(500);
    await quiet(page);
    return lum((await samplePixels(page, [[r.x + r.width / 2, r.y + r.height / 2]]))[0] ?? []);
  };
  const level = await face();
  // The lamp is up to the right of the first: its right side pressed down leans it there.
  await page.mouse.move(r.x + r.width - 8, r.y + 8);
  const to = await face();
  await page.mouse.move(r.x + 8, r.y + r.height - 8);
  const away = await face();
  expect(to).toBeGreaterThan(level + 1);
  expect(away).toBeLessThan(level - 1);
});

test("the light ends where a turned card does, corners too", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await put(
    page,
    `<div class="box" data-depth="1" style="left:300px;top:150px;width:300px;height:300px;transform:perspective(600px) rotateX(14deg) rotateY(-14deg)"></div>`,
  );
  await page.waitForTimeout(300);
  await quiet(page);
  // Where its corners are seen, and 4 px in and out of each from its middle.
  const at = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".box");
    if (!el) return [];
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return [
      [-150, -150],
      [150, -150],
      [150, 150],
      [-150, 150],
    ].map(([x, y]) => {
      const p = m.transformPoint({ x: x ?? 0, y: y ?? 0 });
      const [sx, sy] = [p.x / p.w, p.y / p.w];
      const k = 5 / Math.hypot(sx, sy);
      return {
        in: [450 + sx * (1 - k), 300 + sy * (1 - k)],
        out: [450 + sx * (1 + k), 300 + sy * (1 + k)],
      };
    });
  });
  const face = (await samplePixels(page, [[450, 300]])).map(lum)[0] ?? 0;
  const ground = (await samplePixels(page, [[100, 100]])).map(lum)[0] ?? 0;
  expect(face).toBeGreaterThan(ground + 15);
  const inner = await samplePixels(
    page,
    at.map((c) => c.in as [number, number]),
  );
  const outer = await samplePixels(
    page,
    at.map((c) => c.out as [number, number]),
  );
  for (const c of inner) expect(lum(c)).toBeGreaterThan((face + ground) / 2);
  for (const c of outer) expect(lum(c)).toBeLessThan((face + ground) / 2);
});

test("cards in a slanted row and in a scaled box are lit in their own shape", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await put(
    page,
    `<div style="position:absolute;left:100px;top:100px;width:300px;height:200px;transform:rotate(-20deg)">
       <div class="box" data-depth="14" style="left:0;top:0;width:300px;height:200px;background:#fff"></div></div>
     <div style="position:absolute;left:600px;top:200px;scale:0.5;transform-origin:0 0">
       <div class="box" data-depth="14" style="left:0;top:0;width:300px;height:200px;border-radius:60px;background:#fff"></div></div>`,
  );
  await page.waitForTimeout(300);
  await quiet(page);
  // Points just outside the turned card's right side (in shade), and in the
  // corner of its bounding box, which was taken for the card.
  const turned = (x: number, y: number): [number, number] => {
    const t = (-20 * Math.PI) / 180;
    return [250 + x * Math.cos(t) - y * Math.sin(t), 200 + x * Math.sin(t) + y * Math.cos(t)];
  };
  const [page0 = [0], side = [0], corner = [0], round = [0], small = [0]] = await samplePixels(
    page,
    [
      [850, 560],
      turned(156, 20),
      [250 + 165, 200 + 135],
      // The scaled one's corner: 30 px round on screen, not 60.
      [600 + 150 - 12, 200 + 12],
      [600 + 150 + 5, 250],
    ],
  );
  expect(lum(page0) - lum(side)).toBeGreaterThan(40);
  expect(Math.abs(lum(page0) - lum(corner))).toBeLessThan(30);
  expect(lum(round)).toBeGreaterThan(250); // the card's own white
  expect(lum(page0) - lum(small)).toBeGreaterThan(40);
});

test("the high side of a leaning card throws the longer shadow", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  const box = (x: number, turn: string) =>
    `<div class="box" data-depth="16" style="left:${x}px;background:#fff;transform:perspective(900px) ${turn}"><i data-depth="4" style="background:#fff"></i></div>`;
  await put(
    page,
    box(60, "rotateY(-12deg)") + box(350, "rotateY(0deg)") + box(640, "rotateY(12deg)"),
  );
  await page.waitForTimeout(300);
  await quiet(page);
  // The light is on the left: how far each shadow reaches past the right side.
  const reach = async (x: number, y: number, bare: [number, number], most = 90) => {
    const row = await samplePixels(page, [
      bare,
      ...Array.from({ length: most }, (_, i): [number, number] => [x + i, y]),
    ]);
    const [ground = 0, ...at] = row.map(lum);
    return at.filter((v) => ground - v > 25).length;
  };
  const page0: [number, number] = [450, 560];
  const [high, level, low] = [
    await reach(222, 230, page0),
    await reach(512, 230, page0),
    await reach(802, 230, page0),
  ];
  expect(level).toBeGreaterThan(10);
  expect(high).toBeGreaterThan(level * 1.6);
  expect(low).toBeLessThan(level * 0.4);
  // What is on them lies along them: its shadow is the same on all three.
  const on = [];
  for (const x of [60, 350, 640]) on.push(await reach(x + 141, 282, [x + 80, 220], 14));
  for (const n of on) expect(Math.abs(n - (on[1] ?? 0))).toBeLessThanOrEqual(3);
});

test("a card turned over is lit on the face that shows, and not on the other", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await put(
    page,
    `<style>.w { position:absolute; left:300px; top:200px; width:240px; height:160px; perspective:900px }
       .f { height:100%; transform-style:preserve-3d; position:relative; transform:rotateY(135deg) }
       .f > div { position:absolute; inset:0; backface-visibility:hidden; background:#ffd9a8 }
       .f > .k { transform:rotateY(180deg) }</style>
     <div class="w"><div class="f"><div data-depth="14"></div><div class="k" data-depth="14"></div></div></div>`,
  );
  await page.waitForTimeout(300);
  await quiet(page);
  // Its left side is the far one, some 15 px in from where the hidden face's
  // near side would be: there, the page.
  const [beyond = 0, far = 0, page0 = 0] = (
    await samplePixels(page, [
      [330, 208],
      [330, 192],
      [100, 500],
    ])
  ).map(lum);
  expect(Math.abs(beyond - far)).toBeLessThan(12);
  expect(page0 - beyond).toBeLessThan(25);
});

test("the menu turns over by its button, with the keyboard along", async ({ page }) => {
  await waitForScene(page, "/flip.html");
  await page.getByRole("button", { name: "See the wines" }).press("Enter");
  await expect(page.getByRole("button", { name: "Back to the food" })).toBeFocused();
  expect(
    await page.locator(".face").evaluateAll((all) => all.map((f) => f.matches("[inert]"))),
  ).toEqual([true, false]);
  await page.waitForTimeout(1200);
  await quiet(page);
  // The wines' red, lit; the food's face isn't drawn over it.
  const [c = [0, 0, 0]] = await samplePixels(page, [[450, 400]]);
  expect(c[0]).toBeGreaterThan(c[2] + 50);
});

test("a button far from the middle of a leaning card is lit where it is seen", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=dark&haze=0");
  await put(
    page,
    `<div class="box" data-depth="4" style="left:300px;top:100px;width:260px;height:380px;background:#17151a;transform:perspective(700px) rotateX(14deg) rotateY(-14deg)">
       <div data-depth="4" data-material="gloss" style="position:absolute;left:20px;right:20px;bottom:16px;height:44px;background:#fff"></div></div>`,
  );
  await page.waitForTimeout(300);
  await quiet(page);
  // Just inside its long sides, all along: as light as its middle. Where it was
  // taken to be, a strip of it lay in its own shadow.
  const at = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>(".box");
    if (!card) return [];
    const m = new DOMMatrix(getComputedStyle(card).transform);
    const xs = [-104, -80, -40, 0, 40, 80, 104];
    return [[0, 152], ...xs.map((x) => [x, 132.5]), ...xs.map((x) => [x, 171.5])].map(([x, y]) => {
      const p = m.transformPoint({ x: x ?? 0, y: y ?? 0 });
      return [430 + p.x / p.w, 290 + p.y / p.w];
    });
  });
  const [middle = 0, ...sides] = (await samplePixels(page, at as [number, number][])).map(lum);
  expect(middle).toBeGreaterThan(120);
  expect(Math.min(...sides)).toBeGreaterThan(middle - 22);
});
