import { beforeAll, describe, expect, it } from "vitest";
import { holesIn, partsBy } from "./css-parts.ts";
import {
  anchorRule,
  CSS_DAY_ADD,
  CSS_NIGHT_DARK,
  cornerRadius,
  cssReflection,
  cssShadow,
  EDGE_LIGHT,
  edgeLight,
  fallbackStylesheet,
  filledBy,
  glassShade,
  INNER,
  inkShadow,
  type LampBox,
  lampShadow,
  loadBeams,
  nightLayer,
  poolLayer,
  skyLift,
  turnBack,
  turnOf,
} from "./css-renderer.ts";
import { CSS_TINT_GAIN, CSS_TINT_MAX, sharesOf, tintLayer as tintFor } from "./css-tint.ts";
import { tintCuts as cutsFor } from "./css-tint-cuts.ts";
import { type Light, resolveLight, shadowStep } from "./light.ts";
import { tubeShape } from "./long-lights.ts";
import { MATERIALS } from "./material.ts";
import { combineShadows, lampPool, POOL_SHARE, pointShadow } from "./shadow.ts";
import { stretchedShadow } from "./stretched.ts";

const tintCuts = (...of: Parameters<typeof cutsFor> extends [unknown, ...infer R] ? R : never) =>
  cutsFor(INNER, ...of);

const tintLayer = (...of: Parameters<typeof tintFor> extends [unknown, ...infer R] ? R : never) =>
  tintFor(INNER, ...of);

/** The material's share of the edge in a rule. */
const RIM = "var(--penumbra-rim, 0.58)";
const sun = resolveLight({
  type: "directional",
  angle: 135,
  elevation: 40,
  softness: 0.5,
  strength: 0.4,
});
const sky = resolveLight({ type: "ambient", spread: 1, strength: 0.2 });

// (The shadows of tubes, panels and bars come with it.)
beforeAll(loadBeams);

describe("cssShadow", () => {
  it("offsets and blurs like the engine's directional shadow", () => {
    const [sx, sy] = shadowStep(sun as Extract<Light, { type: "directional" }>);
    // Offset = gap × shadowStep; CSS blur radius = 2σ, σ = gap × softness.
    const expected = `${Math.round(sx * 8 * 10) / 10}px ${Math.round(sy * 8 * 10) / 10}px 8px rgb(0 0 0 / 0.4)`;
    expect(cssShadow(8, 1, [sun])).toBe(`${expected}, ${edgeLight(sx, sy, 0.4, undefined, RIM)}`);
  });

  it("shades what is cut in from its walls, and lights the far one", () => {
    const [sx, sy] = shadowStep(sun as Extract<Light, { type: "directional" }>);
    const px = (v: number) => `${Math.round(v * 80) / 10}px`;
    expect(cssShadow(-8, 0.3, [sun, sky])).toBe(
      `inset ${px(sx)} ${px(sy)} 8px rgb(0 0 0 / 0.4), inset 0px 0px 16px rgb(0 0 0 / 0.2), ${edgeLight(-sx, -sy, 0.4, undefined, RIM)}`,
    );
  });

  it("rounds an edge: light inside the near one, shade inside the far; a bowl the other way", () => {
    const list = (gap: number) => cssShadow(gap, 1, [sun], null, true, 10).split(/, (?=inset)/);
    const [light = "", shade = ""] = list(8).slice(-2);
    expect(light).toBe("inset 2.8px 2.8px 8px rgb(255 255 255 / 0.32)");
    expect(shade).toBe("inset -2.8px -2.8px 8px rgb(0 0 0 / 0.24)");
    expect(list(-8).slice(-2)[0]).toBe("inset -2.8px -2.8px 8px rgb(255 255 255 / 0.32)");
  });

  it("uses the light's shadow colour", () => {
    expect(cssShadow(8, 1, [{ ...sky, shadowColor: "#0a1226" }])).toBe(
      "0px 0px 16px rgb(10 18 38 / 0.2)",
    );
  });

  it("adds a centred contact shadow per sky light", () => {
    expect(cssShadow(8, 1, [sky])).toBe("0px 0px 16px rgb(0 0 0 / 0.2)");
    expect(cssShadow(8, 1, [sun, sky]).split(", rgb").length).toBe(1); // one list...
    // ...of two shadows (and the sun's lit edge)
    expect(cssShadow(8, 1, [sun, sky]).match(/(?<!inset \S+ \S+ )\S+px rgb/g)).toHaveLength(2);
  });

  it("slides a graded sky's shadow down, as the engine does", () => {
    // 10 px up, gradient 1: 0.3 px per px of height.
    expect(cssShadow(10, 1, [{ ...sky, gradient: 1 } as Light])).toBe(
      "0px 3px 20px rgb(0 0 0 / 0.2)",
    );
  });

  it("is transparent (not 'none') when nothing casts, so it can start a list", () => {
    expect(cssShadow(0, 1, [sun])).toBe("0 0 #0000");
    expect(cssShadow(8, 0, [sun])).toBe("0 0 #0000");
    // Lamps and cursor lights cast per element instead (lampShadow).
    expect(
      cssShadow(8, 1, [resolveLight({ type: "point" }), resolveLight({ type: "cursor" })]),
    ).toBe("0 0 #0000");
  });

  it("scales the darkness by how much light the material blocks", () => {
    const glass = 1 - MATERIALS.glass.transmission;
    expect(cssShadow(8, glass, [sun])).toContain(
      `rgb(0 0 0 / ${Math.round(0.4 * glass * 100) / 100})`,
    );
  });
});

describe("fallbackStylesheet", () => {
  it("writes plain depth rules before the material rules that override them", () => {
    const css = fallbackStylesheet(
      [
        ["8", "glass"],
        ["8", ""],
        ["4", "gloss"],
      ],
      [sun],
      0,
    );
    const plain8 = css.indexOf(':where([data-depth="8"])');
    const glass8 = css.indexOf(':where([data-depth="8"][data-material="glass"])');
    expect(plain8).toBeGreaterThan(-1);
    expect(glass8).toBeGreaterThan(plain8);
    // Gloss blocks all light: the plain depth rule covers it.
    expect(css).toContain(':where([data-depth="4"])');
    expect(css).not.toContain('[data-depth="4"][data-material="gloss"]');
  });

  it("ignores depths that aren't plain numbers (nothing unescaped reaches a selector)", () => {
    const css = fallbackStylesheet(
      [
        ['8"] *{x:y}', ""],
        ["calc(4px)", ""],
      ],
      [sun],
      0,
    );
    expect(css).not.toContain("x:y");
    expect(css).not.toContain("calc");
  });

  it("adds the emissive glow last, only while bounce is on", () => {
    expect(fallbackStylesheet([["4", "emissive"]], [sun], 0)).not.toContain("--penumbra-glow");
    const css = fallbackStylesheet([["4", "emissive"]], [sun], 1);
    expect(css.lastIndexOf("emissive")).toBeGreaterThan(css.indexOf(':where([data-depth="4"])'));
    expect(css).toContain("var(--penumbra-glow");
  });
});

describe("elements that are turned, without WebGPU", () => {
  it("turns their shadows back: light doesn't turn with them", () => {
    const list = "10px 0px 4px 2px rgb(0 0 0 / 0.4), inset 0px 1px 1px rgb(255 255 255 / 0.2)";
    // A quarter turn clockwise: what falls to the right is the element's own up.
    expect(turnBack(list, Math.PI / 2)).toBe(
      "0px -10px 4px 2px rgb(0 0 0 / 0.4), inset 1px 0px 1px rgb(255 255 255 / 0.2)",
    );
    expect(turnBack(list, 0)).toBe(list);
  });
  it("reads how far from both ways to say it", () => {
    expect(turnOf({ transform: "none", rotate: "none" })).toBe(0);
    expect(turnOf({ transform: "matrix(0, 1, -1, 0, 5, 5)", rotate: "none" })).toBeCloseTo(1.571);
    expect(turnOf({ transform: "matrix(0, 1, -1, 0, 0, 0)", rotate: "-90deg" })).toBe(0);
  });
  it("casts letters without edges or spread", () => {
    expect(inkShadow("1px 2px 3px 4px rgb(0 0 0 / 0.4), inset 0px 1px 1px rgb(1 1 1 / 0.2)")).toBe(
      "1px 2px 3px rgb(0 0 0 / 0.4)",
    );
    expect(inkShadow("0 0 #0000")).toBe("0 0 #0000");
  });
  it("cuts a turned card's shadow out of the coloured light as it is turned", () => {
    const warm = resolveLight({ type: "point", x: 300, y: 400, height: 200, color: "#ff8c3c" });
    const box = { cx: 200, cy: 400, halfW: 50, halfH: 30, z: 30, receiverZ: 0, opacity: 1 };
    const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
    const { cuts, keeps } = tintCuts([{ ...box, turn: Math.PI / 4 }], [warm], null, view);
    const rule = tintLayer([warm], 0, view, null, { cuts, keeps });
    expect(rule.match(/rotate\(45 /g)).toHaveLength(2);
  });
});

describe("what shows an element's height and material, without WebGPU", () => {
  const sky = (lift: number) => resolveLight({ type: "ambient", lift });
  it("lifts raised tops on a dark page as the sky does", () => {
    // LIFT_MAX (1 − e^(−z / 16)): 0.12 × 0.632 at 16 px.
    expect(skyLift(16, [sky(1)])).toBe("inset 0 0 0 100vmax rgb(255 255 255 / 0.076)");
    expect(skyLift(16, [sky(1)], 0.5)).toContain("/ 0.038)");
    for (const none of [skyLift(16, [sky(0)]), skyLift(0, [sky(1)]), skyLift(-8, [sky(1)])])
      expect(none).toBe("0 0 #0000");
  });
  it("says so in the rules, only where there is any", () => {
    const rules = (lift: number, material: string) =>
      fallbackStylesheet([["16", material]], [sky(lift)], 1);
    expect(rules(1, "matte")).toContain("--penumbra-lift: inset");
    expect(rules(0, "matte")).not.toContain("--penumbra-lift: inset");
    expect(rules(0, "glass")).toContain("--penumbra-edge: inset 0 0 2px 1px");
    expect(rules(0, "metal")).not.toContain("--penumbra-edge: inset");
    // How well an edge catches light, next to gloss.
    expect(rules(0, "metal")).toContain("--penumbra-rim: 1.33");
  });
});

describe("filledBy", () => {
  it("keeps of a shadow what the other lights leave, as with WebGPU", () => {
    const at = (strength: number, radius = 0) =>
      resolveLight({ type: "point", x: 0, y: 0, strength, radius });
    const [a, b, far] = [at(0.5), at(0.4), at(0.8, 100)];
    expect(filledBy(a, [a, sky])).toBeCloseTo(0.5);
    const left = combineShadows([
      { strength: 0.5, visibility: 0 },
      { strength: 0.4, visibility: 1 },
    ]);
    expect(filledBy(a, [a, b])).toBeCloseTo(1 - left);
    // One that ends somewhere counts where it reaches, and only so much.
    expect(filledBy(a, [a, far])).toBeCloseTo(0.5);
    expect(filledBy(a, [a, far], 1, () => 1)).toBeCloseTo(1 / 6);
    expect(filledBy(sky, [a, b, sky])).toBe(sky.strength);
  });
});

describe("lampShadow", () => {
  // A 100 × 60 card 20 px above the page, centred at (500, 300).
  const card: LampBox = { cx: 500, cy: 300, halfW: 50, halfH: 30, z: 20, receiverZ: 0, opacity: 1 };
  const lamp = (x: number, y: number) =>
    resolveLight({ type: "point", x, y, height: 220, size: 40, radius: 0, strength: 0.6 });
  const parse = (shadow: string) => (shadow.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);

  it("throws the shadow away from the lamp, scaled as the engine does", () => {
    // Lamp 200 px left of the centre: s = 220 / 200 = 1.1, so the centre
    // moves 20 px right, the box grows 3 px (the short side) and the
    // penumbra is σ = 40 × 20 / 200 = 4 (blur 8).
    expect(lampShadow(card, [lamp(300, 300)], null)).toBe(
      "20px 0px 8px 3px rgb(0 0 0 / 0.6), inset 1.2px 0px 1px rgb(255 255 255 / 0.24)",
    );
    const [x, y] = parse(lampShadow(card, [lamp(700, 100)], null));
    expect(x).toBeLessThan(0);
    expect(y).toBeGreaterThan(0);
  });

  it("follows the cursor, and casts nothing before it arrives", () => {
    const cursor = resolveLight({ type: "cursor", height: 220, size: 40, radius: 0 });
    expect(lampShadow(card, [cursor], null)).toBe("0 0 #0000");
    expect(parse(lampShadow(card, [cursor], [500, 500]))[1]).toBeLessThan(0);
  });

  it("fades with the lamp's reach and a spotlight's cone", () => {
    const far = { ...lamp(300, 300), radius: 260 } as Light;
    // Around the element, 200 px out of a 260 px reach: (1 − (200/260)²)² × 0.6 ≈ 0.1 at
    // its middle, and a little more on average, as the near side has most.
    expect(lampShadow(card, [far], null)).toContain("/ 0.122)");
    expect(lampShadow(card, [{ ...far, radius: 100 } as Light], null)).toBe("0 0 #0000");
    const spot = (tx: number) =>
      resolveLight({
        type: "spot",
        x: 300,
        y: 300,
        height: 400,
        target: { x: tx, y: 300 },
        cone: 10,
      });
    expect(lampShadow(card, [spot(520)], null)).not.toBe("0 0 #0000");
    expect(lampShadow(card, [spot(-600)], null)).toBe("0 0 #0000");
  });

  it("gives a wide card by a lamp the light around it, not that of its middle", () => {
    const wide = { ...card, halfW: 400, halfH: 100 };
    const over = { ...lamp(wide.cx, wide.cy), radius: 300 } as Light;
    const alpha = Number(/\/ ([\d.]+)\)/.exec(lampShadow(wide, [over], null))?.[1]);
    // (Its strength is 0.6: six of the eight points are out of reach.)
    expect(alpha).toBeGreaterThan(0.05);
    expect(alpha).toBeLessThan(0.2);
  });

  it("fades a long light's shadow toward its far end, as its reach does (17.1)", () => {
    // A low tube beside a tall element: its shadow stretches far away from
    // the tube, out toward the edge of its 700 px reach.
    const tall: LampBox = {
      cx: 400,
      cy: 300,
      halfW: 40,
      halfH: 40,
      z: 48,
      receiverZ: 0,
      opacity: 1,
    };
    const tube = resolveLight({
      type: "tube",
      x1: 640,
      y1: 0,
      x2: 640,
      y2: 600,
      height: 100,
      radius: 700,
    });
    const alphas = [...lampShadow(tall, [tube], null).matchAll(/rgb\([\d ]+\/ ([\d.]+)\)/g)]
      .map((m) => Number(m[1]))
      .slice(0, -1); // the last is the lit edge
    expect(alphas.length).toBeGreaterThanOrEqual(2);
    // Layers run from the farthest offset to the nearest: fainter far away.
    expect(alphas[0]).toBeLessThan((alphas.at(-1) ?? 0) * 0.8); // before: all equal
  });

  it("lights area and tube lamps from their nearest point", () => {
    // A long horizontal tube straight above the card: the shadow falls straight down.
    const tube = resolveLight({ type: "tube", x1: 0, y1: 100, x2: 1000, y2: 100, height: 220 });
    const [x, y] = parse(lampShadow(card, [tube], null));
    expect(x).toBe(0);
    expect(y).toBeGreaterThan(0);
    const area = resolveLight({
      type: "area",
      x: 500,
      y: 600,
      width: 400,
      depth: 100,
      height: 240,
    });
    expect(parse(lampShadow(card, [area], null))[1]).toBeLessThan(0);
  });

  it("scales by the material and ignores directional and ambient lights", () => {
    expect(lampShadow({ ...card, opacity: 0.5 }, [lamp(300, 300)], null)).toContain("/ 0.3)");
    expect(lampShadow(card, [sun, sky], null)).toBe("0 0 #0000");
    expect(lampShadow({ ...card, z: 0 }, [lamp(300, 300)], null)).toBe("0 0 #0000");
  });

  it("shades a hole on the side of the lamp, and the far side less than it is wide", () => {
    const hole: LampBox = { ...card, z: 8, receiverZ: 20 };
    const [first = "", edge = ""] = lampShadow(hole, [lamp(200, 300)], null).split(/, (?=inset)/);
    expect(first).toMatch(/^inset /);
    const [x = 0, y = 0, , spread = 0] = parse(first);
    expect(x).toBeGreaterThan(5); // from the left wall
    expect(y).toBe(0);
    expect(spread).toBeLessThan(0); // the light widens on its way down
    expect(parse(edge)[0]).toBeLessThan(0); // the right wall is lit
    // As the engine: the opening's shadow on the floor.
    const cast = pointShadow(
      { lx: 200, ly: 300, height: 220, size: 40 },
      { ...card, radius: 0 },
      20,
      8,
    );
    expect(x).toBeCloseTo((cast?.cx ?? 0) - card.cx, 0);
  });
});

describe("lampShadow: overhead and edge bars", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const at = (cx: number, cy: number): LampBox => ({
    cx,
    cy,
    halfW: 50,
    halfH: 30,
    z: 20,
    receiverZ: 0,
    opacity: 1,
  });
  const parse = (shadow: string) => (shadow.match(/-?[\d.]+(?=px)/g) ?? []).map(Number);
  const overhead = resolveLight({ type: "overhead", height: 300, radius: 0 });

  it("an overhead bar casts straight down, longer further down the page", () => {
    const [x1, y1] = parse(lampShadow(at(500, 100), [overhead], null, view));
    const [, y2] = parse(lampShadow(at(500, 600), [overhead], null, view));
    expect(x1).toBe(0);
    expect(y1).toBeGreaterThan(0);
    expect(y2).toBeGreaterThan(y1 ?? 0);
  });

  it("is fixed to the viewport: scrolled down, the same element is nearer the bar", () => {
    const still = parse(lampShadow(at(500, 600), [overhead], null, view))[1] ?? 0;
    const scrolled = parse(
      lampShadow(at(500, 600), [overhead], null, { ...view, scrollY: 400 }),
    )[1];
    expect(scrolled).toBeLessThan(still);
  });

  it("an edge bar casts away from its side; right and bottom need the viewport", () => {
    const left = resolveLight({ type: "edge", side: "left", height: 120, radius: 0 });
    const right = resolveLight({ type: "edge", side: "right", height: 120, radius: 0 });
    expect(parse(lampShadow(at(300, 400), [left], null, view))[0]).toBeGreaterThan(0);
    expect(parse(lampShadow(at(300, 400), [right], null, view))[0]).toBeLessThan(0);
    expect(lampShadow(at(300, 400), [right], null, null)).toBe("0 0 #0000");
  });
});

describe("fallbackStylesheet with lamps", () => {
  it("puts each element's lamp shadow first, only while a lamp is on", () => {
    const pairs = [["8", ""] as const];
    expect(fallbackStylesheet(pairs, [sun], 1)).not.toContain("var(--penumbra-lamp");
    const css = fallbackStylesheet(pairs, [sun, resolveLight({ type: "point" })], 1);
    expect(css).toContain(
      ":where([data-depth]) { box-shadow: var(--penumbra-lamp, 0 0 #0000), var(--penumbra-shadow",
    );
    // What glows casts no shadow, as with WebGPU: only its glow is left.
    expect(css).toMatch(/emissive"\]\) \{ box-shadow: 0 0 /);
  });
});

describe("edgeLight (the fallback's lit edge, roadmap 11.1)", () => {
  it("lights the edge facing the light: an inset offset along the shadow", () => {
    // A sun from the top left throws shadows to the bottom right; the
    // inset highlight then shows along the top and left edges.
    expect(edgeLight(3, 4, 1)).toBe(`inset 0.7px 1px 1px rgb(255 255 255 / ${EDGE_LIGHT})`);
    expect(edgeLight(-5, 0, 0.5)).toBe("inset -1.2px 0px 1px rgb(255 255 255 / 0.2)");
  });

  it("lights no edge under an overhead light, or at no strength", () => {
    expect(edgeLight(0, 0, 1)).toBeNull();
    expect(edgeLight(3, 4, 0)).toBeNull();
  });

  it("follows the strongest sun in an element's shadow list, and only with a shadow", () => {
    const low = resolveLight({ type: "directional", angle: 315, strength: 0.1 });
    const list = cssShadow(8, 1, [low, sun]);
    const [sx, sy] = shadowStep(sun as Extract<Light, { type: "directional" }>);
    expect(list.endsWith(edgeLight(sx, sy, 0.4, undefined, RIM) ?? "none")).toBe(true);
    expect(cssShadow(0, 1, [sun])).not.toContain("inset");
  });
});

describe("nightLayer (roadmap 12.5)", () => {
  const view = { scrollX: 0, scrollY: 100, width: 1000, height: 800 };
  const lamp = resolveLight({ type: "point", x: 300, y: 400, height: 200 });

  it("is nothing by day", () => {
    expect(nightLayer([lamp], 0, view, null)).toBe("");
  });

  it("darkens the page with a fixed layer, a pool cut out around each lamp, in viewport px", () => {
    const css = nightLayer([lamp], 1, view, null);
    expect(css).toContain(":where(html)::after");
    expect(css).toContain("position: fixed");
    expect(css).toContain("pointer-events: none");
    expect(css).toContain(`background: rgb(3 4 8 / ${CSS_NIGHT_DARK})`);
    // The lamp at document (300, 400) is at (300, 300) in the viewport.
    expect(css).toContain("circle 800px at 300px 300px");
    // Right under it hardly any dark is left; a height away, about half of it.
    const left = [...css.matchAll(/rgb\(0 0 0 \/ ([\d.]+)\) (\d+)px/g)].map(
      (m) => [Number(m[2]), 1 - Number(m[1])] as const,
    );
    expect(left.find(([at]) => at === 0)?.[1]).toBeLessThan(0.15);
    expect(left.find(([at]) => at === 200)?.[1]).toBeCloseTo(Math.exp(-2 * 2 ** -1.5), 1);
    expect(css).toContain("mask-composite: subtract, add;");
  });

  it("is thinner under a sky or moonlight that fills the room", () => {
    const sky = resolveLight({ type: "ambient", strength: 0.5 });
    const dark = (css: string) => Number(/rgb\(3 4 8 \/ ([\d.]+)\)/.exec(css)?.[1]);
    expect(dark(nightLayer([lamp, sky], 1, view, null))).toBeLessThan(CSS_NIGHT_DARK);
    expect(dark(nightLayer([lamp], 0.5, view, null))).toBeCloseTo(CSS_NIGHT_DARK / 2);
  });

  it("follows the cursor, and leaves it out before the pointer arrives", () => {
    const cursor = resolveLight({ type: "cursor" });
    expect(nightLayer([cursor], 1, view, null)).not.toContain("radial-gradient");
    expect(nightLayer([cursor], 1, view, { x: 50, y: 60 })).toContain("at 50px 60px");
  });
});

describe("cssReflection (roadmap 14.3)", () => {
  it("drops and blurs a reflection with height, in the element's colour", () => {
    expect(cssReflection(8, 1, "rgb(232, 100, 60)")).toBe("0 6px 7.6px rgb(232 100 60 / 0.4)");
    expect(cssReflection(24, 1, "rgb(232, 100, 60)")).toBe("0 18px 18.8px rgb(232 100 60 / 0.327)");
  });

  it("is fainter on a less glossy page and through a translucent background", () => {
    expect(cssReflection(8, 0.5, "rgb(0, 0, 0)")).toBe("0 6px 7.6px rgb(0 0 0 / 0.2)");
    expect(cssReflection(8, 1, "rgba(0, 0, 0, 0.5)")).toBe("0 6px 7.6px rgb(0 0 0 / 0.2)");
  });

  it("is nothing without gloss, a background, a height or an rgb colour", () => {
    expect(cssReflection(8, 0, "rgb(0, 0, 0)")).toBeNull();
    expect(cssReflection(8, 1, "rgba(0, 0, 0, 0)")).toBeNull();
    expect(cssReflection(0, 1, "rgb(0, 0, 0)")).toBeNull();
    expect(cssReflection(8, 1, "oklch(0.7 0.1 40)")).toBeNull();
  });
});

describe("fallbackStylesheet on a glossy page", () => {
  it("puts each element's reflection first in its box-shadow list", () => {
    const sheet = fallbackStylesheet([["8", ""]], [], 0, true);
    expect(sheet).toMatch(/@property --penumbra-reflection/);
    expect(sheet).toMatch(
      /box-shadow: var\(--penumbra-reflection, [^)]*\), var\(--penumbra-shadow/,
    );
  });

  it("adds nothing on a matte page", () => {
    expect(fallbackStylesheet([["8", ""]], [], 0)).not.toMatch(/reflection/);
  });
});

describe("stretchedShadow (roadmap 16.4: tubes and panels in the fallback)", () => {
  // A vertical tube at x = 0 from y = −100 to 100, 120 px up; a 40 px box
  // 48 px up... here 40, so s = 120 / 80 = 1.5.
  const tube = { c: [0, 0] as const, along: [0, 100] as const, halfWidth: 0 };
  const box = { cx: 100, cy: 0, halfW: 20, halfH: 20 };

  it("stretches only past a panel's edge when an element straddles it", () => {
    // Panel x ∈ [−160, 160]; the box x ∈ [120, 200], inside it on y.
    const panel = { c: [0, 0] as const, along: [160, 0] as const, halfWidth: 80 };
    const layers =
      stretchedShadow(panel, 240, 40, { cx: 160, cy: 0, halfW: 40, halfH: 20 }, 40, 0, 0.5) ?? [];
    const s = 240 / 200;
    const xs = layers.flatMap((l) => [l.dx - l.spread + 120, l.dx + l.spread + 200]);
    expect(Math.min(...xs)).toBeCloseTo(120, 6); // over the panel: lit from above
    expect(Math.max(...xs)).toBeCloseTo(160 + 40 * s, 6); // past it: scaled about the edge
    for (const l of layers) expect(l.dy).toBeCloseTo(0, 9);
  });

  it("stretches away from a tube, not along it", () => {
    const layers = stretchedShadow(tube, 120, 8, box, 40, 0, 0.5) ?? [];
    expect(layers.length).toBeGreaterThan(1);
    for (const l of layers) {
      expect(l.dy).toBeCloseTo(0, 9); // no growth along the tube
      expect(l.spread).toBe(0);
    }
    // The translated boxes cover x from 80·1.5 to 120·1.5: the box stretched
    // by s about the tube's line. Short of 120 the last copy only reaches
    // under the element (x < 120), where CSS paints no shadow (24.2).
    const dx = layers.map((l) => l.dx);
    expect(Math.min(...dx) + box.cx - box.halfW).toBeLessThanOrEqual(120 + 1e-6);
    expect(Math.min(...dx)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...dx) + box.cx + box.halfW).toBeCloseTo(180, 6);
  });

  it("tiles the sweep end to end at the light's strength, from the far end (24.2)", () => {
    // A 40 px box swept over offsets 40..60 px from the tube, and a 10 px
    // one far from a low tube: the union must be one even α, so the copies
    // don't share it (that ramps and bands): each is at α, no more than a
    // box length apart, overlapping by α·σ at the seams.
    const layers = stretchedShadow(tube, 120, 8, box, 40, 0, 0.5) ?? [];
    expect(layers.length).toBe(2);
    for (const l of layers) expect(l.alpha).toBeCloseTo(0.5, 9);
    const dx = layers.map((l) => l.dx);
    expect(dx[0]).toBeCloseTo(60, 6); // the far end first
    // The near end last, a tile from the far one: the 2 px it reaches past
    // offset 40 lie under the element, so the copies abut and don't overlap.
    expect(dx.at(-1)).toBeCloseTo(60 - (40 - 0.5 * 4), 6);
    for (let i = 1; i < dx.length; i++)
      expect((dx[i - 1] ?? 0) - (dx[i] ?? 0)).toBeLessThanOrEqual(40);
    // A long sweep past the cap spreads the copies and blurs them to fill the gaps.
    const long = stretchedShadow(tube, 50, 8, { ...box, halfW: 5, halfH: 5 }, 40, 0, 0.5) ?? [];
    expect(long.length).toBe(6);
    const gap = Math.abs((long[0]?.dx ?? 0) - (long[1]?.dx ?? 0)) - 10;
    expect(2 * (long[0]?.sigma ?? 0)).toBeGreaterThanOrEqual(gap);
  });

  it("lies under an element over a panel, and is a point light off its corner", () => {
    const panel = { c: [0, 0] as const, along: [160, 0] as const, halfWidth: 80 };
    expect(stretchedShadow(panel, 300, 60, { ...box, cx: 50, cy: 20 }, 40, 0, 0.5)).toEqual([
      { dx: 0, dy: 0, sigma: expect.any(Number), spread: 0, alpha: 0.5 },
    ]);
    // Off the corner (160, 80): the box scaled by s about it, like a lamp
    // there (pointShadow): the layers' union spans its x and y range.
    const wide = { cx: 300, cy: 200, halfW: 40, halfH: 20 };
    const corner = stretchedShadow(panel, 300, 60, wide, 40, 0, 0.5) ?? [];
    const lamp = pointShadow(
      { lx: 160, ly: 80, height: 300, size: 60 },
      { ...wide, radius: 0 },
      40,
      0,
    );
    const xs = corner.flatMap((l) => [l.dx - l.spread - 40, l.dx + l.spread + 40]);
    const ys = corner.flatMap((l) => [l.dy - l.spread - 20, l.dy + l.spread + 20]);
    expect(Math.min(...xs) + 300).toBeCloseTo((lamp?.cx ?? 0) - (lamp?.halfW ?? 0), 6);
    expect(Math.max(...xs) + 300).toBeCloseTo((lamp?.cx ?? 0) + (lamp?.halfW ?? 0), 6);
    expect(Math.min(...ys) + 200).toBeCloseTo((lamp?.cy ?? 0) - (lamp?.halfH ?? 0), 6);
    expect(Math.max(...ys) + 200).toBeCloseTo((lamp?.cy ?? 0) + (lamp?.halfH ?? 0), 6);
  });

  it("spaces the layers off a corner at most one blur apart (roadmap 25.3)", () => {
    // Off the corner of a panel x ∈ [−160, 160], y ∈ [−80, 80], 200 px up.
    const panel = { c: [0, 0] as const, along: [160, 0] as const, halfWidth: 80 };
    const wide = { cx: 300, cy: 200, halfW: 40, halfH: 20 };
    const corner = stretchedShadow(panel, 200, 8, wide, 40, 0, 0.5) ?? [];
    expect(corner.length).toBeGreaterThan(1);
    for (let i = 1; i < corner.length; i++) {
      const a = corner[i - 1];
      const b = corner[i];
      const gap = Math.hypot((b?.dx ?? 0) - (a?.dx ?? 0), (b?.dy ?? 0) - (a?.dy ?? 0));
      // CSS blur = 2σ; capped at STRETCH_CORNER_LAYERS for long sweeps.
      if (corner.length < 10) expect(gap).toBeLessThanOrEqual(2 * (a?.sigma ?? 0) + 4 + 1e-6);
    }
  });

  it("casts nothing from a light below the element", () => {
    expect(stretchedShadow(tube, 30, 8, box, 40, 0, 0.5)).toBeNull();
  });
});

describe("poolLayer (roadmap 17.1)", () => {
  const view = { scrollX: 0, scrollY: 100, width: 1000, height: 800 };
  const lamp = resolveLight({ type: "point", x: 300, y: 400, height: 200 });
  const sun = resolveLight({ type: "directional" });
  const alphas = (css: string) =>
    [...css.matchAll(/rgb\(0 0 0 \/ ([\d.]+)\) ([\d.]+)(px|%)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);

  it("is nothing without a positioned light, or at full night", () => {
    expect(poolLayer([sun], 0, view, null)).toBe("");
    expect(poolLayer([lamp], 1, view, null)).toBe("");
    expect(poolLayer([resolveLight({ type: "cursor" })], 0, view, null)).toBe("");
  });

  it("dims the page by POOL_SHARE with the lamp's pool cut out, in viewport px", () => {
    const css = poolLayer([sun, lamp], 0, view, null);
    expect(css).toContain(":where(html)::before");
    expect(css).toContain("pointer-events: none");
    expect(css).toContain(`background: rgb(0 0 0 / ${POOL_SHARE})`);
    // Out to 4 heights, at (300, 300) in the viewport.
    expect(css).toContain("circle 800px at 300px 300px");
    expect(css).toContain("mask-composite: subtract, add;");
    // The stops follow the inverse-square law of a lamp 200 px up.
    for (const [a, d] of alphas(css).slice(0, -1)) expect(a).toBeCloseTo(lampPool(d ?? 0, 200), 2);
  });

  it("follows a radius's reach window, and fades with night", () => {
    const reach = resolveLight({ type: "point", x: 300, y: 400, height: 200, radius: 400 });
    const css = poolLayer([reach], 0.5, view, null);
    expect(css).toContain("circle 400px");
    // (Half of it, taken off a room that the night has left 0.56 of there.)
    const dim = POOL_SHARE / 2 / (1 - 0.5 * CSS_NIGHT_DARK);
    expect(Number(/background: rgb\(0 0 0 \/ ([\d.]+)\)/.exec(css)?.[1])).toBeCloseTo(dim, 2);
    const [, half] = alphas(css).find(([, d]) => d === 200) ?? [];
    expect(half).toBe(200);
    expect(alphas(css).find(([, d]) => d === 200)?.[0]).toBeCloseTo(0.5625, 3); // (1 − ¼)²
  });

  it("cuts out a box with square corners that glows, in a rule the browser takes", () => {
    const css = poolLayer([lamp], 0, view, null, 0, [], undefined, [
      { x: 10, y: 20, w: 80, h: 50 },
    ]);
    // (A place and a size are for `mask`, not for `mask-image`.)
    expect(css).toMatch(/ mask: linear-gradient\(#000, #000\) subtract, .*10px 20px \/ 80px 50px/);
    expect(css).not.toContain("mask-image");
  });

  it("shares one POOL_SHARE among several lamps, weighted by intensity", () => {
    const dim = resolveLight({ type: "point", x: 800, y: 400, height: 200, intensity: 0.5 });
    const css = poolLayer([lamp, dim], 0, view, null);
    expect(css).toContain(`background: rgb(0 0 0 / ${POOL_SHARE})`); // the brightest's
    expect(css).toContain("mask-composite: subtract, add, add;");
    const centres = alphas(css).filter(([, d]) => d === 0);
    expect(centres.map(([a]) => a)).toEqual([0.667, 0.333]);
  });

  it("draws the cursor where the pointer is, a tube as an ellipse and bars as linear gradients", () => {
    const cursor = resolveLight({ type: "cursor" });
    expect(poolLayer([cursor], 0, view, { x: 50, y: 60 })).toContain("at 50px 60px");
    const tube = resolveLight({ type: "tube", x1: 100, y1: 300, x2: 500, y2: 300, height: 100 });
    // Its reach (default radius 600) past its 200 px half-length, and across. (With a
    // colour that moves: any other is a picture, longImage.)
    const live = { name: "--x", saturation: 1, shade: () => "red" };
    expect(poolLayer([{ ...tube, live } as unknown as Light], 0, view, null)).toContain(
      "radial-gradient(800px 600px at 300px 200px",
    );
    const overhead = resolveLight({ type: "overhead" });
    expect(poolLayer([overhead], 0, view, null)).toContain("linear-gradient(to bottom,");
    const edge = resolveLight({ type: "edge", side: "right" });
    expect(poolLayer([edge], 0, view, null)).toContain("linear-gradient(to left,");
  });
});

describe("poolLayer on a dark page (roadmap 19.1)", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const lamp = resolveLight({ type: "point", x: 300, y: 400, height: 200, color: "#ff8000" });

  it("adds the lamp's light in its colour, screened, instead of the grey dim", () => {
    const css = poolLayer([lamp], 0, view, null, 1);
    expect(css).toContain("mix-blend-mode: screen");
    expect(css).not.toContain("background: rgb(0 0 0");
    // At the lamp's foot E = 1: DAY_ADD × (1 − e^−2), in orange.
    expect(css).toContain(
      `rgb(255 128 0 / ${Math.round(CSS_DAY_ADD * (1 - Math.exp(-2)) * 1000) / 1000}) 0px`,
    );
  });

  it("leaves the raised elements' boxes out, and fades with night", () => {
    const css = poolLayer([lamp], 0, view, null, 1, [{ x: 10, y: 20, w: 100, h: 50 }]);
    expect(css).toContain("mask-position: 0 0, 10px 20px");
    expect(css).toContain("mask-size: 100% 100%, 100px 50px");
    expect(css).toContain("mask-composite: subtract, add;");
    expect(poolLayer([lamp], 1, view, null, 1)).toBe("");
    const half = poolLayer([lamp], 0.5, view, null, 1);
    expect(half).toContain(
      `/ ${Math.round(0.5 * CSS_DAY_ADD * (1 - Math.exp(-2)) * 1000) / 1000}) 0px`,
    );
  });
});

describe("a layer in parts, by the list that cuts most of its holes (roadmap 104.4)", () => {
  const list = [100.4, 200.3, 500.4, 500.3] as const;
  const card = (x: number, y: number, clip?: typeof list) => ({ x, y, w: 80, h: 50, clip });
  it("is the list and the four sides around it, on whole pixels", () => {
    const parts = partsBy([card(110, 210, list), card(110, 480, list), card(0, 0)], 1000, 800);
    expect(parts[0]).toEqual([100, 200, 500, 500]);
    // All of it, and nothing twice.
    const areas = parts.map(([l, t, r, b]) => (r - l) * (b - t));
    expect(areas.reduce((a, b) => a + b, 0)).toBe(1000 * 800);
    expect(partsBy([card(110, 210, list), card(110, 300, list)], 1000, 800, 2)[0]).toEqual([
      100.5, 200.5, 500.5, 500.5,
    ]);
  });
  it("is one where no list cuts more than one, or it is all of the layer", () => {
    expect(partsBy([card(110, 210, list), card(0, 0)], 1000, 800)).toEqual([]);
    expect(partsBy([card(110, 210, list), card(110, 300, list)], 1000, 150)).toEqual([]);
    expect(partsBy([card(150, 250, list), card(250, 350, list)], 90, 90)).toEqual([]);
  });
  it("has whole holes in the list's part, and those of the page where they are", () => {
    const holes = [card(110, 480, list), card(450, 300), card(110, 600)];
    const [inner, above, left, right, below] = partsBy(
      [...holes, card(110, 210, list)],
      1000,
      800,
    ).map((part) => holesIn(holes, part).map(({ x, y, clip }) => [x, y, clip]));
    // (Not cut, though it goes on past the list's end: the part ends there.)
    expect(inner).toEqual([
      [10, 280, undefined],
      [350, 100, undefined],
    ]);
    expect([above, left]).toEqual([[], []]);
    expect(right).toEqual([[-50, 100, undefined]]);
    expect(below).toEqual([[110, 100, undefined]]);
  });
  it("keeps what reaches a part only by its blur, and cuts what another list does", () => {
    const part = [100, 100, 300, 300] as const;
    const soft = { x: 40, y: 150, w: 50, h: 50 };
    expect(holesIn([soft], part)).toEqual([]);
    expect(holesIn([{ ...soft, blur: 5 }], part)).toHaveLength(1);
    const other = [150, 0, 250, 400] as const;
    expect(holesIn([{ ...card(140, 150), clip: other }], part)[0]?.clip).toEqual([
      50, -100, 150, 300,
    ]);
  });
});

describe("tintLayer (roadmap 20.2)", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const warm = resolveLight({ type: "point", x: 300, y: 400, height: 200, color: "#ff8c3c" });
  const stops = (css: string) =>
    [...css.matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\) ([\d.]+)px/g)].map((m) => ({
      rgb: [Number(m[1]), Number(m[2]), Number(m[3])],
      a: Number(m[4]),
      at: Number(m[5]),
    }));

  it("is nothing for white light, by day or on a light page", () => {
    expect(tintLayer([resolveLight({ type: "point", x: 1, y: 1 })], 0, view, null)).toBe("");
    expect(tintLayer([resolveLight({ type: "directional" })], 0, view, null)).toBe("");
    expect(tintLayer([resolveLight({ type: "point", x: 1, y: 1 })], 1, view, null)).toBe("");
    // At night it is what shows on a dark one.
    const night = tintLayer([warm], 1, view, null, undefined, undefined, 1);
    // The night lies over it: what is added is brighter by what that takes (× 0.88
    // where the lamp doesn't reach), and with a sky, which leaves more, by less.
    const sky = resolveLight({ type: "ambient", strength: 0.5 });
    const lit = tintLayer([warm, sky], 1, view, null, undefined, undefined, 1);
    const all = (css: string) => stops(css).reduce((sum, { a }) => sum + a, 0);
    expect(all(lit)).toBeLessThan(all(night));
    expect(stops(night)[0]?.a).toBeGreaterThan(stops(tintLayer([warm], 0, view, null))[0]?.a ?? 1);
  });

  it("veils the whole page evenly under a coloured sun (roadmap 21.2)", () => {
    const sun = resolveLight({ type: "directional", color: "#ff8c3c", intensity: 0.8 });
    const css = tintLayer([sun], 0, view, null);
    const a = CSS_TINT_GAIN * 0.8 * (1 - 60 / 255);
    const flat = `rgb(255 140 60 / ${Math.round(a * 1000) / 1000})`;
    expect(css).toContain(`linear-gradient(${flat}, ${flat})`);
    expect(tintLayer([sun], 1, view, null)).toBe("");
    // A lamp is painted over the sun's veil (the first image is on top).
    const both = tintLayer([sun, warm], 0, view, null);
    expect(both.indexOf("radial-gradient")).toBeLessThan(both.indexOf("linear-gradient"));
  });

  it("veils the pool in the lamp's chroma, strongest under it", () => {
    const css = tintLayer([warm], 0, view, null);
    expect(css).toContain("[data-penumbra-tint]");
    expect(css).toContain("pointer-events: none");
    const s = stops(css);
    expect(s.length).toBe(8);
    // Its colour over its brightest channel.
    expect(s[0]?.rgb).toEqual([255, 140, 60]);
    // β = gain · intensity · E · saturation, E = 1 under the lamp.
    const saturation = 1 - 60 / 255;
    expect(s[0]?.a).toBeCloseTo(CSS_TINT_GAIN * warm.intensity * saturation, 2);
    for (let i = 1; i < s.length; i++) expect(s[i]?.a ?? 1).toBeLessThanOrEqual(s[i - 1]?.a ?? 0);
    expect(s.at(-1)?.a).toBe(0);
  });

  it("is capped so text under it keeps its contrast, and stays at night", () => {
    const bright = { ...warm, intensity: 5 } as Light;
    expect(stops(tintLayer([bright], 0, view, null))[0]?.a).toBe(CSS_TINT_MAX);
    const day = stops(tintLayer([warm], 0, view, null))[0]?.a ?? 0;
    const dusk = stops(tintLayer([warm], 0.5, view, null))[0]?.a ?? 0;
    expect(dusk).toBeCloseTo(day, 2);
  });

  it("goes at night on a dark page, where the light added is in the lamp's colour", () => {
    const at = (color: string, night: number) =>
      stops(tintLayer([{ ...warm, color } as Light], night, view, null, undefined, undefined, 1));
    // As much as of a white one, which has no veil: the colour was there twice.
    expect(at("#ff8c3c", 1).map((s) => s.a)).toEqual(at("#ffffff", 1).map((s) => s.a));
    expect(at("#ff8c3c", 0)[0]?.a).toBeGreaterThan(at("#ffffff", 0)[0]?.a ?? 0);
  });
});

describe("tintCuts (roadmap 22.2)", () => {
  const view = { scrollX: 0, scrollY: 100, width: 1000, height: 800 };
  const warm = resolveLight({ type: "point", x: 300, y: 400, height: 200, color: "#ff8c3c" });
  // A card left of the lamp, 30 px up, resting on the page.
  const card = { cx: 200, cy: 400, halfW: 50, halfH: 30, z: 30, receiverZ: 0, opacity: 1 };

  it("cuts a coloured lamp's shadow box and keeps its caster's face", () => {
    const { cuts, keeps } = tintCuts([card], [warm], null, view);
    const cast = pointShadow(
      { lx: 300, ly: 400, height: 200, size: warm.type === "point" ? warm.size : 0 },
      { ...card, radius: 0 },
      30,
      0,
    );
    expect(cast).not.toBeNull();
    expect(cuts).toHaveLength(1);
    // Viewport px: the scroll is taken off.
    // The box-shadow's box (caster + spread), inset by half its blur.
    const c = cast ?? { cx: 0, cy: 0, halfW: 0, halfH: 0, sigma: 0 };
    const half = Math.min(c.halfW - 50, c.halfH - 30);
    expect(cuts[0]?.x).toBeCloseTo(c.cx - 50 - half);
    expect(cuts[0]?.y).toBeCloseTo(c.cy - 30 - half - 100);
    expect(cuts[0]?.w).toBeCloseTo(100 + 2 * half);
    expect(cuts[0]?.blur).toBeCloseTo(c.sigma); // blur radius 2σ is a Gaussian of σ
    expect((cuts[0]?.x ?? 0) + (cuts[0]?.w ?? 0) / 2).toBeLessThan(200); // pushed away from the lamp
    expect(keeps).toEqual([{ x: 150, y: 270, w: 100, h: 60, radius: 0 }]);
  });

  it("cuts nothing for white light, a flat element or one far past the lamp's reach", () => {
    const white = resolveLight({ type: "point", x: 300, y: 400, height: 200 });
    expect(tintCuts([card], [white], null, view).cuts).toEqual([]);
    expect(tintCuts([{ ...card, z: 0 }], [warm], null, view).cuts).toEqual([]);
    const near = resolveLight({
      type: "point",
      x: 300,
      y: 400,
      height: 200,
      color: "#ff8c3c",
      radius: 600,
    });
    expect(tintCuts([card], [near], null, view).cuts).toHaveLength(1);
    expect(tintCuts([{ ...card, cx: 5000 }], [near], null, view).cuts).toEqual([]);
  });

  it("masks the veil: full minus the cuts, plus the kept faces", () => {
    const holes = tintCuts([card], [warm], null, view);
    const css = tintLayer([warm], 0, view, null, holes);
    expect(css).toContain("mask-composite: add, subtract, add;");
    expect(css).toContain("mask-repeat: no-repeat");
    expect(css).toContain("150px 270px"); // the kept face's position
    expect(css).toContain("feGaussianBlur"); // the cut is soft
    expect(tintLayer([warm], 0, view, null)).not.toContain("mask");
  });

  // Roadmap 23.1: rounded cards cut rounded holes.
  it("rounds the cuts and kept faces by the element's radius, the cuts grown by the spread", () => {
    const { cuts, keeps } = tintCuts([{ ...card, radius: 18 }], [warm], null, view);
    const spread = ((cuts[0]?.w ?? 0) - 100) / 2;
    expect(spread).toBeGreaterThan(0);
    expect(cuts[0]?.radius).toBeCloseTo(18 + spread);
    expect(keeps[0]?.radius).toBe(18);
    const css = tintLayer([warm], 0, view, null, { cuts, keeps });
    expect(css).toContain("rx='18'");
  });
});

describe("tintCuts for long lights and the sun (roadmap 23.2)", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const card = { cx: 300, cy: 300, halfW: 50, halfH: 30, z: 30, receiverZ: 0, opacity: 1 };

  it("cuts a coloured sun's shadow: the caster moved by shadowStep × height", () => {
    const sun = resolveLight({ type: "directional", angle: 45, elevation: 40, color: "#ffa050" });
    if (sun.type !== "directional") throw new Error("not a sun");
    const [sx, sy] = shadowStep(sun);
    const { cuts, keeps } = tintCuts([card], [sun], null, view);
    expect(cuts).toHaveLength(1);
    expect(cuts[0]?.x).toBeCloseTo(250 + sx * 30);
    expect(cuts[0]?.y).toBeCloseTo(270 + sy * 30);
    expect(cuts[0]?.w).toBeCloseTo(100);
    expect(cuts[0]?.blur).toBeCloseTo(Math.max(30 * sun.softness, 0.5));
    expect(keeps).toHaveLength(1);
    const white = resolveLight({ type: "directional", angle: 45, elevation: 40 });
    expect(tintCuts([card], [white], null, view).cuts).toEqual([]);
  });

  it("cuts a coloured tube's shadow as the union of its layers", () => {
    const tube = resolveLight({
      type: "tube",
      x1: 100,
      y1: 150,
      x2: 500,
      y2: 150,
      height: 120,
      color: "#ff40a0",
    });
    if (tube.type !== "tube") throw new Error("not a tube");
    const layers = stretchedShadow(tubeShape(tube), 120, tube.size, card, 30, 0, 1);
    expect(layers?.length).toBeGreaterThan(0);
    const { cuts } = tintCuts([card], [tube], null, view);
    expect(cuts).toHaveLength(1);
    const c = cuts[0] ?? { x: 0, y: 0, w: 0, h: 0 };
    // It covers every layer's box (translated, grown by the spread).
    for (const l of layers ?? []) {
      expect(c.x).toBeLessThanOrEqual(250 + l.dx - l.spread + 1e-6);
      expect(c.y).toBeLessThanOrEqual(270 + l.dy - l.spread + 1e-6);
      expect(c.x + c.w).toBeGreaterThanOrEqual(350 + l.dx + l.spread - 1e-6);
      expect(c.y + c.h).toBeGreaterThanOrEqual(330 + l.dy + l.spread - 1e-6);
    }
    expect((c.y ?? 0) + c.h / 2).toBeGreaterThan(300); // pushed away from the tube above
  });
});

describe("rounded cut-outs (roadmap 23.1)", () => {
  it("reads a computed border radius as px, clamped to half the smaller side", () => {
    expect(cornerRadius("18px", 200, 100)).toBe(18);
    expect(cornerRadius("50%", 70, 70)).toBe(35);
    expect(cornerRadius("12px 30px", 200, 100)).toBe(12);
    expect(cornerRadius("999px", 26, 160)).toBe(13);
    expect(cornerRadius("0px", 100, 100)).toBe(0);
    expect(cornerRadius("", 100, 100)).toBe(0);
  });

  it("cuts a dark page's pool holes as rounded SVG rectangles, square ones as gradients", () => {
    const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
    const lamp = resolveLight({ type: "point", x: 500, y: 400, height: 200 });
    const round = poolLayer([lamp], 0, view, null, 1, [
      { x: 10, y: 20, w: 100, h: 60, radius: 16 },
    ]);
    expect(round).toContain("rx='16'");
    expect(round).not.toContain("feGaussianBlur"); // a hard edge, as the GPU's
    expect(round).toContain("mask-composite: subtract, add;");
    const square = poolLayer([lamp], 0, view, null, 1, [{ x: 10, y: 20, w: 100, h: 60 }]);
    expect(square).not.toContain("svg");
    expect(square).toContain("10px 20px");
  });
});

describe("glassShade (roadmap 24.1)", () => {
  const white = [1, 1, 1] as const;
  const glass = 1 - MATERIALS.glass.transmission; // 0.35 of the light blocked

  it("leaves clear, grey and opaque elements untinted", () => {
    expect(glassShade(glass, [0.9, 0.9, 0.9], white)).toEqual({ opacity: glass, tint: null });
    expect(glassShade(glass, null, white).tint).toBeNull();
    expect(glassShade(1, [1, 0, 0], white).tint).toBeNull(); // opaque
    expect(glassShade(0, [1, 0, 0], white).tint).toBeNull(); // emitter
  });

  it("blocks 1 − t·hue per channel: red glass passes red, stops green and blue", () => {
    // Pure red glass, t = 0.65: blocks 0.35 of red and all of green and blue.
    const { opacity, tint } = glassShade(glass, [1, 0, 0], white);
    expect(opacity).toBeCloseTo(1);
    expect(tint?.weight[0]).toBeCloseTo(0.35);
    expect(tint?.weight[1]).toBeCloseTo(1);
    // The mix toward C at alpha s gives the GPU's multiply 1 − s·b on white:
    // red 1 − s·0.35, green and blue 1 − s.
    const s = 0.5;
    const c = [0, 1, 2].map((i) => (1 - (tint?.weight[i] ?? 1)) * 1);
    const out = c.map((ci) => 1 * (1 - s * opacity) + ci * s * opacity);
    expect(out[0]).toBeCloseTo(1 - s * 0.35);
    expect(out[1]).toBeCloseTo(1 - s);
  });

  it("colours the sun's and a lamp's shadow layers, and nothing for clear glass", () => {
    const { opacity, tint } = glassShade(glass, [1, 70 / 255, 70 / 255], white);
    const sunShadow = cssShadow(36, opacity, [sun], tint);
    const [r, g, b] = (/rgb\((\d+) (\d+) (\d+)/.exec(sunShadow) ?? []).slice(1).map(Number);
    expect(r).toBeGreaterThan(100); // a red shadow colour, not black
    expect(g).toBe(b);
    expect(g).toBeLessThan(40);
    expect(cssShadow(36, glass, [sun], null)).toContain("rgb(0 0 0 /");
    const box: LampBox = {
      cx: 500,
      cy: 300,
      halfW: 50,
      halfH: 30,
      z: 36,
      receiverZ: 0,
      opacity,
      tint,
    };
    const lamp = resolveLight({ type: "point", x: 300, y: 300, height: 220, size: 40, radius: 0 });
    expect(lampShadow(box, [lamp], null)).toContain(`rgb(${r} ${g} ${b} /`);
  });
});

describe("anchorRule (roadmap 25.1: layers that scroll with the page)", () => {
  it("puts a layer's rule on its element, placed in the document", () => {
    const place = "position: absolute; left: 0px; top: 52px; width: 1376px; height: 816px;";
    const night = anchorRule(
      nightLayer([], 0.5, { scrollX: 0, scrollY: 100, width: 1000, height: 800 }, null),
      place,
    );
    expect(night).toContain('[data-penumbra-layer="night"]');
    expect(night).not.toContain("position: fixed");
    expect(night).toContain("top: 52px");
  });
});

describe("text-shaped elements without WebGPU (owner's product page)", () => {
  it("cast their letters with text-shadow, not their box", () => {
    const sun = resolveLight({ type: "directional" });
    const sheet = fallbackStylesheet([["8", ""]], [sun], 0);
    const rule = sheet.split("\n").find((r) => r.includes('[data-depth-shape="text"]')) ?? "";
    expect(rule).toContain('[data-depth="8"]');
    expect(rule).toContain("box-shadow: none");
    expect(rule).toMatch(/text-shadow: var\(--penumbra-ink, -?[\d.]+px -?[\d.]+px [\d.]+px rgb/);
    expect(rule).not.toContain("inset");
  });
});

describe("layers with a fixed part (roadmap 26.1)", () => {
  const at = (scrollY: number) => ({ scrollX: 0, scrollY, width: 1000, height: 800, margin: 320 });
  const frame = { view: { ...at(0), margin: 48 }, pointer: { x: 98, y: 108 } };
  const lamp = resolveLight({ type: "point", x: 300, y: 200, color: "#ffb060" });
  const cursor = resolveLight({ type: "cursor", color: "#80a0ff" });
  const bar = resolveLight({ type: "overhead" });

  it("puts the viewport's pools in the part and the page's in the layer", () => {
    for (const css of [
      nightLayer([lamp, cursor], 1, at(100), null, frame),
      poolLayer([lamp, cursor], 0, at(100), null, 0, [], frame),
      poolLayer([lamp, cursor], 0, at(100), null, 1, [], frame),
      tintLayer([lamp, cursor], 0, at(100), null, undefined, frame),
    ]) {
      const [layer = "", part = "", ...rest] = css.split("\n");
      expect(rest).toEqual([]);
      expect(layer).toContain("at 300px 100px");
      expect(layer).not.toContain("at 98px 108px");
      expect(part).toContain("> div { position: fixed; inset: -48px;");
      expect(part).toContain("at 98px 108px");
      expect(part).not.toContain("at 300px 100px");
    }
  });

  it("paints the dark once: in the part when there is one", () => {
    for (const css of [
      nightLayer([lamp, cursor], 1, at(0), null, frame),
      poolLayer([lamp, bar], 0, at(0), null, 0, [], frame),
    ])
      expect(css.match(/background: rgb/g)).toHaveLength(1);
  });

  it("has no part without a light fixed to the viewport", () => {
    expect(nightLayer([lamp], 1, at(0), null, frame)).toBe(nightLayer([lamp], 1, at(0), null));
    expect(poolLayer([lamp], 0, at(0), null, 0, [], frame)).toBe(poolLayer([lamp], 0, at(0), null));
    expect(tintLayer([lamp], 0, at(0), null, undefined, frame)).toBe(
      tintLayer([lamp], 0, at(0), null),
    );
  });

  it("places the tint's cut-outs from the layer's corner, the bar from the viewport's", () => {
    const warm = resolveLight({ type: "overhead", color: "#ffb060" });
    const box = { cx: 500, cy: 300, halfW: 60, halfH: 40, z: 20, receiverZ: 0, opacity: 1 };
    const plain = tintCuts([box], [warm], null, { ...at(0), margin: 0 });
    const moved = tintCuts([box], [warm], null, { ...at(0), margin: 0 }, { x: -320, y: -320 });
    expect(plain.cuts).toHaveLength(1);
    expect(moved.cuts[0]?.x).toBeCloseTo((plain.cuts[0]?.x ?? 0) + 320);
    expect(moved.cuts[0]?.y).toBeCloseTo((plain.cuts[0]?.y ?? 0) + 320);
    expect(moved.keeps[0]?.x).toBeCloseTo((plain.keeps[0]?.x ?? 0) + 320);
  });
});

describe("a lamp's shadow by night, near what glows (roadmap 108.9)", () => {
  it("is filled by the light of an element that is a lamp", () => {
    const lamp = resolveLight({ type: "point", x: 0, y: 0, height: 200, strength: 0.5 });
    const own = resolveLight({ type: "area", x: 300, y: 300, width: 100, depth: 60, height: 50 });
    const box = { cx: 300, cy: 300, halfW: 50, halfH: 30, z: 10, receiverZ: 0, opacity: 1 };
    const view = { scrollX: 0, scrollY: 0, width: 900, height: 640, night: 1 };
    const dark = (more: Light[]) =>
      Number(/ \/ ([\d.]+)\)/.exec(lampShadow(box, [lamp], null, { ...view, more }))?.[1] ?? 0);
    expect(dark([])).toBeGreaterThan(0.2);
    expect(dark([own])).toBeLessThan(0.25 * dark([]));
  });
});

describe("a tube's shadow by night (roadmap 107.9)", () => {
  it("is as dark as the room without the tube, however many layers it is made of", () => {
    const tube = resolveLight({
      type: "tube",
      ...{ x1: 300, y1: 560, x2: 600, y2: 560 },
      ...{ height: 90, size: 8, intensity: 1, strength: 0.4 },
    });
    const box = { cx: 440, cy: 425, halfW: 400, halfH: 105, z: 10, receiverZ: 0, opacity: 1 };
    const view = { scrollX: 0, scrollY: 0, width: 900, height: 640, night: 1 };
    const css = lampShadow(box, [tube], null, view);
    const alphas = [...css.matchAll(/(inset )?[^,]*?rgb\(0 0 0 \/ ([\d.]+)\)/g)]
      .filter((m) => !m[1])
      .map((m) => Number(m[2]));
    expect(alphas.length).toBeGreaterThan(1);
    // Each says how dark that part is where only it falls; all of them over each
    // other, it was black (0.98) for a lamp that gives a quarter of the light here.
    const all = 1 - alphas.reduce((left, a) => left * (1 - a), 1);
    // (Where it comes out, past the card's far edge.)
    const e = 1 / (1 + (240 / 90) ** 2) ** 1.5;
    const without = 1 - 0.12 / (1 - 0.88 * Math.exp(-2 * e));
    expect(all).toBeLessThan(without + 0.08);
    expect(all).toBeGreaterThan(0.12);
  });
});

describe("a card's shadow by night, by a lamp over it", () => {
  it("is as dark as what the lamp gives at the card's edge, not in its middle", () => {
    const lamp = resolveLight({
      type: "point",
      x: 500,
      y: 300,
      height: 150,
      shadowColor: "#102040",
    });
    const box = { cx: 500, cy: 310, halfW: 400, halfH: 200, z: 10, receiverZ: 0, opacity: 1 };
    const view = { scrollX: 0, scrollY: 0, width: 900, height: 640, night: 1 };
    const css = lampShadow(box, [lamp], null, view);
    // (Black: by night a shadow is only the lack of the lamp.)
    const alpha = Number(/rgb\(0 0 0 \/ ([\d.]+)\)/.exec(css)?.[1]);
    const share = (d: number) => {
      const e = lamp.type === "point" ? lamp.intensity / (1 + (d / 150) ** 2) ** 1.5 : 0;
      return 1 - 0.12 / (1 - 0.88 * Math.exp(-2 * e));
    };
    expect(alpha).toBeLessThan(share(0) - 0.05);
    expect(Math.abs(alpha - share(210))).toBeLessThan(0.05);
  });
});

describe("sharesOf (what each pool's veil keeps among others)", () => {
  it("is all of it for one alone, or beside one it only touches", () => {
    expect(sharesOf([[0, 0, 100]])).toEqual([1]);
    expect(
      sharesOf([
        [0, 0, 100],
        [200, 0, 100],
      ]),
    ).toEqual([1, 1]);
  });

  it("is an even part for lights in the same place", () => {
    expect(sharesOf(Array.from({ length: 4 }, () => [50, 50, 100] as const))).toEqual([
      0.25, 0.25, 0.25, 0.25,
    ]);
  });

  it("counts a small one for the part of a large one it covers", () => {
    const [lamp = 0, button = 0] = sharesOf([
      [0, 0, 700],
      [100, 0, 140],
    ]);
    expect(lamp).toBeGreaterThan(0.96);
    expect(button).toBeLessThan(0.6); // all of it is in the lamp's
  });

  it("counts no light twice, nor those without a place", () => {
    const tube = { type: "tube" } as unknown as Light;
    expect(
      sharesOf([
        [0, 0, 100, tube],
        [50, 0, 100, tube],
        [0, 0, 0],
      ]),
    ).toEqual([1, 1, 1]);
  });

  it("leaves a coloured lamp all of its veil beside a white one", () => {
    const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
    const at = (color: string) =>
      resolveLight({ type: "point", x: 500, y: 400, radius: 300, color });
    const alone = tintLayer([at("#ff4400")], 0, view, null);
    expect(tintLayer([at("#ff4400"), at("#ffffff")], 0, view, null)).toBe(alone);
    expect(tintLayer([at("#ff4400"), at("#ff4400")], 0, view, null)).not.toContain(
      /background[^;]*/.exec(alone)?.[0] ?? "",
    );
  });
});

describe("lampShadow by night (roadmap 107.2)", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const lamp = resolveLight({ type: "point", x: 300, y: 300, height: 200, radius: 900 });
  const card = { cx: 200, cy: 300, halfW: 50, halfH: 30, z: 10, receiverZ: 0, opacity: 1 };
  const dark = (lights: Light[], night: number, box = card) =>
    Number(/\/ ([\d.]+)\)/.exec(lampShadow(box, lights, null, { ...view, night }))?.[1]);

  it("takes away what this lamp gives of the room's light", () => {
    const day = dark([lamp], 0);
    // It is all that lights the room: what it doesn't reach is as dark as that gets.
    expect(dark([lamp], 1)).toBeGreaterThan(Math.max(day, 0.75));
    expect(dark([lamp], 0.5)).toBeCloseTo((day + dark([lamp], 1)) / 2, 1);
    // A sky lights it as well, and then a second lamp does.
    const sky = resolveLight({ type: "ambient", strength: 0.5 });
    expect(dark([lamp, sky], 1)).toBeLessThan(0.45);
    expect(dark([lamp, { ...lamp }], 1)).toBeLessThan(dark([lamp], 1) / 2);
  });
  it("and of a field that is cut in the same", () => {
    const field = { ...card, z: 7, receiverZ: 10 };
    expect(lampShadow(field, [lamp], null, { ...view, night: 1 })).toMatch(/^inset /);
    expect(dark([lamp], 1, field)).toBeGreaterThan(0.75);
  });
});
