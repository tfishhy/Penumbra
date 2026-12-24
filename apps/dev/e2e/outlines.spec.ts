import { expect, type Page, test } from "@playwright/test";
import { box, drawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 85: the outlines CSS gives a box (clip-path, corner-shape,
// elliptical corners) are what is lit and what casts the shadow.
test.use({ viewport: { width: 1000, height: 820 } });

const light = (rgb: number[] | undefined) => (rgb ?? []).reduce((a, b) => a + b, 0) / 3;
const at = async (page: Page, points: [number, number][]) =>
  (await samplePixels(page, points)).map(light) as [number, number, number, number];

test("a shadow follows the outline CSS cuts", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await quiet(page);
  const open = 212; // the page, where nothing shades it
  const badge = await box(page, "#badge");
  const tag = await box(page, "#tag");
  const oval = await box(page, "#oval");
  const chamfer = await box(page, "#chamfer");
  const ticket = await box(page, "#ticket");
  const [beside, corner, tip, end] = await at(page, [
    [badge.cx + 40, badge.bottom - 6], // under the slanted side: in its shadow
    [badge.right + 4, badge.bottom + 4], // the box's corner, which isn't there
    [tag.x + 4, tag.bottom + 4],
    [oval.right + 3, oval.bottom + 3],
  ]);
  expect(beside).toBeLessThan(open - 60);
  expect(corner).toBeGreaterThan(open - 12);
  expect(tip).toBeGreaterThan(open - 12);
  expect(end).toBeGreaterThan(open - 12);
  // Lit right into its own corners, where the page is in the corner's shade.
  const [face, cut, paper, scooped] = await at(page, [
    [chamfer.right - 20, chamfer.bottom - 12],
    [chamfer.right - 5, chamfer.bottom - 5],
    [ticket.right - 34, ticket.bottom - 4],
    [ticket.right - 10, ticket.bottom - 10],
  ]);
  expect(face).toBeGreaterThan(248);
  expect(cut).toBeLessThan(open - 60);
  expect(paper).toBeGreaterThan(230);
  expect(scooped).toBeLessThan(open - 60);
});

test("the light goes with a clip-path that changes", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await quiet(page);
  const b = await box(page, "#badge");
  const under: [number, number][] = [[b.cx + 40, b.bottom - 6]];
  expect((await at(page, under))[0]).toBeLessThan(150);
  await drawn(page, () =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>("#badge");
      if (el) el.style.clipPath = "circle(30%)";
    }),
  );
  expect((await at(page, under))[0]).toBeGreaterThan(195);
});

test("a wide halo round a shape is smooth", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await quiet(page);
  // Along the shoulder of the blob, on the side away from the shadow: how
  // much the slope changes from one px to the next. Read straight from the
  // coarse texels it changes at each one's edge (2.3; now 0.7).
  const b = await box(page, "#blob");
  const row = await at(
    page,
    Array.from({ length: 60 }, (_, i): [number, number] => [b.x - 6 + i, b.y + 52 - i]),
  );
  const bends = row.slice(8).map((v, i) => Math.abs(v - 2 * (row[i + 4] ?? 0) + (row[i] ?? 0)) / 4);
  expect(Math.max(...bends)).toBeLessThan(1.3);
});

test("text over two lines is two pieces, not the box round both", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await quiet(page);
  const [first, second] = await page.evaluate(() =>
    [...(document.querySelector("#mark")?.getClientRects() ?? [])].map((r) => ({
      right: r.right,
      left: r.left,
      bottom: r.bottom,
      width: r.width,
    })),
  );
  if (!first || !second) throw new Error("the mark is on one line");
  const [shaded, below, beside] = await at(page, [
    [first.left + first.width / 2, first.bottom + 3],
    [second.left + second.width / 2, second.bottom + 3],
    [first.right - 60, second.bottom + 3], // under the box round both lines
  ]);
  expect(shaded).toBeLessThan(150);
  expect(below).toBeLessThan(150);
  expect(beside).toBeGreaterThan(205);
});

test("what fills a rounded card's corner is as round as the card", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await drawn(page, () =>
    page.evaluate(() => {
      const main = document.querySelector("main");
      if (!main) return;
      main.style.display = "block";
      main.innerHTML = `
        <div id="card" data-depth="14" style="width:240px;height:200px;border-radius:40px;background:#fff;overflow:hidden">
          <div data-depth="2" style="height:90px;background:#6a8caf"></div></div>
        <div id="small" data-depth="14" style="width:240px;height:200px;margin-top:60px;border-radius:8px;background:#fff;overflow:hidden">
          <div data-depth="12" style="width:80px;height:80px;border-radius:50%;background:#6a8caf"></div></div>`;
    }),
  );
  const card = await box(page, "#card");
  const small = await box(page, "#small");
  const [corner, face] = await at(page, [
    [card.right - 5, card.y + 5], // outside the card's round corner: its shade
    [small.x + 74, small.y + 74], // outside the disc, in its shadow on the card
  ]);
  expect(corner).toBeLessThan(195); // the open page is 212
  expect(face).toBeLessThan(225); // the card is white
});

test("a mask of gradients cuts the shadow too", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await quiet(page);
  // Down the stamp's right edge, in the holes: page in the stamp's shade,
  // which was as bright as the open page where the stamp counted as a box.
  const b = await box(page, "#stamp");
  const holes = await at(
    page,
    Array.from({ length: 8 }, (_, i): [number, number] => [b.right - 1.5, b.y + 24 + 12 * i]),
  );
  for (const hole of holes) expect(hole).toBeLessThan(185);
});

test("an emissive shape glows from its outline", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await drawn(page, () =>
    page.evaluate(() => {
      const badge = document.querySelector<HTMLElement>("#badge");
      if (!badge) return;
      document.querySelector("main")?.replaceChildren(badge);
      for (const light of document.querySelectorAll("penumbra-light")) light.remove();
      badge.style.background = "#ff5a8a";
      badge.dataset.material = "emissive";
    }),
  );
  const b = await box(page, "#badge");
  // How pink the page is beside its flat right side, and at the corner of the
  // box it is cut from, 21 px off.
  const [side = 0, corner = 0] = (
    await samplePixels(page, [
      [b.x + b.width * 0.93 + 5, b.cy],
      [b.right - 3, b.y + 3],
    ])
  ).map(([r, g]) => r - g);
  expect(side).toBeGreaterThan(40);
  expect(corner).toBeLessThan(side * 0.7);
});

test("a cut shape has a bright rim towards the light, as a box has", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await quiet(page);
  // The tag's upper side, and its face below it.
  const t = await box(page, "#tag");
  const rims = await at(page, [
    [t.cx, t.y + 0.5],
    [t.cx, t.y + 12],
    [t.cx, t.bottom - 0.5],
  ]);
  expect(rims[0]).toBeGreaterThan(rims[1] + 3);
  expect(rims[2]).toBeLessThan(rims[1] - 3);
});

test("a fieldset stands from its border down, not from the top of its legend", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await drawn(page, () =>
    page.evaluate(() => {
      const main = document.querySelector("main");
      if (main)
        main.innerHTML = `<fieldset id="set" data-depth="14" style="width:260px;height:160px;margin:0;border:2px solid #99a;background:#fff">
          <legend style="font-size:30px;line-height:40px">Seats</legend></fieldset>`;
    }),
  );
  const f = await box(page, "#set");
  // Beside its upper right corner: above the border nothing casts a shadow.
  const [above, beside] = await at(page, [
    [f.right + 5, f.y + 18],
    [f.right + 5, f.y + 90],
  ]);
  expect(above).toBeGreaterThan(beside + 60);
});

test("a shape of paper glows at its edge and not all over", async ({ page }) => {
  await waitForScene(page, "/outlines.html");
  await drawn(page, () =>
    page.evaluate(() => {
      const stamp = document.querySelector<HTMLElement>("#stamp");
      if (stamp) stamp.dataset.material = "paper";
    }),
  );
  const s = await box(page, "#stamp");
  const [ink = []] = await samplePixels(page, [[s.cx, s.y + 32]]);
  // Its blue is rgb(58, 110, 165): the glow of an edge would pale it.
  expect(ink[0]).toBeLessThan(80);
});

test.describe("without WebGPU", () => {
  const shade = "[data-penumbra-cutout]";
  const under = async (page: Page) => {
    const b = await box(page, "#badge");
    return at(page, [
      [b.cx + 40, b.bottom - 6],
      [b.right + 4, b.bottom + 4],
      [b.cx + 30, b.cy],
    ]);
  };

  test("what CSS cuts has a shadow of its shape too, and keeps its face", async ({ page }) => {
    await waitForScene(page, "/outlines.html?renderer=css");
    await expect(page.locator(shade)).toHaveCount(3); // the tag, the badge, the stamp
    const [beside, corner, face] = await under(page);
    // (The page has two suns, and each fills the shadow of the other: 150 with WebGPU.)
    expect(beside).toBeLessThan(158);
    expect(corner).toBeGreaterThan(200); // the open page is 212
    const own = light([47, 93, 80]);
    expect(Math.abs(face - own)).toBeLessThan(3);
    // Nothing of it can be clicked, and it goes with the scene.
    const b = await box(page, "#badge");
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest("svg") === null,
      [b.cx + 40, b.bottom - 6],
    );
    expect(hit).toBe(true);
    await page.evaluate(() =>
      (window as unknown as { penumbra: { destroy(): void } }).penumbra.destroy(),
    );
    await expect(page.locator(shade)).toHaveCount(0);
  });

  test("it goes with the element in a scroll box, and ends where the box does", async ({
    page,
  }) => {
    await waitForScene(page, "/outlines.html?renderer=css");
    await page.evaluate(() => {
      const badge = document.querySelector<HTMLElement>("#badge");
      const scroller = document.createElement("div");
      scroller.id = "scroller";
      scroller.style.cssText = "height:240px;width:400px;overflow:auto;padding:20px";
      const tall = document.createElement("div");
      tall.style.height = "700px";
      if (badge) tall.append(badge);
      scroller.append(tall);
      document.querySelector("main")?.replaceChildren(scroller);
    });
    await expect(page.locator(shade)).toHaveCount(1);
    await expect.poll(async () => (await under(page))[0]).toBeLessThan(158);
    // Up by 90: its shadow is there, and none above the box.
    await page.evaluate(() => document.querySelector("#scroller")?.scrollTo(0, 90));
    await expect.poll(async () => (await under(page))[0]).toBeLessThan(158);
    const s = await box(page, "#scroller");
    const b = await box(page, "#badge");
    const [above] = await at(page, [[b.x + 10, s.y - 3]]);
    expect(above).toBeGreaterThan(200);
  });

  test("it goes with the element while a transition moves it", async ({ page }) => {
    await waitForScene(page, "/outlines.html?renderer=css");
    await expect(page.locator(shade)).toHaveCount(3);
    // How far each one's middle is from its element's, at every frame.
    const off = await page.evaluate(async () => {
      const badge = document.querySelector<HTMLElement>("#badge");
      if (!badge) return [];
      const middle = (el: Element) => {
        const r = el.getBoundingClientRect();
        return r.left + r.width / 2;
      };
      const near = [...document.querySelectorAll("[data-penumbra-cutout]")].sort(
        (a, b) => Math.abs(middle(a) - middle(badge)) - Math.abs(middle(b) - middle(badge)),
      )[0];
      badge.style.transition = "translate 600ms linear";
      badge.style.translate = "120px 0";
      const out: number[] = [];
      for (const t0 = performance.now(); performance.now() - t0 < 800; ) {
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        if (near) out.push(Math.abs(middle(near) - middle(badge)));
      }
      return out;
    });
    expect(off.length).toBeGreaterThan(5);
    // A frame behind at most (it is placed in the page's own frame).
    expect(off.sort((a, b) => a - b)[Math.floor(off.length * 0.8)]).toBeLessThan(12);
    expect(off[0]).toBeLessThan(1);
  });

  test("it is as large as the element under CSS zoom", async ({ page }) => {
    await waitForScene(page, "/outlines.html?renderer=css");
    await page.evaluate(() => {
      const badge = document.querySelector<HTMLElement>("#badge");
      if (!badge) return;
      badge.style.zoom = "1.5";
      document.querySelector("main")?.replaceChildren(badge);
    });
    await expect(page.locator(shade)).toHaveCount(1);
    // Its shadow is beside it, and none of it on its face.
    await expect(async () => {
      const b = await box(page, "#badge");
      const [beside, face] = await at(page, [
        [b.cx + 60, b.bottom - 27],
        [b.cx + 52, b.cy + 40],
      ]);
      expect(beside).toBeLessThan(158);
      expect(Math.abs(face - light([47, 93, 80]))).toBeLessThan(3);
    }).toPass({ timeout: 15_000 });
  });
});

test("a card CSS slants is lit in its slanted shape, and so is its shadow", async ({ page }) => {
  // It was lit as a turned one: a plate that isn't there stuck out behind it.
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await page.evaluate(() => {
    document.querySelector("#toolbar")?.remove();
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    stage.className = "";
    stage.innerHTML = `<div data-depth="20" style="position:absolute;left:300px;top:200px;width:240px;height:160px;
      background:#fff;transform:skewX(-20deg)"></div>`;
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    penumbra.setLights([
      { type: "directional", angle: 90, elevation: 45, strength: 0.7, softness: 0.1 },
    ]);
  });
  // Its right side runs from (569, 200) down to (511, 360), and the sun throws
  // its shadow 20 px to the right of that.
  const read = async () => {
    const [bare = [], ...px] = await samplePixels(page, [
      [700, 280],
      [579, 210], // beside the upper end: in the shadow
      [526, 350], // beside the lower end: in the shadow
      [560, 350], // in its bounding box, but past the shadow
      [290, 210], // the same at the upper left: bare page
    ]);
    return px.map((c) => (bare[1] ?? 0) - (c[1] ?? 0));
  };
  await expect.poll(async () => (await read())[1], { timeout: 30_000 }).toBeGreaterThan(40);
  await quiet(page);
  const [upper, lower, past, corner] = await read();
  expect(upper).toBeGreaterThan(40);
  expect(lower).toBeGreaterThan(40);
  expect(past).toBeLessThan(6);
  expect(Math.abs(corner ?? 0)).toBeLessThan(6);
});

test("a card that goes on in the next column is a card in each, with the page between", async ({
  page,
}) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      const stage = document.querySelector<HTMLElement>(".stage");
      if (!stage) return;
      stage.className = "";
      stage.innerHTML = `<div style="position:absolute;left:100px;top:240px;width:640px;height:200px;columns:2;column-gap:80px;column-fill:auto"><div id="long" data-depth="12" style="height:360px;border-radius:20px;background:#fff"></div></div>`;
    }),
  );
  await quiet(page);
  const pieces = await page.evaluate(() =>
    [...(document.querySelector("#long") as HTMLElement).getClientRects()].map((r) => [
      r.right,
      r.bottom,
    ]),
  );
  expect(pieces).toHaveLength(2);
  const [right = 0, bottom = 0] = pieces[0] ?? [];
  const [shade, between, face, open] = await at(page, [
    [right + 5, bottom - 40], // the first piece's shadow, in the gap
    [right + 70, bottom - 40], // the page, past it
    [right - 40, bottom - 40],
    [40, bottom - 40],
  ]);
  test.info().annotations.push({ type: "gap", description: `${shade} ${between} ${face} ${open}` });
  expect(shade).toBeLessThan(open - 20);
  expect(Math.abs(between - open)).toBeLessThan(8);
  expect(face).toBeGreaterThan(open);
});

// Roadmap 102.1: a corner larger than half a side was lit as one of half of it,
// and one beside a cut as a sharp one: white wedges beside every half circle, and
// beside a round avatar at the edge of its list.
test("a half circle, and a circle a list cuts, are lit in their own shape", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 } div { position: absolute }</style>
        <div data-depth="10" style="left:80px;top:80px;width:160px;height:80px;background:#fff;border-radius:999px 999px 0 0"></div>
        <div style="left:320px;top:40px;width:200px;height:140px;overflow:auto;background:#fff">
          <div data-depth="10" style="left:40px;top:62px;width:80px;height:80px;background:#fff;border-radius:50%"></div>
          <div style="height:400px"></div></div>`;
    }),
  );
  await quiet(page);
  // `out` px outside of a circle, at `angle` below the horizontal (the sun is up
  // on the left).
  const at = (cx: number, cy: number, r: number, angle: number, out: number) => {
    const a = (angle * Math.PI) / 180;
    return [cx + (r + out) * Math.cos(a), cy + (r + out) * Math.sin(a)] as [number, number];
  };
  const [half, halfTop, page0, round, cut, list] = (
    await samplePixels(page, [
      at(160, 160, 80, -20, 4),
      at(160, 160, 80, -40, 4),
      [60, 300],
      at(400, 142, 40, 20, 4),
      at(400, 142, 40, 55, 4), // near the cut, 2 px above the circle's lowest point
      [490, 60],
    ])
  ).map(([r]) => r) as [number, number, number, number, number, number];
  test.info().annotations.push({
    type: "shade",
    description: `half circle ${half} ${halfTop} on ${page0}; cut circle ${round} ${cut} on ${list}`,
  });
  expect(page0 - half).toBeGreaterThan(25);
  expect(page0 - halfTop).toBeGreaterThan(15);
  expect(list - round).toBeGreaterThan(25);
  expect(list - cut).toBeGreaterThan(25);
});

// Roadmap 102.4: a shape and a turned card can't be cut to a box, and were kept
// whole at the edge of their list: past it they lit the page like a card there,
// and took the list's own shadow away.
test("a turned card and a shape end where their list does", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section { position: absolute; left: 80px; top: 80px; width: 420px; height: 160px; overflow: auto; background: #fff }
          i { position: absolute; width: 90px; height: 90px; background: #fff }</style>
        <section data-depth="8">
          <i data-depth="8" style="left:40px;top:110px;rotate:8deg"></i>
          <i data-depth="8" style="left:180px;top:110px;clip-path:polygon(10% 0,90% 0,100% 100%,0 100%)"></i>
          <div style="height:500px"></div></section>`;
    }),
  );
  await quiet(page);
  // The list's shadow on the page, 4 px below it: under each, and beside them.
  const y = 80 + 160 + 4;
  const [turned, shape, plain, open] = (
    await samplePixels(page, [
      [80 + 85, y],
      [80 + 225, y],
      [80 + 350, y],
      [600, 400],
    ])
  ).map(([r]) => r) as [number, number, number, number];
  test.info().annotations.push({
    type: "below the list",
    description: `turned ${turned}, shape ${shape}, neither ${plain}; page ${open}`,
  });
  expect(open - plain).toBeGreaterThan(25);
  expect(Math.abs(turned - plain)).toBeLessThan(8);
  expect(Math.abs(shape - plain)).toBeLessThan(8);
});
