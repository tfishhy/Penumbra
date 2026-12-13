import { expect, test } from "@playwright/test";
import { box, framesDrawn, samplePixels, waitForFrames, waitForScene } from "./pixels.ts";

// Phase 1 of docs/LIGHTING_ROADMAP.md: realism of shadows and light.

test.use({ deviceScaleFactor: 2 });

test("soft shadows at medium quality match high: no half-res banding", async ({ page }) => {
  // A patch of the Tall card's soft sun shadow on the page, every device px.
  const read = async (quality: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=light&haze=0&quality=${quality}`);
    const tall = await box(page, ".tall");
    const points: [number, number][] = [];
    for (let y = tall.bottom + 6; y < tall.bottom + 36; y += 3) {
      for (let x = tall.x + 66; x < tall.x + 266; x += 0.5) points.push([x, y]);
    }
    return (await samplePixels(page, points)).map((c) => c[0] + c[1] + c[2]);
  };
  const medium = await read("medium");
  const high = await read("high");
  let worst = 0;
  for (let i = 0; i < medium.length; i++) {
    worst = Math.max(worst, Math.abs((medium[i] ?? 0) - (high[i] ?? 0)));
  }
  // Summed over 3 channels: the dithers' ±1 per channel, plus a little.
  expect(worst).toBeLessThanOrEqual(9);
});

test("contact shadows are darkest at the edge and fade within a few px for low elements", async ({
  page,
}) => {
  await waitForScene(page, "/showcase.html?theme=light");
  await page.evaluate(() =>
    (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
      { type: "ambient" },
    ]),
  );
  const chip = await box(page, ".chip");
  const ds = [0.5, 1, 2, 3, 4, 6, 12];
  await expect(async () => {
    const px = await samplePixels(
      page,
      ds.map((d) => [chip.cx, chip.bottom + d] as [number, number]),
    );
    const red = px.map((c) => c[0]);
    // Darkest at the edge, never darker further out, gone by 12 px.
    for (let i = 1; i < red.length; i++) {
      expect(red[i] ?? 0).toBeGreaterThanOrEqual((red[i - 1] ?? 0) - 1);
    }
    expect((red.at(-1) ?? 0) - (red[0] ?? 0), JSON.stringify(red)).toBeGreaterThan(15);
  }).toPass({ timeout: 45_000 }); // slow under a busy software rasteriser
});

test("emitters cast no shadow: their light fills where it would fall", async ({ page }) => {
  // Bounce off, so only shadows are left: the page right beside the glowing
  // button (on its left; a tall wall's sky shadow lies below it) is as
  // bright as the page further out.
  await waitForScene(page, "/glow.html?bounce=0");
  const g = await box(page, "#glow");
  const [beside, open] = await samplePixels(page, [
    [g.x - 3, g.cy],
    [g.x - 60, g.cy],
  ]);
  const sum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
  expect(Math.abs(sum(beside) - sum(open)), `${beside} vs ${open}`).toBeLessThanOrEqual(6);
});

test("overlapping shadows don't pile up: six stacked cards barely darker than one", async ({
  page,
}) => {
  const darkest = async (n: number) => {
    await waitForScene(page, "/glow.html?bounce=0");
    await page.evaluate((n) => {
      for (let i = 0; i < n; i++) {
        const d = document.createElement("div");
        d.dataset.depth = String(20 + i * 6);
        d.style.cssText = `position:absolute;left:${400 + i * 18}px;top:${380 + i * 10}px;width:200px;height:120px;background:#fff;border-radius:12px`;
        document.body.append(d);
      }
    }, n);
    await page.waitForTimeout(1500);
    const points: [number, number][] = [];
    for (let y = 330; y < 700; y += 4) for (let x = 350; x < 870; x += 4) points.push([x, y]);
    const px = await samplePixels(page, points);
    return Math.min(...px.map((c) => (c[0] + c[1] + c[2]) / 3));
  };
  const one = await darkest(1);
  const six = await darkest(6);
  // A point blocked by many slabs is still blocked once per light (their
  // visibilities multiply, not their darkening). Six cards also stand higher
  // and add sky shadow, so a little darker, but nowhere near black.
  expect(six, `one ${one}, six ${six}`).toBeGreaterThan(one * 0.8);
});

test("rotated elements cast shadows of their real shape, not their bounding box", async ({
  page,
}) => {
  await waitForScene(page, "/glow.html?bounce=0");
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.id = "diamond";
    d.dataset.depth = "24";
    d.style.cssText =
      "position:absolute;left:500px;top:420px;width:120px;height:120px;background:#fff;border-radius:6px;transform:rotate(45deg)";
    document.body.append(d);
    (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
      { type: "ambient" },
    ]);
  });
  // The square's centre, and the midpoint of its lower-right edge: half its
  // side (60 px) out along the 45° diagonal.
  const cx = 560;
  const cy = 480;
  const edge = 60 * Math.SQRT1_2;
  const out = (d: number): [number, number] => [
    cx + edge + d * Math.SQRT1_2,
    cy + edge + d * Math.SQRT1_2,
  ];
  await expect(async () => {
    // 4 px outside the edge (inside the bounding box), and the open page.
    const [near, open] = await samplePixels(page, [out(4), [cx + 200, cy - 150]]);
    const sum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
    // A contact shadow right outside the rotated edge: had the slab been its
    // bounding box, this point would count as the card's own (unshadowed) top.
    expect(sum(open) - sum(near), `${near} vs ${open}`).toBeGreaterThan(30);
  }).toPass({ timeout: 45_000 });
});

test("per-corner radii shape the outline and the shadow", async ({ page }) => {
  await waitForScene(page, "/glow.html?bounce=0");
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.dataset.depth = "24";
    // Square corners except a big round bottom-left one.
    d.style.cssText =
      "position:absolute;left:500px;top:400px;width:200px;height:140px;background:#fff;border-radius:0 0 0 70px";
    document.body.append(d);
    (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
      { type: "ambient" },
    ]);
  });
  await expect(async () => {
    // Inside the box, outside the rounded corner (its circle is centred at
    // (570, 470) with radius 70: this point is 84 px from it); and the open page.
    const [corner, open] = await samplePixels(page, [
      [510, 530],
      [900, 300],
    ]);
    const sum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
    expect(sum(open) - sum(corner), `${corner} vs ${open}`).toBeGreaterThan(30);
  }).toPass({ timeout: 45_000 });
});

// On the main thread and in worker mode (roadmap 7.1: the worker gets the
// shapes as bitmaps).
for (const [where, query] of [
  ["", ""],
  [" (worker)", "&worker"],
] as const)
  test(`data-depth-shape="alpha" icons cast the shadow of their shape${where}`, async ({
    page,
  }) => {
    await waitForScene(page, `/glow.html?bounce=0${query}`);
    // A circle icon (an inline SVG) in a 120 px box, with and without the
    // opt-in, side by side.
    await page.evaluate(() => {
      const ns = "http://www.w3.org/2000/svg";
      for (const [left, alpha] of [
        [300, false],
        [700, true],
      ] as const) {
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", "0 0 120 120");
        svg.setAttribute("width", "120");
        svg.setAttribute("height", "120");
        svg.dataset.depth = "24";
        if (alpha) svg.dataset.depthShape = "alpha";
        svg.style.cssText = `position:absolute;left:${left}px;top:380px`;
        const c = document.createElementNS(ns, "circle");
        for (const [k, v] of [
          ["cx", "60"],
          ["cy", "60"],
          ["r", "60"],
          ["fill", "#4060ff"],
        ] as const) {
          c.setAttribute(k, v);
        }
        svg.append(c);
        document.body.append(svg);
      }
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
        { type: "ambient" },
      ]);
    });
    const sum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
    await expect(async () => {
      // 4 px out from each box's top-left corner: right beside a box's
      // contact shadow, but ~29 px from the circle. And the open page.
      const [boxed, shaped, open, rim] = await samplePixels(page, [
        [296, 376],
        [696, 376],
        [520, 470],
        // 4 px outside the circle, straight below it: still in its contact shadow.
        [760, 504],
      ]);
      // Measured (summed RGB): boxed 671, shaped 694, open page 716, rim 657.
      // The corner beside the circle keeps some of its soft occlusion (a
      // 24 px-high caster shades a wide area), but half the box's.
      expect(sum(shaped) - sum(boxed), `${shaped} vs ${boxed}`).toBeGreaterThan(15);
      expect(sum(open) - sum(rim), `${rim} vs open ${open}`).toBeGreaterThan(30);
      // The shape is rasterised asynchronously (and in worker mode sent with
      // a later frame): under a full parallel run that took over 10 s.
    }).toPass({ timeout: 30_000 });
  });

test("dark pages show height as lift: higher surfaces come out lighter", async ({ page }) => {
  // Four lab loads and four screenshots: 47–60 s on a slow container
  // (measured in Phase 22, before and after it), so 60 s was the edge.
  test.setTimeout(120_000);
  // The lab's own sun and sky, with the sky's lift left to the theme or
  // switched off; the same empty spot on the Tall (48 px) and Low (14 px)
  // cards each time.
  const lifts = async (theme: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=${theme}&haze=0`);
    const tall = await box(page, ".tall");
    const low = await box(page, ".card:not(.tall)");
    const spots: [number, number][] = [
      [tall.right - 24, tall.bottom - 14],
      [low.right - 24, low.bottom - 12],
    ];
    const set = (lift: number | undefined) =>
      page.evaluate((lift) => {
        (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
          { type: "directional", angle: 135, elevation: 35, softness: 0.3, strength: 0.6 },
          { type: "ambient", strength: 0.35, ...(lift === undefined ? {} : { lift }) },
        ]);
      }, lift);
    const sum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
    const read = async () => (await samplePixels(page, spots)).map(sum);
    await set(0);
    await page.waitForTimeout(300);
    const flat = await read();
    await set(undefined);
    await page.waitForTimeout(300);
    const lifted = await read();
    return [0, 1].map((i) => (lifted[i] ?? 0) - (flat[i] ?? 0));
  };
  const [darkTall = 0, darkLow = 0] = await lifts("dark");
  // Measured at DPR 2 (summed RGB): Tall +76, Low +47.
  expect(darkLow).toBeGreaterThan(15);
  expect(darkTall).toBeGreaterThan(darkLow + 6);
  // Light pages keep their colours: no lift by default.
  const [lightTall = 0, lightLow = 0] = await lifts("light");
  expect(Math.abs(lightTall)).toBeLessThanOrEqual(3);
  expect(Math.abs(lightLow)).toBeLessThanOrEqual(3);
});

test("a coloured lamp tints the ground it lights, not its shadows", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=lamp&theme=light&haze=0");
  const tall = await box(page, ".tall");
  // Open ground the lamp reaches, and a spot deep in the Tall card's shadow
  // (the lamp is to its lower right, so the shadow falls up and left).
  const spots: [number, number][] = [
    [tall.right + 120, tall.y - 40],
    [tall.x - 40, tall.y - 20],
  ];
  const lamp = { x: tall.right + 120, y: tall.bottom + 60 };
  const warmth = async (color: string) => {
    await page.evaluate(
      ([color, lamp]) => {
        (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
          { type: "point", ...lamp, height: 220, size: 40, radius: 1100, strength: 0.7, color },
          { type: "ambient", strength: 0.25 },
        ]);
      },
      [color, lamp] as const,
    );
    await page.waitForTimeout(300);
    return (await samplePixels(page, spots)).map((c) => c[0] - c[2]); // red minus blue
  };
  const white = await warmth("#ffffff");
  const warm = await warmth("#ff9a3c");
  const [litShift = 0, shadowShift = 0] = [0, 1].map((i) => (warm[i] ?? 0) - (white[i] ?? 0));
  // Measured (red − blue, DPR 2): lit ground 11 → 39, shadow 7 → 7.
  expect(litShift).toBeGreaterThan(20);
  expect(shadowShift).toBeLessThan(litShift / 2);
});

test("shadows take the theme's cool shadow colour; black gives grey ones", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  const tall = await box(page, ".tall");
  // Deep in the Tall card's sun shadow (down and right of it), and open page.
  const spots: [number, number][] = [
    [tall.right - 30, tall.bottom + 25],
    [tall.right + 220, tall.bottom + 300],
  ];
  const coolness = async (shadowColor?: string) => {
    await page.evaluate((shadowColor) => {
      const own = shadowColor ? { shadowColor } : {};
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
        { type: "directional", angle: 135, elevation: 35, softness: 0.3, strength: 0.6, ...own },
        { type: "ambient", strength: 0.25, ...own },
      ]);
    }, shadowColor);
    await page.waitForTimeout(300);
    return (await samplePixels(page, spots)).map((c) => c[2] - c[0]); // blue minus red
  };
  const grey = await coolness("#000000");
  const themed = await coolness(); // the light theme's default
  // Measured in the lab at DPR 1 (blue − red): shadow −7 → +10.
  expect((themed[0] ?? 0) - (grey[0] ?? 0)).toBeGreaterThan(10);
  expect(Math.abs((themed[1] ?? 0) - (grey[1] ?? 0))).toBeLessThanOrEqual(1);
});

test("several lights fill each other's shadows and never compound to black", async ({ page }) => {
  await waitForScene(page, "/lab.html?light=sun&theme=light&haze=0");
  const tall = await box(page, ".tall");
  // A spot in the Tall card's shadow from a sun casting to the lower right.
  const spot: [number, number] = [tall.right - 30, tall.bottom + 25];
  const sun = (angle: number) => ({
    type: "directional",
    angle,
    elevation: 35,
    softness: 0.3,
    strength: 0.5,
    shadowColor: "#000000",
  });
  // Each level is sampled once the change is drawn (25.4: a fixed 300 ms
  // wait sampled a stale frame under load and the test hit its limit).
  test.setTimeout(120_000);
  const level = async (lights: unknown[]) => {
    const since = await framesDrawn(page);
    await page.evaluate((lights) => {
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights(
        lights,
      );
    }, lights);
    await waitForFrames(page, since);
    const [c] = await samplePixels(page, [spot]);
    return c ? c[0] + c[1] + c[2] : 0;
  };
  const page0 = await level([]);
  const alone = await level([sun(135)]); // shadowed by the only light
  const filled = await level([sun(135), sun(315)]); // a second sun reaches it
  const both = await level([sun(135), sun(135), sun(135)]); // three blocked lights
  // Alone: half the page (strength 0.5). Filled: 1 − 1/3 of it. Three
  // blocked: 1/4 of it, where multiplying would have given 1/8.
  expect(filled, `${page0} ${alone} ${filled} ${both}`).toBeGreaterThan(alone + 0.1 * page0);
  expect(both, `${page0} ${alone} ${filled} ${both}`).toBeGreaterThan(page0 * 0.18);
});

test("rim highlights have the same width and brightness in CSS px at every DPR", async ({
  browser,
}) => {
  // Three contexts up to DPR 3: 47–54 s on a slow container (Phase 22).
  test.setTimeout(120_000);
  // The dark gloss card's lit (left) edge: total extra brightness across
  // the rim, per CSS px, compared with the card's flat face.
  const rimAt = async (dpr: number) => {
    const context = await browser.newContext({ deviceScaleFactor: dpr });
    const page = await context.newPage();
    await waitForScene(page, "/showcase.html?theme=dark");
    const card = await box(page, "#lit .tile[data-material='gloss']");
    const y = card.y + card.height * 0.6;
    const step = 1 / dpr; // one device px
    const points: [number, number][] = [];
    for (let x = card.x - 1; x < card.x + 5; x += step) points.push([x + step / 2, y]);
    const face = (await samplePixels(page, [[card.x + 20, y]]))[0] ?? [0, 0, 0];
    const levels = await samplePixels(page, points);
    await context.close();
    const lum = (c: [number, number, number]) => (c[0] + c[1] + c[2]) / 3;
    // Inside the card only (the page outside is darker than the face).
    let mass = 0;
    levels.forEach((c, i) => {
      const x = (points[i] as [number, number])[0];
      if (x > card.x) mass += Math.max(lum(c) - lum(face), 0) * step;
    });
    return mass;
  };
  const masses = [await rimAt(1), await rimAt(2), await rimAt(3)];
  const [m1 = 0, m2 = 0, m3 = 0] = masses;
  expect(m1, masses.join(" ")).toBeGreaterThan(20);
  // Measured 39 / 44 / 42. Within 30% of each other (a 1.5 px bevel is
  // one pixel at DPR 1).
  expect(Math.max(m1, m2, m3) / Math.min(m1, m2, m3), masses.join(" ")).toBeLessThan(1.3);
});

test("rims lose their highlight in another element's shadow, partly in its penumbra", async ({
  page,
}) => {
  await waitForScene(page, "/glow.html?bounce=0");
  // A dark gloss card (highlights show best on dark), its lit left rim, and
  // a tall occluder up and to the left whose sun shadow can cover that rim.
  await page.evaluate(() => {
    const add = (css: string, depth: string, id: string) => {
      const d = document.createElement("div");
      d.id = id;
      d.dataset.depth = depth;
      d.dataset.material = "gloss";
      d.style.cssText = `position:absolute;${css}`;
      document.body.append(d);
    };
    add("left:400px;top:300px;width:220px;height:160px;background:#1d1d1f", "12", "card");
    add("left:250px;top:200px;width:120px;height:200px;background:#1d1d1f", "80", "occluder");
  });
  const rim = async (softness: number, occluded: boolean) => {
    await page.evaluate(
      ([softness, occluded]) => {
        const o = document.getElementById("occluder");
        if (o) o.style.display = occluded ? "" : "none";
        (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
          { type: "directional", angle: 135, elevation: 35, softness, strength: 0.5, intensity: 1 },
        ]);
      },
      [softness, occluded] as const,
    );
    await page.waitForTimeout(400);
    // The rim's first px inside the card, and the card's face, at y = 360
    // (inside the occluder's shadow: it falls ~97 px down-right of it).
    const [edge, face] = await samplePixels(page, [
      [400.5, 360],
      [430, 360],
    ]);
    const lum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
    return lum(edge) - lum(face);
  };
  const lit = await rim(0.05, false);
  const hard = await rim(0.05, true); // deep in a sharp shadow
  const soft = await rim(0.6, true); // a wide penumbra across the rim
  // Measured: lit 96, sharp shadow 9 (gloss's Fresnel, which reflects the
  // surroundings, not the sun), wide penumbra 19.
  expect(lit).toBeGreaterThan(40);
  expect(hard).toBeLessThan(lit * 0.15);
  expect(soft).toBeGreaterThan(hard);
  expect(soft).toBeLessThan(lit);
});

test("glass: the edge away from the light glows (refraction), the inside edge is shaded", async ({
  page,
}) => {
  await waitForScene(page, "/glow.html?bounce=0");
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.id = "pane";
    d.dataset.depth = "20";
    d.dataset.material = "glass";
    d.style.cssText =
      "position:absolute;left:500px;top:300px;width:240px;height:180px;border-radius:12px;background:#202024";
    document.body.append(d);
  });
  // A frame reads the pane; its glass shaders then compile in the background.
  await page.waitForTimeout(400);
  await page.evaluate(() =>
    (window as unknown as { penumbra: { settled(): Promise<void> } }).penumbra.settled(),
  );
  // Each change of lights can need other shaders: wait until they're drawn.
  const set = (lights: unknown[]) =>
    page.evaluate(async (lights) => {
      const scene = (
        window as unknown as {
          penumbra: { setLights(l: unknown[]): void; settled(): Promise<void> };
        }
      ).penumbra;
      scene.setLights(lights);
      // A frame can turn on more (what it reads and packs): settle a few.
      for (let i = 0; i < 3; i++) {
        await new Promise(requestAnimationFrame);
        await scene.settled();
      }
    }, lights);
  const sum = (c: [number, number, number] | undefined) => (c ? c[0] + c[1] + c[2] : 0);
  // 4 px inside the right edge (past the 2 px bevel: no rim light there).
  const inside: [number, number] = [736, 390];
  const sun = (angle: number) => ({ type: "directional", angle, elevation: 35, intensity: 1 });
  await set([sun(135)]); // light from the upper left: the right edge faces away
  await page.waitForTimeout(400);
  const away = sum((await samplePixels(page, [inside]))[0]);
  await set([sun(315)]); // light from the lower right: the right edge faces it
  await page.waitForTimeout(400);
  const toward = sum((await samplePixels(page, [inside]))[0]);
  // Inner shade: on a light pane under sky light only, 3 px inside vs the middle.
  await page.evaluate(() => {
    const d = document.getElementById("pane");
    if (d) d.style.background = "#ffffff";
  });
  await set([{ type: "ambient", strength: 0 }]);
  await page.waitForTimeout(400);
  const [edge, middle] = await samplePixels(page, [
    [503, 390],
    [620, 390],
  ]);
  // Measured: away 129 vs toward 97; inner edge 741 vs middle 765.
  expect(away - toward).toBeGreaterThan(12);
  expect(sum(middle) - sum(edge)).toBeGreaterThan(12);
});

test("text in a coloured glass shadow keeps its contrast, on dark pages too", async ({ page }) => {
  const contrastIn = async (theme: string) => {
    await waitForScene(page, `/lab.html?light=sun&theme=${theme}&haze=0`);
    const g = await box(page, ".glass.red");
    const color = theme === "dark" ? "#e8e8ee" : "#1a1a22";
    await page.evaluate(
      ([x, y, color]) => {
        const t = document.createElement("p");
        t.textContent = "■■■■";
        t.style.cssText = `position:absolute;left:${x}px;top:${y}px;margin:0;font:40px/1 system-ui;color:${color}`;
        document.body.append(t);
      },
      [g.right - 30, g.bottom + 6, color] as const,
    );
    await page.waitForTimeout(500);
    // A solid glyph (the text's own colour) and the pool beside it.
    const [ink, pool] = await samplePixels(page, [
      [g.right - 8, g.bottom + 26],
      [g.right - 40, g.bottom + 26],
    ]);
    const lin = (v: number) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const lum = (c: [number, number, number] | undefined) =>
      c ? 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]) : 0;
    const [lo, hi] = [lum(ink), lum(pool)].sort((a, b) => a - b) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  const dark = await contrastIn("dark");
  const light = await contrastIn("light");
  // Measured: dark 7.6 (4.8 before 1.15), light 5.75.
  expect(dark).toBeGreaterThan(7);
  expect(light).toBeGreaterThan(4.5);
});

test("brushed metal stretches a lamp's glint along the brushing", async ({ page }) => {
  await waitForScene(page, "/glow.html?bounce=0");
  const spread = async (material: string) => {
    await page.evaluate((material) => {
      document.getElementById("plate")?.remove();
      const d = document.createElement("div");
      d.id = "plate";
      d.dataset.depth = "16";
      d.dataset.material = material;
      d.style.cssText =
        "position:absolute;left:500px;top:280px;width:300px;height:200px;border-radius:14px;background:#6b6f78";
      document.body.append(d);
      (window as unknown as { penumbra: { setLights(l: unknown[]): void } }).penumbra.setLights([
        { type: "point", x: 650, y: 380, height: 140, size: 20, strength: 0.3, intensity: 1.2 },
      ]);
    }, material);
    await page.waitForTimeout(500);
    // Under the lamp, and 70 px to the side and 70 px down from it. Rows of
    // 9 px are averaged, past the brushing lines.
    const row = (x: number, y: number): [number, number][] =>
      Array.from({ length: 9 }, (_, i) => [x, y - 4 + i] as [number, number]);
    const px = await samplePixels(page, [...row(650, 380), ...row(720, 380), ...row(650, 450)]);
    const mean = (from: number) =>
      px.slice(from, from + 9).reduce((s, c) => s + c[0] + c[1] + c[2], 0) / 9;
    const centre = mean(0);
    // How much of the centre's brightness is left along x versus along y.
    return { alongX: mean(9) / centre, alongY: mean(18) / centre };
  };
  const metal = await spread("metal");
  const brushed = await spread("brushed");
  // Measured: metal 0.923 / 0.924; brushed 0.995 / 0.893.
  // Polished: a round glint. Brushed: it reaches further along x than y.
  expect(Math.abs(metal.alongX - metal.alongY)).toBeLessThan(0.05);
  expect(brushed.alongX - brushed.alongY).toBeGreaterThan(0.05);
});

test("metal mirrors a nearby glow more strongly than matte, gloss in between", async ({ page }) => {
  await waitForScene(page, "/glow.html");
  const near = await box(page, "#near");
  const glow = await box(page, "#glow");
  // On the near card, on its side facing the glowing button.
  const spot: [number, number] =
    near.x > glow.right ? [near.x + 12, near.cy] : [near.right - 12, near.cy];
  const warmth = async (material: string) => {
    await page.evaluate((material) => {
      const el = document.getElementById("near");
      if (el) el.dataset.material = material;
    }, material);
    let c: [number, number, number] = [0, 0, 0];
    // The glow's chunk loads on first use: wait until it shows.
    await expect(async () => {
      c = (await samplePixels(page, [spot]))[0] ?? [0, 0, 0];
      expect(c[0] - c[2]).toBeGreaterThan(5);
    }).toPass({ timeout: 20_000 });
    return c[0] - c[2]; // the orange glow: red minus blue
  };
  const matte = await warmth("matte");
  const gloss = await warmth("gloss");
  const metal = await warmth("metal");
  test.info().annotations.push({
    type: "reflection",
    description: `red − blue: matte ${matte}, gloss ${gloss}, metal ${metal}`,
  });
  // Measured (red − blue): matte 33, metal 56.
  expect(metal).toBeGreaterThan(matte * 1.3);
  // Roadmap 4.2: gloss reflects the glow too, between matte and metal.
  expect(gloss).toBeGreaterThan(matte * 1.12);
  expect(gloss).toBeLessThan(metal);
});
