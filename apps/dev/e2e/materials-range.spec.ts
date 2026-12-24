import { expect, test } from "@playwright/test";
import { drawn, type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// Roadmap Phase 3: materials, on the light lab's material strip
// (lab.html?materials=1, 1280×800). Tiles are 110×64, 16 px apart, in the
// order of MATERIAL_TILES in src/lab.ts: nine to a row from x 24, the first
// row at y 712 and each further row 80 px above it.

test.use({ viewport: { width: 1280, height: 800 } });

const luma = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const TILE = { w: 110, h: 64, y: 712, gap: 16, x0: 24, perRow: 9 };
/** Left edge of the i-th tile. */
const tileX = (i: number) => TILE.x0 + (i % TILE.perRow) * (TILE.w + TILE.gap);
/** Top edge of the i-th tile. */
const tileY = (i: number) => TILE.y - Math.floor(i / TILE.perRow) * (TILE.h + TILE.gap);

async function strip(
  page: import("@playwright/test").Page,
  query: string,
  points: [number, number][],
) {
  await waitForScene(page, `/lab.html?materials=1&haze=0&${query}`);
  await page.waitForTimeout(800);
  return samplePixels(page, points);
}

/**
 * How much brighter a tile is just inside its outline (2–6 px in, from its
 * top and left edges) than further in, at a blank spot clear of its label.
 */
function edgeLift(px: Rgb[]) {
  const [inside = [0, 0, 0], ...edge] = px;
  return edge.reduce((sum, c) => sum + luma(c), 0) / edge.length - luma(inside);
}
/** Like edgePoints, for the bottom and right edges (the far side from the sun). */
const farPoints = (i: number): [number, number][] => {
  const x = tileX(i) + TILE.w - 28;
  const y = tileY(i) + TILE.h - 20;
  return [
    [x, y],
    ...[2, 4, 6].map((d): [number, number] => [x, tileY(i) + TILE.h - 1 - d]),
    ...[2, 4, 6].map((d): [number, number] => [tileX(i) + TILE.w - 1 - d, y]),
  ];
};
const edgePoints = (i: number): [number, number][] => {
  const x = tileX(i) + 28;
  const y = tileY(i) + 20;
  return [
    [x, y],
    ...[2, 4, 6].map((d): [number, number] => [x, tileY(i) + d]),
    ...[2, 4, 6].map((d): [number, number] => [tileX(i) + d, y]),
  ];
};

test("paper: light scattered inside the sheet brightens it just inside its edges", async ({
  page,
}) => {
  for (const theme of ["light", "dark"]) {
    const px = await strip(page, `light=sun&theme=${theme}`, [...edgePoints(0), ...edgePoints(1)]);
    const matte = edgeLift(px.slice(0, 7));
    const paper = edgeLift(px.slice(7));
    test.info().annotations.push({
      type: `paper ${theme}`,
      description: `edge lift: matte ${matte.toFixed(1)}, paper ${paper.toFixed(1)}`,
    });
    expect(paper - matte).toBeGreaterThan(3);
  }
});

test("plastic: a lamp's highlight spreads broad and soft; gloss keeps it tight", async ({
  page,
}) => {
  // The lamp hangs 220 px up, just inside each tile's left edge; the
  // highlight's lift over the matte tile is read near the lamp and 90 px
  // away along the top of the tile (clear of the label).
  const lift = async (i: number) => {
    const y = TILE.y + 12;
    const at = (t: number): [number, number][] => [
      [tileX(t) + 10, y],
      [tileX(t) + 100, y],
    ];
    await waitForScene(page, "/lab.html?materials=1&haze=0&light=lamp");
    await page.mouse.click(tileX(i) + 10, y);
    await page.waitForTimeout(800);
    const [near = [0, 0, 0], far = [0, 0, 0]] = await samplePixels(page, at(i));
    await page.mouse.click(tileX(0) + 10, y);
    await page.waitForTimeout(800);
    const [mNear = [0, 0, 0], mFar = [0, 0, 0]] = await samplePixels(page, at(0));
    return { near: luma(near) - luma(mNear), far: luma(far) - luma(mFar) };
  };
  const gloss = await lift(2);
  const plastic = await lift(3);
  test.info().annotations.push({
    type: "plastic",
    description: `lift near/far: gloss ${gloss.near.toFixed(1)}/${gloss.far.toFixed(1)}, plastic ${plastic.near.toFixed(1)}/${plastic.far.toFixed(1)}`,
  });
  expect(plastic.far).toBeGreaterThan(gloss.far + 8);
  expect(plastic.far / Math.max(plastic.near, 1)).toBeGreaterThan(0.6);
});

test("chrome: a lamp shows as a small, sharp reflection; polished metal's is wider", async ({
  page,
}) => {
  // The lamp hangs over a blank spot near each tile's top left; the lift over
  // matte is read right under it and 24 px to the side.
  const lift = async (i: number) => {
    const y = TILE.y + 14;
    const at = (t: number): [number, number][] => [
      [tileX(t) + 18, y],
      [tileX(t) + 42, y],
    ];
    await waitForScene(page, "/lab.html?materials=1&haze=0&light=lamp");
    await page.mouse.click(tileX(i) + 18, y);
    await page.waitForTimeout(800);
    const [under = [0, 0, 0], side = [0, 0, 0]] = await samplePixels(page, at(i));
    await page.mouse.click(tileX(0) + 18, y);
    await page.waitForTimeout(800);
    const [mUnder = [0, 0, 0], mSide = [0, 0, 0]] = await samplePixels(page, at(0));
    return { under: luma(under) - luma(mUnder), side: luma(side) - luma(mSide) };
  };
  const metal = await lift(4);
  const chrome = await lift(6);
  test.info().annotations.push({
    type: "chrome",
    description: `lift under/side: metal ${metal.under.toFixed(1)}/${metal.side.toFixed(1)}, chrome ${chrome.under.toFixed(1)}/${chrome.side.toFixed(1)}`,
  });
  // A bright reflection right under the lamp...
  expect(chrome.under).toBeGreaterThan(metal.under + 15);
  // ...that is gone a short way off: sharp, not a broad sheen.
  expect(chrome.side).toBeLessThan(chrome.under * 0.4);
});

test("acrylic: its cut edges glow in its colour all around, even the side away from the sun", async ({
  page,
}) => {
  // Plain glass for comparison: same colour, same transmission. Edge lift is
  // read 2–6 px inside the top and left edges (the sun is at the top left, so
  // glass shades them) and the bottom and right ones (the far side).
  for (const theme of ["light", "dark"]) {
    const px = await strip(page, `light=sun&theme=${theme}`, [
      ...edgePoints(7),
      ...farPoints(7),
      ...edgePoints(8),
      ...farPoints(8),
    ]);
    const [glassNear, glassFar, acrylicNear, acrylicFar] = [0, 7, 14, 21].map((k) =>
      edgeLift(px.slice(k, k + 7)),
    ) as [number, number, number, number];
    test.info().annotations.push({
      type: `acrylic ${theme}`,
      description: `edge lift near/far: glass ${glassNear.toFixed(1)}/${glassFar.toFixed(1)}, acrylic ${acrylicNear.toFixed(1)}/${acrylicFar.toFixed(1)}`,
    });
    expect(acrylicNear - glassNear).toBeGreaterThan(6);
    expect(acrylicFar - glassFar).toBeGreaterThan(6);
  }
});

test("velvet: a sheen toward the silhouette on every side, lit or not", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    const px = await strip(page, `light=sun&theme=${theme}`, [
      ...edgePoints(0),
      ...farPoints(0),
      ...edgePoints(9),
      ...farPoints(9),
    ]);
    const [matteNear, matteFar, velvetNear, velvetFar] = [0, 7, 14, 21].map((k) =>
      edgeLift(px.slice(k, k + 7)),
    ) as [number, number, number, number];
    test.info().annotations.push({
      type: `velvet ${theme}`,
      description: `edge lift near/far: matte ${matteNear.toFixed(1)}/${matteFar.toFixed(1)}, velvet ${velvetNear.toFixed(1)}/${velvetFar.toFixed(1)}`,
    });
    expect(velvetNear - matteNear).toBeGreaterThan(4);
    expect(velvetFar - matteFar).toBeGreaterThan(6);
  }
});

test("iridescent: a lamp's highlight changes hue with the light's angle; plastic's doesn't", async ({
  page,
}) => {
  // The lamp hangs over each tile's top left corner; the highlight (colour
  // over matte's at the same spots) is read under it and 80 px along.
  const hues = async (i: number) => {
    const at = (t: number): [number, number][] => [
      [tileX(t) + 12, tileY(t) + 12],
      [tileX(t) + 92, tileY(t) + 12],
    ];
    await waitForScene(page, "/lab.html?materials=1&haze=0&light=lamp");
    await page.mouse.click(tileX(i) + 12, tileY(i) + 12);
    await page.waitForTimeout(800);
    const px = await samplePixels(page, at(i));
    await page.mouse.click(tileX(0) + 12, tileY(0) + 12);
    await page.waitForTimeout(800);
    const base = await samplePixels(page, at(0));
    // The lift's chroma, as a unit vector in (r − g, g − b).
    return px.map((c, k) => {
      const [r, g, b] = c.map((v, ch) => v - (base[k]?.[ch] ?? 0)) as Rgb;
      const x = r - g;
      const y = g - b;
      const len = Math.hypot(x, y) || 1;
      return [x / len, y / len, Math.hypot(x, y)] as const;
    });
  };
  // Angle (degrees) between the two spots' chroma directions.
  const shift = (h: (readonly [number, number, number])[]) => {
    const [a = [1, 0, 0], b = [1, 0, 0]] = h;
    return (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI;
  };
  const plastic = await hues(3);
  const iridescent = await hues(10);
  test.info().annotations.push({
    type: "iridescent",
    description: `hue shift: plastic ${shift(plastic).toFixed(0)}° (chroma ${plastic.map((h) => h[2].toFixed(0)).join("/")}), iridescent ${shift(iridescent).toFixed(0)}° (chroma ${iridescent.map((h) => h[2].toFixed(0)).join("/")})`,
  });
  expect(shift(iridescent)).toBeGreaterThan(60);
  expect(Math.min(...iridescent.map((h) => h[2]))).toBeGreaterThan(8);
});

test("translucent: a lighter shadow, and a glow in its colour from a low light", async ({
  page,
}) => {
  // The sun is at the top left: each tile's shadow falls in the 16 px gap to
  // its right. The glow is read on the top, clear of the label.
  const at = (i: number): [number, number][] => [
    [tileX(i) + TILE.w + 5, tileY(i) + 48],
    [tileX(i) + 28, tileY(i) + 20],
  ];
  for (const theme of ["light", "dark"]) {
    const px = await strip(page, `light=sun&theme=${theme}`, [...at(0), ...at(11)]);
    const [mShadow, mTop, tShadow, tTop] = px.map(luma) as [number, number, number, number];
    test.info().annotations.push({
      type: `translucent ${theme}`,
      description: `shadow: matte ${mShadow.toFixed(0)}, translucent ${tShadow.toFixed(0)}; top: matte ${mTop.toFixed(0)}, translucent ${tTop.toFixed(0)}`,
    });
    // On a dark page a shadow is near black either way (13 measured for both).
    if (theme === "light") expect(tShadow - mShadow).toBeGreaterThan(8);
    // The glow is capped so labels on it keep AA contrast (roadmap 7.3,
    // TRANSLUCENT_MAX): measured +5 light, +2 dark (+12 and +9 uncapped).
    expect(tTop - mTop).toBeGreaterThan(1);
  }
});

test("knobs: data-roughness gives matte a sharp highlight, data-transmission a lighter shadow", async ({
  page,
}) => {
  // Tile 12 is matte with data-roughness 0.2, tile 13 matte with
  // data-transmission 0.6. Roughness: the lamp over the tile's top left, as
  // for chrome. Transmission: the shadow in the gap right of the tile.
  const y = (i: number) => tileY(i) + 12;
  await waitForScene(page, "/lab.html?materials=1&haze=0&light=lamp");
  const lampAt = async (i: number) => {
    await page.mouse.click(tileX(i) + 18, y(i));
    await page.waitForTimeout(800);
    const [under = [0, 0, 0], side = [0, 0, 0]] = await samplePixels(page, [
      [tileX(i) + 18, y(i)],
      [tileX(i) + 58, y(i)],
    ]);
    return { under: luma(under), side: luma(side) };
  };
  const matte = await lampAt(0);
  const rough = await lampAt(12);
  const [mShadow = [0, 0, 0], tShadow = [0, 0, 0]] = await strip(page, "light=sun&theme=light", [
    [tileX(0) + TILE.w + 5, tileY(0) + 48],
    [tileX(13) + TILE.w + 5, tileY(13) + 48],
  ]);
  test.info().annotations.push({
    type: "knobs",
    description: `under/side: matte ${matte.under.toFixed(0)}/${matte.side.toFixed(0)}, roughness 0.2 ${rough.under.toFixed(0)}/${rough.side.toFixed(0)}; shadow: matte ${luma(mShadow).toFixed(0)}, transmission 0.6 ${luma(tShadow).toFixed(0)}`,
  });
  // A sharp highlight under the lamp that matte doesn't have.
  expect(rough.under - rough.side - (matte.under - matte.side)).toBeGreaterThan(15);
  expect(luma(tShadow) - luma(mShadow)).toBeGreaterThan(15);
});

test("caustics: glass focuses a lamp's light into a bright band just inside its shadow", async ({
  page,
}) => {
  // A clear glass plate 30 px above a grey floor, under a lamp straight above
  // its centre: the shadow is the plate scaled by 310/280, so its edge is
  // 11 px outside the plate's. A row of pixels runs out from the plate's
  // right edge across the shadow and its penumbra.
  await waitForScene(page, "/glow.html?bounce=0");
  await drawn(page, () =>
    page.evaluate(() => {
      for (const el of document.querySelectorAll("[data-depth]")) el.removeAttribute("data-depth");
      const add = (css: string, depth: string, material: string) => {
        const d = document.createElement("div");
        d.dataset.depth = depth;
        d.dataset.material = material;
        d.style.cssText = `position:absolute;${css}`;
        document.body.append(d);
      };
      add("left:340px;top:200px;width:600px;height:400px;background:#6b6f78", "2", "matte");
      add(
        "left:540px;top:340px;width:200px;height:120px;border-radius:12px;background:rgba(255,255,255,0.15)",
        "32",
        "glass",
      );
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
        { type: "point", x: 640, y: 400, height: 310, size: 10, strength: 0.6, intensity: 1.2 },
      ]);
    }),
  );
  const xs = Array.from({ length: 20 }, (_, i) => 742 + i);
  const px = await samplePixels(
    page,
    xs.map((x): [number, number] => [x, 400]),
  );
  const l = px.map(luma);
  // A bump: some pixel brighter than the pixels 3 px either side of it.
  let bump = 0;
  for (let i = 3; i < l.length - 3; i++) {
    bump = Math.max(bump, Math.min(l[i]! - l[i - 3]!, l[i]! - l[i + 3]!));
  }
  test.info().annotations.push({
    type: "caustic",
    description: `row ${l.map((v) => v.toFixed(0)).join(" ")}; bump ${bump.toFixed(1)}`,
  });
  expect(bump).toBeGreaterThan(4);
});

test("bloom: a lamp's reflection in chrome bleeds a halo onto the page beside it", async ({
  page,
}) => {
  // The lamp hangs just inside a tile's right edge; the page is read in the
  // gap 6 px past that edge, and above the tile. Matte has no highlight to
  // bloom, chrome a blinding one.
  const halo = async (i: number) => {
    await waitForScene(page, "/lab.html?materials=1&haze=0&light=lamp&theme=dark");
    const y = tileY(i) + 32;
    await page.mouse.click(tileX(i) + TILE.w - 8, y);
    await page.waitForTimeout(800);
    const px = await samplePixels(page, [
      [tileX(i) + TILE.w + 6, y],
      [tileX(i) + TILE.w - 8, tileY(i) - 8],
    ]);
    return px.reduce((sum, c) => sum + luma(c), 0) / px.length;
  };
  const matte = await halo(0);
  const chrome = await halo(6);
  test.info().annotations.push({
    type: "bloom",
    description: `page beside the tile: matte ${matte.toFixed(1)}, chrome ${chrome.toFixed(1)}`,
  });
  expect(chrome - matte).toBeGreaterThan(8);
});

test("light leaks: the gap between two close cards throws a thin line of light into their shadow", async ({
  page,
}) => {
  // Two cards 40 px up, 4 px apart (one above the other), under a lamp 200 px
  // up at their top left: their shadows are scaled 200/160 = 1.25 from the
  // lamp, so the gap (y 460–464) lands at y ≈ 512–518 in the shadow, past
  // the cards' right edge (x 744; the shadow reaches x ≈ 790).
  await waitForScene(page, "/glow.html?bounce=0&theme=light");
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("[data-depth]")) el.removeAttribute("data-depth");
    const add = (css: string) => {
      const d = document.createElement("div");
      d.dataset.depth = "40";
      d.style.cssText = `position:absolute;background:#e8e4dc;border-radius:6px;${css}`;
      document.body.append(d);
    };
    add("left:500px;top:300px;width:244px;height:160px");
    add("left:500px;top:464px;width:244px;height:60px");
    (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
      { type: "point", x: 560, y: 250, height: 200, size: 8, strength: 0.7 },
    ]);
  });
  await page.waitForTimeout(800);
  const ys = Array.from({ length: 31 }, (_, i) => 500 + i);
  const l = (
    await samplePixels(
      page,
      ys.map((y): [number, number] => [765, y]),
    )
  ).map(luma);
  const line = Math.max(...l.slice(8, 22));
  const shadow = Math.min(...l.slice(0, 6), ...l.slice(25));
  test.info().annotations.push({
    type: "leak",
    description: `column x 765, y 500–530: ${l.map((v) => v.toFixed(0)).join(" ")}`,
  });
  expect(line - shadow).toBeGreaterThan(30);
});

test("embossed text: glyph edges lit toward the light and shaded away, turning with it", async ({
  page,
}) => {
  // A solid block glyph (its ink fills its advance) on a grey card, with the
  // sun to its left (shadows fall right, angle 90) and then to its right.
  await waitForScene(page, "/glow.html?bounce=0&theme=light");
  await page.evaluate(() => {
    const card = document.createElement("div");
    card.dataset.depth = "8";
    card.style.cssText =
      "position:absolute;left:400px;top:300px;width:300px;height:160px;background:#9a9a9a;font:64px/1 monospace;color:#555;padding:40px";
    const t = document.createElement("span");
    t.id = "emboss";
    t.dataset.depthText = "";
    t.textContent = "█";
    card.append(t);
    document.body.append(card);
  });
  const edges = async (angle: number) => {
    await page.evaluate((angle) => {
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
        { type: "directional", angle, elevation: 50, strength: 0.4 },
        { type: "ambient" },
      ]);
    }, angle);
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById("emboss") as HTMLElement);
      const b = range.getBoundingClientRect();
      return { left: b.left, right: b.right, cy: (b.top + b.bottom) / 2 };
    });
    // The 3 px just outside each edge of the ink (the glyph's edges are
    // fractional, so single pixels straddle its anti-aliasing).
    const l = Math.floor(r.left);
    const rr = Math.ceil(r.right);
    const px = await samplePixels(
      page,
      [l - 3, l - 2, l - 1, rr, rr + 1, rr + 2].map((x): [number, number] => [x, r.cy]),
    );
    const mean = (a: Rgb[]) => a.reduce((sum, c) => sum + luma(c), 0) / a.length;
    return { left: mean(px.slice(0, 3)), right: mean(px.slice(3)) };
  };
  const fromLeft = await edges(90); // light at the left
  const fromRight = await edges(270);
  test.info().annotations.push({
    type: "emboss",
    description: `just outside the glyph (left/right): light from left ${fromLeft.left.toFixed(0)}/${fromLeft.right.toFixed(0)}, from right ${fromRight.left.toFixed(0)}/${fromRight.right.toFixed(0)}`,
  });
  // Measured: 160/139 and 128/172; without emboss both sides read the card.
  expect(fromLeft.left - fromLeft.right).toBeGreaterThan(12);
  expect(fromRight.right - fromRight.left).toBeGreaterThan(12);
});

test("hover and press: the shadow grows as an element rises on hover and shrinks as it is pressed", async ({
  page,
}) => {
  await waitForScene(page, "/glow.html?bounce=0&theme=light");
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("[data-depth]")) el.removeAttribute("data-depth");
    const b = document.createElement("button");
    b.id = "lift";
    b.dataset.depth = "4";
    b.dataset.depthHover = "24";
    b.dataset.depthPress = "1";
    b.style.cssText =
      "position:absolute;left:500px;top:300px;width:200px;height:80px;border:0;border-radius:12px;background:#f4f1ea";
    document.body.append(b);
    (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
      { type: "directional", angle: 160, elevation: 45, softness: 0.05, strength: 0.6 },
    ]);
  });
  // Below the button's bottom edge, where a taller element's shadow reaches.
  const spot: [number, number] = [610, 392];
  const read = async () => {
    await page.waitForTimeout(600); // the ease settles in ~200 ms
    return luma((await samplePixels(page, [spot]))[0] ?? [0, 0, 0]);
  };
  await page.mouse.move(100, 100);
  const rest = await read();
  await page.mouse.move(600, 340);
  const hover = await read();
  await page.mouse.down();
  const press = await read();
  await page.mouse.up();
  const back = await read();
  test.info().annotations.push({
    type: "lift",
    description: `luma 12 px below the button: rest ${rest.toFixed(0)}, hover ${hover.toFixed(0)}, press ${press.toFixed(0)}, released ${back.toFixed(0)}`,
  });
  expect(rest - hover).toBeGreaterThan(25); // risen: its shadow reaches further
  expect(press - hover).toBeGreaterThan(25); // pressed: the shadow pulls in
  expect(Math.abs(back - hover)).toBeLessThan(6); // released while hovered: up again
});

test("parallax: with perspective, a card's shadow depends on where it is on screen", async ({
  page,
}) => {
  // Two identical cards, one near the top of the viewport and one near the
  // bottom, under a sun whose shadows fall straight down. A plain sun gives
  // both the same shadow; with parallax the light is a finite height over
  // the screen's centre, so the low card's shadow reaches further down.
  await waitForScene(page, "/glow.html?bounce=0&theme=light");
  await page.evaluate(() => {
    for (const el of document.querySelectorAll("[data-depth]")) el.removeAttribute("data-depth");
    for (const top of [90, 600]) {
      const d = document.createElement("div");
      d.dataset.depth = "24";
      d.style.cssText = `position:absolute;left:540px;top:${top}px;width:200px;height:80px;border-radius:10px;background:#f4f1ea`;
      document.body.append(d);
    }
  });
  const below = async (parallax: number) => {
    await page.evaluate((parallax) => {
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
        { type: "directional", angle: 180, elevation: 60, softness: 0.05, strength: 0.6, parallax },
      ]);
    }, parallax);
    await page.waitForTimeout(600);
    // 9 px below each card's bottom edge.
    const [high = [0, 0, 0], low = [0, 0, 0]] = await samplePixels(page, [
      [640, 179],
      [640, 689],
    ]);
    return { high: luma(high), low: luma(low) };
  };
  const flat = await below(0);
  const deep = await below(0.6);
  test.info().annotations.push({
    type: "parallax",
    description: `9 px below the top/bottom card: plain sun ${flat.high.toFixed(0)}/${flat.low.toFixed(0)}, parallax 0.6 ${deep.high.toFixed(0)}/${deep.low.toFixed(0)}`,
  });
  expect(Math.abs(flat.high - flat.low)).toBeLessThan(4);
  expect(deep.high - deep.low).toBeGreaterThan(20);
});

test("velvet's sheen is a bright rim without WebGPU too", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0&renderer=css");
  await page.evaluate(() => {
    document.documentElement.style.cssText = "";
    document.body.innerHTML = `<style>body { margin: 0; background: #f2efe9 }</style>
      <div data-depth="10" data-material="velvet" style="position:absolute;left:60px;top:200px;width:200px;height:130px;background:#7a1f2e"></div>`;
    const { penumbra } = window as unknown as { penumbra: { setLights(l: object[]): void } };
    const at = { x: 450, y: 100, height: 260, size: 30, radius: 0 };
    penumbra.setLights([{ type: "point", ...at, strength: 0.4, intensity: 1.2, color: "#fff" }]);
  });
  await page.waitForTimeout(1200);
  const [rim, in6, face] = (
    await samplePixels(page, [
      [61, 265],
      [66, 265],
      [160, 265],
    ])
  ).map((p) => p[0] ?? 0);
  test.info().annotations.push({
    type: "1 px in, 6 px in, its middle",
    description: [rim, in6, face].join(" | "),
  });
  // With WebGPU 218, 121 and 115. (It was 147, 122 and 116: wide, and faint.)
  expect(rim).toBeGreaterThan(175);
  expect(in6).toBeLessThan((face ?? 0) + 15);
  // By night light is added after the face is dimmed: 207 with WebGPU. (It was 61, under the night.)
  await page.evaluate(() => {
    document.body.style.background = "#15171c";
    (window as unknown as { penumbra: { setNight(n: number): void } }).penumbra.setNight(1);
  });
  await page.waitForTimeout(900);
  const [night] = (await samplePixels(page, [[61, 265]])).map((p) => p[0] ?? 0);
  test.info().annotations.push({ type: "1 px in, by night", description: `${night}` });
  expect(night).toBeGreaterThan(135);
});
