import { expect, test } from "@playwright/test";
import { drawn, quiet, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap 103.2: what a list cuts off cast its shadow past it, on whatever is as
// high as the list: on a card beside it, and on the next list.
test("what is in a list casts no shadow on the card beside it", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section, b { position: absolute; left: 80px; width: 420px; background: #fff }
          section { top: 80px; height: 160px; overflow: auto }
          b { top: 243px; height: 120px }
          i { position: absolute; top: 110px; width: 90px; height: 90px; background: #fff }</style>
        <section data-depth="8">
          <i data-depth="14" style="left:40px"></i>
          <i data-depth="14" style="left:180px;rotate:8deg"></i>
          <div style="height:500px"></div></section>
        <b data-depth="8"></b>`;
    }),
  );
  await quiet(page);
  // On the card below the list, 5 px in: under each of the two, and beside them.
  const y = 248;
  const [cut, turned, beside, inside, list] = (
    await samplePixels(page, [
      [80 + 90, y],
      [80 + 230, y],
      [80 + 380, y],
      // In the list, the first one's shadow is there still.
      [80 + 134, 225],
      [80 + 380, 200],
    ])
  ).map(([r]) => r) as [number, number, number, number, number];
  test.info().annotations.push({
    type: "on the card below",
    description: `cut ${cut}, turned ${turned}, neither ${beside}; in the list ${inside} of ${list}`,
  });
  expect(Math.abs(cut - beside)).toBeLessThan(4);
  expect(Math.abs(turned - beside)).toBeLessThan(4);
  expect(list - inside).toBeGreaterThan(20);
});

// And where the list isn't lit itself: a card in there is cut to it, but one that
// is turned and a shape were lit to their full length, past it.
test("a turned card and a shape end where a list that isn't lit does", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section { position: absolute; left: 80px; top: 80px; width: 420px; height: 160px; overflow: auto }
          i { position: absolute; top: 110px; width: 90px; height: 90px; background: #fff }</style>
        <section>
          <i data-depth="14" style="left:40px;rotate:8deg"></i>
          <i data-depth="14" style="left:180px;clip-path:polygon(10% 0,90% 0,100% 100%,0 100%)"></i>
          <div style="height:500px"></div></section>`;
    }),
  );
  await quiet(page);
  const at = async () => {
    const px = await samplePixels(page, [
      [80 + 30, 284], // left of where the first one's lower end would be
      [80 + 85, 292],
      [80 + 225, 300],
      [600, 400],
    ]);
    return px.map(([r]) => r) as [number, number, number, number];
  };
  const [left, turned, shape, open] = await at();
  test.info().annotations.push({
    type: "past the list",
    description: `${left}, turned ${turned}, shape ${shape}; page ${open}`,
  });
  for (const v of [left, turned, shape]) expect(Math.abs(v - open)).toBeLessThan(3);
  // Scrolled to, they are whole, with their shadows.
  await drawn(page, () =>
    page.evaluate(() => {
      (document.querySelector("section") as HTMLElement).scrollTop = 80;
    }),
  );
  await quiet(page);
  const [below] = (await samplePixels(page, [[170, 214]])).map(([r]) => r) as [number];
  expect(open - below).toBeGreaterThan(15);
});

// Roadmap 103.3: of a circle with less than half of it left, the arc had a step
// where the box it was cut to had to be round in one corner only.
test("the last of a circle that a list cuts is as round as the circle", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section { position: absolute; left: 80px; top: 80px; width: 400px; height: 160px; overflow: auto }
          i { position: absolute; background: #fff; border-radius: 50%; width: 120px; height: 120px }</style>
        <section>
          <i data-depth="10" style="left:320px;top:20px"></i>
          <i data-depth="10" style="left:-85px;top:20px"></i>
          <div style="height:500px;width:900px"></div></section>`;
    }),
  );
  await quiet(page);
  // Along the arc of each, 3 px outside of it, from the side away from the sun:
  // (its centre is 460, or 55, and 160; what is seen is 400 to 480 and 80 to 115).
  const around = (cx: number, angles: number[]) =>
    angles.map((a) => {
      const t = (a * Math.PI) / 180;
      return [cx + 63 * Math.cos(t), 160 + 63 * Math.sin(t)] as [number, number];
    });
  const points = around(55, [60, 50, 40, 30]);
  const [open, ...arc] = (await samplePixels(page, [[300, 220], ...points])).map(([r]) => r) as [
    number,
    ...number[],
  ];
  test.info().annotations.push({ type: "along the arc", description: `${arc} on ${open}` });
  for (const v of arc) expect(open - v).toBeGreaterThan(20);
  // A row that is scrolled sideways keeps the shadows below it, and ends at its side.
  const [below, past] = (await samplePixels(page, around(460, [80]).concat([[486, 200]]))).map(
    ([r]) => r,
  ) as [number, number];
  expect(open - below).toBeGreaterThan(15);
  expect(Math.abs(open - past)).toBeLessThan(6);
});

// Roadmap 103.6: a card that a list cuts was lit as a smaller one that ends there: with a
// bright or dark edge along the cut, and a shadow that began some px beside it.
test("a card has no edge where a list cuts it", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section { position: absolute; left: 80px; top: 80px; width: 400px; height: 160px; overflow: auto; background: #ddd }
          i { position: absolute; top: 20px; width: 120px; height: 90px; background: #999 }</style>
        <section>
          <i data-depth="10" data-material="gloss" style="left:-50px"></i>
          <i data-depth="10" data-material="gloss" style="left:340px"></i>
          <div style="height:100px;width:900px"></div></section>`;
    }),
  );
  await quiet(page);
  const [left, face, right, atCut, along] = (
    await samplePixels(page, [
      [80.5, 145], // the last px before each cut
      [120, 145],
      [479.5, 145],
      [82, 80 + 110 + 5], // the first one's shadow below it, at the cut and further in
      [120, 80 + 110 + 5],
    ])
  ).map(([r]) => r) as [number, number, number, number, number];
  test.info().annotations.push({
    type: "at the cuts",
    description: `${left}, ${right}, face ${face}; shadow ${atCut}, ${along}`,
  });
  expect(Math.abs(left - face)).toBeLessThan(3);
  expect(Math.abs(right - face)).toBeLessThan(3);
  expect(Math.abs(atCut - along)).toBeLessThan(6);
});

// Roadmap 103.7: a `clip-path` cuts what is in the element as well, and only an
// `overflow` was looked at: the hidden part of a badge threw its shadow on the page.
test("what is on a card is cut with the card", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 } div, i { position: absolute; background: #fff }</style>
        <div data-depth="6" style="left:80px;top:80px;width:240px;height:200px;clip-path:polygon(0 0,100% 0,100% 50%,50% 100%,0 100%)">
          <i data-depth="8" style="left:150px;top:140px;width:80px;height:50px"></i></div>`;
    }),
  );
  await quiet(page);
  // Where the badge's hidden corner is, and its shadow beside it.
  const [corner, beside, open] = (
    await samplePixels(page, [
      [80 + 222, 80 + 182],
      [80 + 238, 80 + 190],
      [500, 400],
    ])
  ).map(([r]) => r) as [number, number, number];
  test.info().annotations.push({
    type: "past the cut",
    description: `${corner}, ${beside}; page ${open}`,
  });
  expect(open - corner).toBeLessThan(6);
  expect(open - beside).toBeLessThan(6);
});

// What a list hides of a card is in none of the lights: each has a loop of its own.
const hidden: [what: string, query: string, body: string][] = [
  [
    "a field cut into it leaves the list its shadow",
    "light=sun",
    `<section data-depth="24" style="background:#fff"><i data-depth="-6" style="left:60px;top:120px;width:200px;height:120px;background:#ccc"></i><div style="height:500px"></div></section>`,
  ],
  [
    "a card that glows",
    "light=sun",
    `<section><i data-depth="8" data-material="emissive" style="left:60px;top:140px;width:200px;height:120px;background:#ff8a1f"></i><div style="height:500px"></div></section>`,
  ],
];
for (const [what, query, body] of hidden)
  test(`hidden by a list: ${what}`, async ({ page }) => {
    await waitForScene(page, `/lab.html?${query}&theme=light&haze=0`);
    await drawn(page, () =>
      page.evaluate((body) => {
        document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 } i { position: absolute }
          section { position: absolute; left: 80px; top: 80px; width: 420px; height: 160px; overflow: auto }</style>${body}`;
      }, body),
    );
    await quiet(page);
    // Below the list: under the hidden part, its edges, and beside it.
    const y = 252;
    const [at, beside, middle] = await samplePixels(page, [
      [80 + 160, y],
      [80 + 360, y],
      [80 + 160, y + 50],
    ]);
    const [far] = await samplePixels(page, [[80 + 360, y + 50]]);
    test.info().annotations.push({
      type: "below the list",
      description: `${at} beside ${beside}; ${middle} beside ${far}`,
    });
    // (A glow may reach out of the list, and grows faint; the card itself may not.)
    if (what.includes("glows")) {
      expect(middle?.[2]).toBeGreaterThan((at?.[2] ?? 0) + 25);
      return;
    }
    for (const [a, b] of [
      [at, beside],
      [middle, far],
    ])
      expect(Math.abs((a?.[2] ?? 0) - (b?.[2] ?? 0))).toBeLessThan(8);
  });

// Roadmap 105.3: what a list shows was measured without the scale() it is under.
test("a list scaled by a transform lights all of what it shows", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  await drawn(page, () =>
    page.evaluate(() => {
      document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section { position: absolute; left: 80px; top: 80px; width: 210px; height: 120px;
            overflow: auto; transform-origin: 0 0 }
          i { position: absolute; left: 130px; top: 40px; width: 60px; height: 50px; background: #fff }</style>
        <section style="scale:2"><i data-depth="10"></i></section>
        <section style="left:600px;scale:0.5"><i data-depth="10"></i>
          <i data-depth="10" style="top:125px"></i><div style="height:300px"></div></section>`;
    }),
  );
  await quiet(page);
  const [under, beside, page0, hidden] = (
    await samplePixels(page, [
      [80 + 330, 80 + 183], // under the large one's lower edge
      [80 + 383, 80 + 140], // and right of it
      [80 + 60, 80 + 140],
      [600 + 95, 80 + 66], // under the small list, where its second one would be
    ])
  ).map(([r]) => r) as [number, number, number, number];
  test.info().annotations.push({
    type: "scaled",
    description: `${under}, ${beside}; page ${page0}, past the small list ${hidden}`,
  });
  expect(page0 - under).toBeGreaterThan(15);
  expect(page0 - beside).toBeGreaterThan(5);
  expect(Math.abs(page0 - hidden)).toBeLessThan(3);
});

// Roadmap 107.1: a row whose ends fade (a mask) had the shadows of what was gone there.
for (const [name, overflow] of [
  ["a row", "hidden"],
  ["a wrapper that clips nothing itself", "visible"], // 107.4
])
  test(`what the mask of ${name} fades away takes its shadow along`, async ({ page }) => {
    await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
    await drawn(page, () =>
      page.evaluate((overflow) => {
        document.body.innerHTML = `<style>body { margin: 0; background: #e8e8e8 }
          section { position: absolute; left: 100px; top: 100px; width: 800px; height: 120px; overflow: ${overflow};
            mask-image: linear-gradient(90deg, transparent, #000 40%, #000 60%, transparent) }
          i { position: absolute; top: 30px; width: 60px; height: 50px; background: #fff }</style>
        <section><i data-depth="10" style="left:0"></i><i data-depth="10" style="left:130px"></i>
          <i data-depth="10" style="left:370px"></i></section>`;
      }, overflow),
    );
    await quiet(page);
    const [gone, half, whole, page0] = (
      await samplePixels(page, [
        [100 + 30, 184], // under each one's lower edge
        [100 + 160, 184],
        [100 + 400, 184],
        [100 + 300, 184],
      ])
    ).map(([r]) => r) as [number, number, number, number];
    test.info().annotations.push({
      type: "shadows",
      description: `${page0 - gone}, ${page0 - half}, ${page0 - whole}`,
    });
    expect(page0 - whole).toBeGreaterThan(20);
    expect((page0 - gone) / (page0 - whole)).toBeLessThan(0.25);
    expect((page0 - half) / (page0 - whole)).toBeGreaterThan(0.3);
    expect((page0 - half) / (page0 - whole)).toBeLessThan(0.75);
  });
