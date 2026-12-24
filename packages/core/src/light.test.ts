import { describe, expect, it } from "vitest";
import { animateLight, FLICKER_JITTER } from "./animate-light.ts";
import { beamPoint, beamReach, OUTLINE_SLOTS, packBeam } from "./beam.ts";
import {
  BACKLIGHT_HEIGHT,
  BACKLIGHT_REACH,
  ELEMENT_LIGHT_LIFT,
  ELEMENT_LIGHT_REACH,
  elementLight,
} from "./element-light.ts";
import {
  type AreaLight,
  type BeamLight,
  DEFAULT_AREA_LIGHT,
  DEFAULT_BEAM_LIGHT,
  DEFAULT_LIGHT,
  DEFAULT_SPOT_LIGHT,
  DEFAULT_TUBE_LIGHT,
  falloff,
  isAnimated,
  kelvinColor,
  LIGHT_FLOATS,
  LIGHT_KIND,
  LIGHT_SHAPE_FLOATS,
  type Light,
  type LightInput,
  MAX_LIGHTS,
  MAX_SHADOW_SCALE,
  nightPool,
  packLights as pack,
  resolveLight,
  SKY_SHIFT,
  type SpotLight,
  shadowStep,
  skyShadow,
  skyShift,
  spotCone,
  spotReach,
  type TubeLight,
  warmFade,
} from "./light.ts";
import {
  areaShape,
  areaSize,
  BAR_HALF_LENGTH,
  edgeBar,
  packLong,
  tubeShape,
} from "./long-lights.ts";
import { parseColor } from "./material.ts";
import { packExtras, packPattern, patternDistance } from "./pack-extras.ts";
import { lightPoint, pointShadow } from "./shadow.ts";

const light = (angle: number, elevation: number) => ({ ...DEFAULT_LIGHT, angle, elevation });

/** With the lights that have a length, as once their code is here. */
const packLights = (...[a, b, c, d, e, f, g, h]: Parameters<typeof pack>) =>
  pack(a, b, c, d, e, f, g, h, packLong);

describe("shadowStep", () => {
  it("points along the CSS angle (0 = up, clockwise)", () => {
    const [ux, uy] = shadowStep(light(0, 45));
    expect(ux).toBeCloseTo(0);
    expect(uy).toBeCloseTo(-1);
    const [rx, ry] = shadowStep(light(90, 45));
    expect(rx).toBeCloseTo(1);
    expect(ry).toBeCloseTo(0);
  });

  it("casts the default light's shadows toward the bottom-right", () => {
    const [x, y] = shadowStep(DEFAULT_LIGHT);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
    expect(x).toBeCloseTo(y);
  });

  it("has length cot(elevation): 1 at 45°, 0 overhead, longer when low", () => {
    expect(Math.hypot(...shadowStep(light(135, 45)))).toBeCloseTo(1);
    expect(Math.hypot(...shadowStep(light(135, 90)))).toBeCloseTo(0);
    expect(Math.hypot(...shadowStep(light(135, 20)))).toBeCloseTo(1 / Math.tan(Math.PI / 9));
  });

  it("clamps elevation so a horizon-level sun stays finite", () => {
    expect(Number.isFinite(Math.hypot(...shadowStep(light(135, 0))))).toBe(true);
  });
});

describe("pointShadow", () => {
  const box = { cx: 200, cy: 100, halfW: 50, halfH: 20, radius: 8 };
  const lamp = (lx: number, ly: number, height: number, size = 0) => ({ lx, ly, height, size });

  it("a lamp straight above casts a centred, slightly larger shadow", () => {
    // Occluder 10 px up, lamp 110 px up: scale (110 − 0) / (110 − 10) = 1.1.
    const s = pointShadow(lamp(200, 100, 110), box, 10, 0);
    expect(s?.cx).toBeCloseTo(200);
    expect(s?.cy).toBeCloseTo(100);
    expect(s?.halfW).toBeCloseTo(55);
    expect(s?.halfH).toBeCloseTo(22);
    expect(s?.radius).toBeCloseTo(8.8);
  });

  it("points away from the lamp, further for higher occluders", () => {
    const low = pointShadow(lamp(0, 100, 200), box, 10, 0);
    const high = pointShadow(lamp(0, 100, 200), box, 40, 0);
    expect(low?.cx).toBeGreaterThan(200); // lamp is to the left: shadow goes right
    expect(high?.cx).toBeGreaterThan(low?.cx ?? 0);
    expect(low?.cy).toBeCloseTo(100); // no vertical offset from a level lamp
  });

  it("matches similar triangles: a ray through the occluder's edge lands on the shadow's edge", () => {
    const l = lamp(0, 0, 300);
    const s = pointShadow(l, box, 30, 5);
    // Ray from (0, 0, 300) through the occluder's right edge (250, 100, 30).
    const t = (300 - 5) / (300 - 30);
    expect((s?.cx ?? 0) + (s?.halfW ?? 0)).toBeCloseTo(250 * t);
  });

  it("softens with lamp size and with the height gap", () => {
    const near = pointShadow(lamp(0, 0, 300, 100), box, 10, 5);
    const far = pointShadow(lamp(0, 0, 300, 100), box, 10, 0);
    const smallLamp = pointShadow(lamp(0, 0, 300, 20), box, 10, 0);
    expect(far?.sigma).toBeCloseTo((100 * 10) / 290);
    expect(near?.sigma).toBeLessThan(far?.sigma ?? 0);
    expect(smallLamp?.sigma).toBeLessThan(far?.sigma ?? 0);
  });

  it("casts nothing when the lamp isn't above the occluder, or nothing is below", () => {
    expect(pointShadow(lamp(0, 0, 10), box, 10, 0)).toBeNull();
    expect(pointShadow(lamp(0, 0, 100), box, 10, 10)).toBeNull();
  });

  it("caps the scale for a lamp just above the occluder", () => {
    const s = pointShadow(lamp(200, 100, 100), box, 99.9, 0);
    expect(s?.halfW).toBeCloseTo(50 * MAX_SHADOW_SCALE);
  });
});

describe("falloff", () => {
  it("is 1 at the light, 0 at the radius, and smooth in between", () => {
    expect(falloff(0, 100)).toBe(1);
    expect(falloff(100, 100)).toBe(0);
    expect(falloff(150, 100)).toBe(0);
    expect(falloff(50, 100)).toBeCloseTo(0.5625); // (1 − 0.25)²
  });
  it("never fades with radius 0", () => {
    expect(falloff(1e6, 0)).toBe(1);
  });
});

describe("resolveLight", () => {
  it("fills in defaults per type; no type means directional", () => {
    expect(resolveLight({ angle: 90 })).toEqual({ ...DEFAULT_LIGHT, angle: 90 });
    const p = resolveLight({ type: "point", x: 5 });
    expect(p.type).toBe("point");
    expect(p.type === "point" && p.height).toBeGreaterThan(0);
  });
});

describe("packLights", () => {
  it("packs kinds, positions and the cursor's viewport flag", () => {
    const { data, count } = packLights(
      [
        resolveLight({}),
        resolveLight({ type: "point", x: 10, y: 20 }),
        resolveLight({ type: "cursor" }),
      ],
      { x: 300, y: 40 },
    );
    expect(count).toBe(3);
    expect(data[4]).toBe(0); // directional kind
    expect([data[LIGHT_FLOATS], data[LIGHT_FLOATS + 1], data[LIGHT_FLOATS + 3]]).toEqual([
      10, 20, 0,
    ]);
    expect(data[LIGHT_FLOATS + 4]).toBe(1); // positioned kind
    expect([
      data[2 * LIGHT_FLOATS],
      data[2 * LIGHT_FLOATS + 1],
      data[2 * LIGHT_FLOATS + 3],
    ]).toEqual([300, 40, 1]);
  });

  it("packs ambient light as an overhead light: no offset, blur = gap × spread", () => {
    const { data } = packLights(
      [resolveLight({ type: "ambient", spread: 0.8, strength: 0.3 })],
      null,
    );
    expect([data[0], data[1]]).toEqual([0, 0]);
    expect(data[4]).toBe(LIGHT_KIND.ambient);
    expect(data[5]).toBeCloseTo(0.3);
    expect(data[6]).toBeCloseTo(0.8);
    expect(data[3]).toBe(0); // no sky lift unless set (the scene sets it per theme)
  });

  it("packs a light's shadow colour (black if unset)", () => {
    const at = (shadowColor?: string) =>
      Array.from(
        packLights([resolveLight(shadowColor ? { shadowColor } : {})], null).data.slice(13, 16),
      );
    expect(at()).toEqual([0, 0, 0]);
    const [r, g, b] = at("#0a1226");
    expect(r).toBeCloseTo(10 / 255);
    expect(g).toBeCloseTo(18 / 255);
    expect(b).toBeCloseTo(38 / 255);
  });

  it("packs an ambient light's sky lift, clamped to 0..1", () => {
    const lift = (v: number) =>
      packLights([resolveLight({ type: "ambient", lift: v })], null).data[3];
    expect(lift(0.5)).toBeCloseTo(0.5);
    expect(lift(3)).toBe(1);
    expect(lift(-1)).toBe(0);
  });

  it("leaves out a cursor light until the pointer has a position, and caps the count", () => {
    expect(packLights([resolveLight({ type: "cursor" })], null).count).toBe(0);
    const many = Array.from({ length: MAX_LIGHTS + 3 }, () => resolveLight({}));
    expect(packLights(many, null).count).toBe(MAX_LIGHTS);
  });

  it("packs no more than the cap (an unplaced cursor isn't counted)", () => {
    const many = Array.from({ length: MAX_LIGHTS + 3 }, () => resolveLight({}));
    expect(packLights(many, null).count).toBe(MAX_LIGHTS);
    const cursor = resolveLight({ type: "cursor" });
    const fits = [cursor, ...many.slice(0, MAX_LIGHTS)];
    expect(packLights(fits, null)).toMatchObject({ count: MAX_LIGHTS });
    expect(packLights([cursor], null).count).toBe(0);
  });
});

describe("lightPoint", () => {
  it("is the light itself for a point light", () => {
    expect(lightPoint({ c: [10, 20], along: [0, 0], halfWidth: 0 }, [500, -3])).toEqual([10, 20]);
  });

  it("is the nearest point of a bar: straight above a point under a horizontal bar", () => {
    const bar = { c: [0, -40], along: [BAR_HALF_LENGTH, 0], halfWidth: 0 } as const;
    const [x, y] = lightPoint(bar, [321, 700]);
    expect(x).toBeCloseTo(321, 6);
    expect(y).toBe(-40);
  });

  it("stops at a segment's ends, and clamps across a panel's width", () => {
    const tube = { c: [100, 100], along: [50, 0], halfWidth: 0 } as const;
    expect(lightPoint(tube, [400, 130])).toEqual([150, 100]);
    expect(lightPoint(tube, [120, 130])).toEqual([120, 100]);
    const panel = { c: [100, 100], along: [50, 0], halfWidth: 20 } as const;
    expect(lightPoint(panel, [120, 110])).toEqual([120, 110]); // inside: itself
    expect(lightPoint(panel, [400, 300])).toEqual([150, 120]); // outside: the corner
  });
});

describe("overhead light", () => {
  it("packs a viewport-fixed bar above the top edge", () => {
    const { data, shapes, count } = packLights(
      [resolveLight({ type: "overhead", offset: 30, height: 450 })],
      null,
    );
    expect(count).toBe(1);
    const want = [0, -30, 450, 1, LIGHT_KIND.positioned, 0.45, 120, 1400];
    for (const [i, v] of want.entries()) expect(data[i]).toBeCloseTo(v, 5);
    expect([...shapes.slice(0, 4)]).toEqual([BAR_HALF_LENGTH, 0, 0, 0]);
  });
});

describe("edge light", () => {
  it("places a bar along each viewport edge, outside it by `offset`", () => {
    const view = { width: 1280, height: 720 };
    expect(edgeBar("left", 10, view)).toEqual({ c: [-10, 0], along: [0, BAR_HALF_LENGTH] });
    expect(edgeBar("top", 0, null)).toEqual({ c: [0, 0], along: [BAR_HALF_LENGTH, 0] });
    expect(edgeBar("right", 10, view)).toEqual({ c: [1290, 0], along: [0, BAR_HALF_LENGTH] });
    expect(edgeBar("bottom", 0, view)).toEqual({ c: [0, 720], along: [BAR_HALF_LENGTH, 0] });
  });

  it("leaves out right and bottom edges until the viewport size is known", () => {
    const right = resolveLight({ type: "edge", side: "right" });
    expect(packLights([right], null).count).toBe(0);
    const { data, shapes, count } = packLights([right], null, undefined, undefined, {
      width: 800,
      height: 600,
    });
    expect(count).toBe(1);
    expect([data[0], data[1], data[2], data[3]]).toEqual([800, 0, 160, 1]);
    expect([...shapes.slice(0, 2)]).toEqual([0, BAR_HALF_LENGTH]);
  });
});

describe("area light", () => {
  const area = (fields: Partial<AreaLight>): AreaLight => ({ ...DEFAULT_AREA_LIGHT, ...fields });

  it("is a panel: width along its angle, depth across, centred on (x, y)", () => {
    const flat = areaShape(area({ x: 50, y: 60, width: 200, depth: 80 }));
    expect(flat).toEqual({ c: [50, 60], along: [100, 0], halfWidth: 40 });
    const turned = areaShape(area({ width: 200, depth: 80, angle: 90 }));
    expect(turned.along[0]).toBeCloseTo(0, 9);
    expect(turned.along[1]).toBeCloseTo(100, 9); // clockwise: width now runs down
    // Under the panel a point is lit from straight above; outside, from the
    // panel's nearest edge.
    expect(lightPoint(flat, [70, 50])).toEqual([70, 50]);
    expect(lightPoint(flat, [400, 60])).toEqual([150, 60]);
  });

  it("softens from its size: (width + depth) / 4 unless `size` is set", () => {
    expect(areaSize(area({ width: 320, depth: 160 }))).toBe(120);
    expect(areaSize(area({ size: 30 }))).toBe(30);
  });

  it("packs as a positioned light with a panel shape", () => {
    const { data, shapes } = packLights(
      [resolveLight({ type: "area", x: 10, y: 20, width: 100, depth: 40, height: 250 })],
      null,
    );
    expect([data[0], data[1], data[2], data[3], data[4], data[6]]).toEqual([
      10,
      20,
      250,
      0,
      LIGHT_KIND.positioned,
      35,
    ]);
    expect([...shapes.slice(0, 3)]).toEqual([50, 0, 20]);
  });
});

describe("spot lights", () => {
  const spot = (fields: Partial<SpotLight>): SpotLight => ({ ...DEFAULT_SPOT_LIGHT, ...fields });

  it("points straight down by default, at its target when given", () => {
    expect(spotCone(spot({})).axis).toEqual([0, 0, -1]);
    const aimed = spotCone(spot({ x: 0, y: 0, height: 300, target: { x: 400, y: 0 } }));
    expect(aimed.axis[0]).toBeCloseTo(0.8);
    expect(aimed.axis[2]).toBeCloseTo(-0.6);
    expect(aimed.cosInner).toBeGreaterThan(aimed.cosOuter);
  });

  it("lights its cone, not past it, with a smooth edge", () => {
    // 400 px up, a 25° cone: the pool's radius on the page is 400·tan 25° ≈ 187 px.
    const s = spot({ x: 0, y: 0, height: 400, cone: 25, feather: 0.3 });
    expect(spotReach(s, 0, 0)).toBe(1);
    expect(spotReach(s, 100, 0)).toBe(1);
    expect(spotReach(s, 200, 0)).toBe(0);
    const edge = spotReach(s, 170, 0);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
    // Higher surfaces are nearer the lamp: the cone is narrower there.
    expect(spotReach(s, 160, 0, 120)).toBeLessThan(spotReach(s, 160, 0, 0));
  });

  it("packs its cone into the second shape vec4, and no bar", () => {
    const { data, shapes, count } = packLights([spot({ x: 10, y: 20, cone: 30 })], null);
    expect(count).toBe(1);
    expect([...data.slice(0, 5)]).toEqual([10, 20, 400, 0, LIGHT_KIND.positioned]);
    expect([...shapes.slice(0, 3)]).toEqual([0, 0, 0]); // a point: no bar
    expect(shapes[4]).toBeCloseTo(0);
    expect(shapes[6]).toBeCloseTo(-1);
    expect(shapes[7]).toBeCloseTo(Math.cos(Math.PI / 6));
    expect(shapes[3]).toBeGreaterThan(shapes[7] ?? 1); // cos(inner) > cos(outer)
    expect(LIGHT_SHAPE_FLOATS).toBe(16); // bar, spot, gobo, glow;
  });
});

describe("tube lights", () => {
  const tube = (fields: Partial<TubeLight>): TubeLight => ({ ...DEFAULT_TUBE_LIGHT, ...fields });

  it("is a bar between its ends, lit from the nearest point", () => {
    const shape = tubeShape(tube({ x1: 100, y1: 50, x2: 100, y2: 250 }));
    expect(shape).toEqual({ c: [100, 150], along: [0, 100], halfWidth: 0 });
    // Beside the tube: straight across. Past an end: from that end.
    expect(lightPoint(shape, [300, 120])).toEqual([100, 120]);
    expect(lightPoint(shape, [100, 400])).toEqual([100, 250]);
  });

  it("packs its centre, its own size, and its colour", () => {
    const { data, shapes } = packLights([tube({ x1: 0, y1: 10, x2: 200, y2: 10, size: 5 })], null);
    expect([...data.slice(0, 7)]).toEqual([100, 10, 120, 0, LIGHT_KIND.positioned, 0.5, 5]);
    expect([...shapes.slice(0, 3)]).toEqual([100, 0, 0]);
    expect(data[8]).toBe(1); // #ff4fd8: red full
    expect(data[9]).toBeLessThan(0.5);
  });

  it("stays a bar when its ends meet", () => {
    expect(tubeShape(tube({ x1: 5, y1: 5, x2: 5, y2: 5 })).along).toEqual([0.01, 0]);
  });
});

describe("element lights", () => {
  const slab = {
    x: 100,
    y: 200,
    width: 80,
    height: 40,
    radius: 8,
    z: 12,
    light: [1, 0.5, 0] as const,
  };

  it("is a panel over the element, lifted above its top, in its colour", () => {
    const l = elementLight(slab);
    expect(l).toMatchObject({ type: "area", x: 140, y: 220, width: 80, depth: 40, angle: 0 });
    expect(l.height).toBe(12 + ELEMENT_LIGHT_LIFT);
    expect(l.radius).toBe(ELEMENT_LIGHT_REACH + 120);
    expect(l.color).toBe("#ff8000");
    expect(elementLight({ ...slab, rotation: Math.PI / 2 }).angle).toBeCloseTo(90);
  });

  it("hides under the element with data-backlight: halfway up, a shorter reach", () => {
    const l = elementLight({ ...slab, lightBehind: true });
    // The panel is the box less its 8 px corners; the reach adds them back.
    expect(l).toMatchObject({ type: "area", x: 140, y: 220, width: 64, depth: 24 });
    expect(l.height).toBe(12 * BACKLIGHT_HEIGHT);
    expect(l.height).toBeLessThan(slab.z);
    expect(l.radius).toBe(BACKLIGHT_REACH + 30 + 8);
    // A round element: a (1 px) point of light at its centre, a round halo.
    const round = elementLight({ ...slab, height: 80, radius: 999, lightBehind: true });
    expect([round.width, round.depth]).toEqual([1, 1]);
    expect(elementLight({ ...slab, z: 0, lightBehind: true }).height).toBe(1);
  });

  it("packs its slab (negated) so it doesn't shadow itself, in viewport px if fixed", () => {
    const l = elementLight(slab);
    const doc = packLights(
      [l],
      null,
      undefined,
      undefined,
      null,
      new Map([[l, { slab: 4, fixed: false }]]),
    );
    expect(doc.shapes[3]).toBe(-5);
    expect(doc.data[3]).toBe(0);
    const fixed = packLights(
      [l],
      null,
      undefined,
      undefined,
      null,
      new Map([[l, { slab: 0, fixed: true }]]),
    );
    expect(fixed.shapes[3]).toBe(-1);
    expect(fixed.data[3]).toBe(1);
  });
});

describe("sky gradient", () => {
  it("slides the sky's shadows down the screen, clamped to 0..1", () => {
    const sky = resolveLight({ type: "ambient" });
    expect(sky.type === "ambient" && skyShift(sky)).toBe(0);
    const graded = { ...sky, type: "ambient" as const, spread: 1, gradient: 1 };
    expect(skyShift(graded)).toBe(SKY_SHIFT);
    expect(skyShift({ ...graded, gradient: 3 })).toBe(SKY_SHIFT);
    expect(skyShift({ ...graded, gradient: 0.5 })).toBeCloseTo(SKY_SHIFT / 2);
    const { data } = packLights([graded], null);
    expect(data[0]).toBe(0);
    expect(data[1]).toBeCloseTo(SKY_SHIFT);
  });
});

describe("flicker and pulse", () => {
  const lamp = resolveLight({ type: "point", x: 100, y: 100, strength: 0.6, intensity: 1 });

  it("leaves steady lights alone", () => {
    expect(isAnimated(lamp)).toBe(false);
    expect(animateLight(lamp, 3.2)).toBe(lamp);
  });

  it("flickers within [1 − amount, 1], irregularly, and the flame sways", () => {
    const candle = { ...lamp, flicker: 0.4 };
    expect(isAnimated(candle)).toBe(true);
    const ks = Array.from({ length: 200 }, (_, i) => animateLight(candle, i / 60).strength / 0.6);
    expect(Math.min(...ks)).toBeGreaterThanOrEqual(0.6 - 1e-9);
    expect(Math.max(...ks)).toBeLessThanOrEqual(1 + 1e-9);
    expect(Math.max(...ks) - Math.min(...ks)).toBeGreaterThan(0.2); // it really moves
    const at = animateLight(candle, 0.3);
    expect(at.type === "point" && Math.abs(at.x - 100)).toBeLessThanOrEqual(FLICKER_JITTER * 0.4);
  });

  it("pulses once per period, full at the start, deepest halfway", () => {
    const neon = { ...lamp, pulse: 0.5, pulsePeriod: 2 };
    expect(animateLight(neon, 0).intensity).toBeCloseTo(1);
    expect(animateLight(neon, 1).intensity).toBeCloseTo(0.5);
    expect(animateLight(neon, 2).intensity).toBeCloseTo(1);
    const still = animateLight(neon, 1);
    expect(still.type === "point" && still.x).toBe(100); // a pulse doesn't move it
  });
});

describe("parallax sun (roadmap 4.7)", () => {
  it("packs as a viewport-fixed lamp whose shadows match the sun's at the centre", () => {
    const sun = resolveLight({
      type: "directional",
      angle: 180,
      elevation: 45,
      softness: 0.1,
      parallax: 0.5,
    });
    const { data } = packLights([sun], null, undefined, undefined, { width: 1000, height: 800 });
    const [sx, sy] = shadowStep(sun as Parameters<typeof shadowStep>[0]);
    const h = 800 / 0.5;
    expect(data[2]).toBeCloseTo(h);
    expect(data[3]).toBe(1); // viewport px
    // Positioned, + 0.25: no day pool (it is still a sun).
    expect(data[4]).toBe(LIGHT_KIND.positioned + 0.25);
    expect(data[0]).toBeCloseTo(500 - sx * h);
    expect(data[1]).toBeCloseTo(400 - sy * h);
    expect(data[6]).toBeCloseTo(0.1 * h);
  });
  it("stays a plain sun without parallax or before the viewport is known", () => {
    const sun = resolveLight({ type: "directional", parallax: 0.5 });
    expect(packLights([sun], null).data[4]).toBe(LIGHT_KIND.directional);
    const plain = resolveLight({ type: "directional" });
    expect(
      packLights([plain], null, undefined, undefined, { width: 1000, height: 800 }).data[4],
    ).toBe(LIGHT_KIND.directional);
  });
});

describe("nightPool", () => {
  it("is 1 under the lamp and half at about 0.77 × its height", () => {
    expect(nightPool(0, 120)).toBe(1);
    expect(nightPool(0.766 * 120, 120)).toBeCloseTo(0.5, 2);
  });
  it("falls off as the inverse cube far away (inverse square × cosine)", () => {
    const ratio = nightPool(2000, 100) / nightPool(4000, 100);
    expect(ratio).toBeCloseTo(8, 0);
  });
  it("makes a lower lamp's pool smaller", () => {
    expect(nightPool(200, 60)).toBeLessThan(nightPool(200, 240));
  });
});

describe("warmFade", () => {
  it("leaves the core and a light without warmth alone", () => {
    expect(warmFade([1, 1, 1], 1, 1)).toEqual([1, 1, 1]);
    expect(warmFade([1, 0.8, 0.6], 0, 0.1)).toEqual([1, 0.8, 0.6]);
  });
  it("goes amber toward the edge: blue drops fastest, red stays", () => {
    const [r, g, b] = warmFade([1, 1, 1], 1, 0);
    expect(r).toBe(1);
    expect(g).toBeCloseTo(0.6);
    expect(b).toBeCloseTo(0.25);
  });
});

describe("packLights: glare and warmth", () => {
  it("pack where a tube's running light is", () => {
    const tube = resolveLight({ type: "tube", chase: 4 });
    expect(isAnimated(tube)).toBe(true);
    const at = (t: number) =>
      packLights([animateLight(tube, t)], null, ...NONE, packExtras).shapes[3];
    expect([at(0), at(1), at(4), at(7)]).toEqual([1, 1.25, 1, 1.75]);
    expect(packLights([resolveLight({ type: "tube" })], null, ...NONE, packExtras).shapes[3]).toBe(
      0,
    );
  });
  it("put the glare's size and the second colour in the light's shape slot", () => {
    const tube = resolveLight({ type: "tube", size: 40, glare: 0.5, colorEnd: "#0102ff" });
    const { shapes } = packLights([tube], null, ...NONE, packExtras);
    expect([...shapes.slice(12, 16)]).toEqual([20, 140, 1.5, 1 + 0x0102ff]);
    // Their shaders aren't there yet either, before this code is.
    expect([...packLights([tube], null).shapes.slice(12, 16)]).toEqual([0, 0, 0, 0]);
  });
  it("pack into a positioned light's geom.w beside its viewport flag", () => {
    const { data } = packLights([resolveLight({ type: "cursor", glare: 0.5, warmth: 0.25 })], {
      x: 10,
      y: 20,
    });
    const w = data[3] ?? 0;
    const code = Math.floor(w / 2);
    expect(w - 2 * code).toBe(1); // the cursor is in viewport px
    expect((code % 1001) / 1000).toBe(0.5);
    expect(Math.floor(code / 1001) / 1000).toBe(0.25);
  });
});

describe("skyShadow", () => {
  it("is null under a white sky or none", () => {
    expect(skyShadow([resolveLight({ type: "ambient" })])).toBeNull();
    expect(skyShadow([resolveLight({ type: "directional", color: "#ffb36b" })])).toBeNull();
  });
  it("takes a coloured sky's hue, darkening least in it", () => {
    const c = parseColor(skyShadow([resolveLight({ type: "ambient", color: "#8fa8ff" })]));
    expect(c?.[0]).toBe(0);
    expect(c?.[2] ?? 0).toBeGreaterThan(0.3);
    expect(c?.[2] ?? 0).toBeGreaterThan(c?.[1] ?? 0);
  });
  it("is diluted by white sky lights, by strength", () => {
    const blue = resolveLight({ type: "ambient", color: "#8fa8ff", strength: 0.2 });
    const white = resolveLight({ type: "ambient", strength: 0.6 });
    const alone = parseColor(skyShadow([blue]))?.[2] ?? 0;
    const mixed = parseColor(skyShadow([blue, white]))?.[2] ?? 0;
    expect(mixed).toBeCloseTo(alone / 4, 1);
  });
});

/** packLights' other arguments, left at their defaults. */
const NONE = [undefined, undefined, null, null, null] as const;

describe("patterns (gobos)", () => {
  it("pack as shape + turn, size, distance, phase", () => {
    const [x, size, distance, phase] = packPattern({ shape: "blinds", angle: 90 });
    expect(Math.floor(x)).toBe(2);
    expect(x - 2).toBeCloseTo(0.25);
    expect(size).toBe(28);
    expect(distance).toBe(300);
    expect(phase).toBe(0);
    expect(packPattern({ shape: "window", angle: -90 })[0] - 1).toBeCloseTo(0.75);
  });
  it("packs holes of an outline from the end of the points, and leaves out one without an area", () => {
    const shapes = new Float32Array((MAX_LIGHTS + OUTLINE_SLOTS) * LIGHT_SHAPE_FLOATS);
    const lit = (outline: string) =>
      resolveLight({ type: "directional", pattern: { outline, open: 0.5, size: 40 } });
    const square = lit("M0 0H10V10H0Z");
    packExtras(square, 0, false, shapes, 0);
    packExtras(square, 0, false, shapes, LIGHT_SHAPE_FLOATS);
    packExtras(lit("M0 0H10"), 0, false, shapes, 2 * LIGHT_SHAPE_FLOATS);
    const all = OUTLINE_SLOTS * 8;
    const [shape = 0, size, , where = 0] = shapes.slice(8, 12);
    expect(Math.floor(shape)).toBe(5);
    expect(size).toBe(40);
    // Its first point × 1024 + how many, and its area: half as wide as its cell, a quarter.
    expect(Math.floor(where / 1024)).toBe(all - 4);
    expect(where % 1024).toBeCloseTo(4.25);
    expect(Math.floor((shapes[LIGHT_SHAPE_FLOATS + 11] ?? 0) / 1024)).toBe(all - 8);
    expect(shapes[2 * LIGHT_SHAPE_FLOATS + 8]).toBe(0);
    const last = shapes.slice(-8);
    expect(Math.max(...last)).toBe(0.25);
    expect(Math.min(...last)).toBe(-0.25);
  });
  it("keeps the points of beams and of patterns apart, whichever comes first", () => {
    const round = Array.from({ length: 60 }, (_, i): [number, number] => {
      const a = (i * Math.PI) / 30;
      return [100 * Math.cos(a), 100 * Math.sin(a)];
    });
    const beam = resolveLight({ type: "beam", outline: round, x: 0, y: 0, opening: 400 });
    const sun = resolveLight({ type: "directional", pattern: { outline: round } });
    for (const order of [
      [sun, beam, beam],
      [beam, beam, sun],
    ]) {
      const shapes = new Float32Array((MAX_LIGHTS + OUTLINE_SLOTS) * LIGHT_SHAPE_FLOATS);
      const taken = new Set<number>();
      const { count } = packLights(
        order,
        null,
        undefined,
        shapes,
        null,
        null,
        packBeam,
        packExtras,
      );
      for (let i = 0; i < count; i++) {
        const [, , detail = 0, , , , kind] = shapes.slice(i * LIGHT_SHAPE_FLOATS);
        const code = Math.floor(shapes[i * LIGHT_SHAPE_FLOATS + 11] ?? 0);
        const [first, points] =
          kind === 5 ? [detail % 1024, Math.floor(detail / 1024)] : [code >> 10, code % 1024];
        for (let k = first; k < first + points; k++) {
          expect(taken.has(k)).toBe(false);
          taken.add(k);
        }
      }
      expect(taken.size).toBeGreaterThan(60);
    }
  });
  it("hang near enough to be seen, unless it is said how far", () => {
    const far = (light: object, pattern: object = { shape: "blinds" }) =>
      patternDistance(
        resolveLight({ ...light, pattern } as LightInput) as Exclude<Light, { type: "ambient" }>,
      );
    // Blurred by softness × distance: a fifth of a slat of 28 px.
    expect(far({ type: "directional" }) * 0.6).toBeCloseTo(5.6);
    expect(far({ type: "directional", softness: 0.01 })).toBe(300);
    // By size × distance / (height − distance) under a lamp.
    const d = far({ type: "point", height: 400, size: 160 });
    expect((160 * d) / (400 - d)).toBeCloseTo(5.6);
    expect(far({ type: "directional" }, { shape: "blinds", distance: 120 })).toBe(120);
  });
  it("go in the light's shape slot, and only for lights that cast", () => {
    const sun = resolveLight({ type: "directional", pattern: { shape: "leaves", size: 50 } });
    const sky = resolveLight({ type: "ambient", pattern: { shape: "leaves" } });
    const { shapes } = packLights([sun, sky], null, ...NONE, packExtras);
    expect(shapes[8]).toBe(3);
    expect(shapes[9]).toBe(50);
    expect(shapes[LIGHT_SHAPE_FLOATS + 8]).toBe(0);
  });
  it("move with motion, and only then animate", () => {
    const still = resolveLight({ type: "point", pattern: { shape: "water" } });
    const moving = resolveLight({ type: "point", pattern: { shape: "water", motion: 0.5 } });
    expect(isAnimated(still)).toBe(false);
    expect(isAnimated(moving)).toBe(true);
    expect(animateLight(moving, 4).pattern?.phase).toBe(2);
  });
});

describe("colour temperature", () => {
  const rgb = (k: number) => parseColor(kelvinColor(k)) ?? [];
  it("runs from candle orange through white to sky blue", () => {
    const [cr = 0, cg = 0, cb = 0] = rgb(1800);
    expect(cr).toBe(1);
    expect(cg).toBeLessThan(0.6);
    expect(cb).toBeLessThan(0.15);
    for (const c of rgb(6500)) expect(c).toBeGreaterThan(0.95);
    const [sr = 0, , sb = 0] = rgb(10000);
    expect(sb).toBe(1);
    expect(sr).toBeLessThan(0.85);
  });
  it("sets a light's colour, over one given", () => {
    expect(resolveLight({ type: "point", temperature: 2700, color: "#00ff00" }).color).toBe(
      kelvinColor(2700),
    );
    expect(resolveLight({ type: "point" }).color).toBe("#ffffff");
  });
});

describe("resolveLight's defaults", () => {
  it("come from the light's type; an unknown type is a sun", () => {
    expect(resolveLight({ type: "tube" })).toEqual(DEFAULT_TUBE_LIGHT);
    expect(resolveLight({ type: "spot", x: 5 })).toEqual({ ...DEFAULT_SPOT_LIGHT, x: 5 });
    expect(resolveLight({})).toEqual(DEFAULT_LIGHT);
    expect(resolveLight({ type: "moon" as "point" })).toEqual(DEFAULT_LIGHT);
  });
});

describe("beam light", () => {
  const down: BeamLight = {
    ...DEFAULT_BEAM_LIGHT,
    x: 500,
    y: 100,
    opening: 100,
    spread: 60,
    radius: 800,
  };
  // The lit width at `d` px from the opening: between the points at half
  // the brightness of the middle.
  const width = (l: BeamLight, d: number) => {
    const mid = beamReach(l, 500, 100 + d);
    let w = 0;
    for (let x = 0; x <= 1000; x += 0.5) if (beamReach(l, x, 100 + d) > mid / 2) w += 0.5;
    return w;
  };

  it("is as wide as its opening plus its spread", () => {
    for (const feather of [0, 0.3])
      for (const d of [20, 150, 300]) {
        const want = 100 + 2 * d * Math.tan(Math.PI / 6);
        // The rays at the edges come further, so they are a little dimmer.
        expect(Math.abs(width({ ...down, feather }, d) - want) / want).toBeLessThan(0.08);
      }
  });

  it("goes the way of its angle, and lights nothing behind the opening", () => {
    for (const [angle, dx, dy] of [
      [0, 0, -1],
      [90, 1, 0],
      [180, 0, 1],
      [270, -1, 0],
    ] as const) {
      const l = { ...down, angle };
      expect(beamReach(l, 500 + dx * 100, 100 + dy * 100)).toBeGreaterThan(0.7);
      for (const side of [0, 30, 300])
        expect(beamReach(l, 500 - dx * 5 + dy * side, 100 - dy * 5 + dx * side)).toBe(0);
    }
  });

  it("fades from the opening to nothing at its reach", () => {
    const at = [2, 200, 400, 600, 800].map((d) => beamReach(down, 500, 100 + d));
    expect(at[0]).toBeGreaterThan(0.98);
    expect(at[2]).toBeCloseTo(0.25, 1);
    expect(at[4]).toBe(0);
    expect(at).toEqual([...at].sort((a, b) => b - a));
  });

  it("shines along rays from where its edges would meet", () => {
    // Edges at 30° to each side of a 100 px opening meet 86.6 px behind it.
    const apex = [500, 100 - 50 / Math.tan(Math.PI / 6)] as const;
    const p = [620, 400] as const;
    const [qx, qy] = beamPoint(down, ...p);
    expect(qy).toBeCloseTo(100);
    expect((qx - apex[0]) / (qy - apex[1])).toBeCloseTo((p[0] - apex[0]) / (p[1] - apex[1]));
    // Straight: straight back to the opening.
    expect(beamPoint({ ...down, spread: 0 }, 530, 400)[0]).toBeCloseTo(530);
  });

  const pack = (lights: Light[]) =>
    packLights(
      lights,
      null,
      undefined,
      new Float32Array((MAX_LIGHTS + OUTLINE_SLOTS) * LIGHT_SHAPE_FLOATS),
      null,
      null,
      packBeam,
      packExtras,
    );

  it("packs apart from a spotlight, with no lamp's falloff", () => {
    const { data, shapes } = pack([down]);
    expect(data[7]).toBe(0);
    expect([...shapes.slice(4, 8)].map((v) => Math.round(v * 100) / 100)).toEqual([
      0.58, 800, 1, 0.3,
    ]);
    const spot = pack([{ ...DEFAULT_SPOT_LIGHT, target: { x: 1e5, y: 0 } }]);
    expect(spot.shapes[6]).toBeLessThan(0); // points down: how the shader tells them apart
    // Not drawn before its code is loaded.
    expect(packLights([down], null)).toMatchObject({ count: 0 });
  });

  it("turns a pattern with the beam", () => {
    const turn = (angle: number, own = 0) => {
      const l = { ...down, angle, pattern: { shape: "blinds", angle: own } as const };
      return ((pack([l]).shapes[8] ?? 0) % 1) * 360;
    };
    expect(turn(180)).toBeCloseTo(0);
    expect(turn(270)).toBeCloseTo(90);
    expect(turn(90, 10)).toBeCloseTo(280);
  });

  it("packs outlines one after another, and leaves out what has no room or no area", () => {
    const shape = (outline: BeamLight["outline"]) =>
      resolveLight({ type: "beam", ...(outline && { outline }) });
    const square = shape("M0 0h100v100h-100z");
    const { shapes, count } = pack([square, square]);
    expect(count).toBe(2);
    const at = (i: number) => shapes[i * LIGHT_SHAPE_FLOATS + 2];
    expect([at(0), at(1)]).toEqual([4 * 1024, 4 * 1024 + 4]);
    const start = MAX_LIGHTS * LIGHT_SHAPE_FLOATS;
    expect([...shapes.slice(start, start + 8)]).toEqual([-50, -50, 50, -50, 50, 50, -50, 50]);
    const line = pack([
      shape([
        [0, 0],
        [10, 0],
      ]),
      square,
    ]);
    expect(line.count).toBe(1);
    // Every outline as rich as can be: they share the room there is.
    const circle = shape("M0 0a200 200 0 1 0 400 0a200 200 0 1 0 -400 0z");
    expect(pack(Array(8).fill(circle)).count).toBeGreaterThanOrEqual(2);
  });

  describe("shapes", () => {
    const light = (fields: LightInput) =>
      resolveLight({ x: 500, y: 500, feather: 0, ...fields } as LightInput) as BeamLight;
    // Where the light crosses half its brightness going out from `from`.
    const edge = (l: BeamLight, from: [number, number], dir: [number, number]) => {
      const full = beamReach(l, ...from);
      let d = 0;
      while (d < 600 && beamReach(l, from[0] + dir[0] * d, from[1] + dir[1] * d) > full / 2)
        d += 0.25;
      return d;
    };

    it("ring: lit between its two circles", () => {
      const l = light({ type: "beam", shape: "ring", opening: 200, thickness: 30 });
      expect(beamReach(l, 500, 500)).toBe(0);
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [-0.6, 0.8],
      ] as [number, number][]) {
        const mid: [number, number] = [500 + dx * 85, 500 + dy * 85];
        expect(edge(l, mid, [dx, dy])).toBeCloseTo(15, 0);
        expect(edge(l, mid, [-dx, -dy])).toBeCloseTo(15, 0);
      }
    });

    it("rect: its width, length and corners, and turned", () => {
      const l = light({ type: "beam", shape: "rect", opening: 300, length: 100, corner: 40 });
      expect(edge(l, [500, 500], [1, 0])).toBeCloseTo(150, 0);
      expect(edge(l, [500, 500], [0, 1])).toBeCloseTo(50, 0);
      expect(beamReach(l, 646, 546)).toBe(0); // the rounded corner
      const turned = { ...l, angle: 90 };
      expect(edge(turned, [500, 500], [1, 0])).toBeCloseTo(50, 0);
      expect(edge(turned, [500, 500], [0, 1])).toBeCloseTo(150, 0);
    });

    it("rect with a spread: wider the further along the light", () => {
      const l = light({ type: "beam", shape: "rect", opening: 200, length: 200, spread: 40 });
      const tan = Math.tan(Math.PI / 9);
      expect(edge(l, [500, 420], [1, 0])).toBeCloseTo(100 - 80 * tan, 0);
      expect(edge(l, [500, 580], [1, 0])).toBeCloseTo(100 + 80 * tan, 0);
    });

    it("half: a half circle with its flat side on the opening", () => {
      const l = light({ type: "beam", shape: "half", opening: 200 });
      expect(beamReach(l, 500, 497)).toBe(0);
      expect(edge(l, [500, 502], [0, 1])).toBeCloseTo(98, 0);
      expect(edge(l, [500, 502], [1, 0])).toBeCloseTo(100, 0);
    });

    it("an outline of one's own, scaled and turned", () => {
      // An arrow head pointing down.
      const l = light({ type: "beam", outline: "M0 0L20 0L10 30Z", opening: 200 });
      expect(edge(l, [500, 352], [0, 1])).toBeCloseTo(298, -1);
      expect(edge(l, [500, 500], [1, 0])).toBeCloseTo(50, 0);
      const up = { ...l, angle: 0 };
      expect([beamReach(l, 530, 360), beamReach(up, 530, 360)]).toEqual([1, 0]);
      expect(beamReach(up, 570, 640)).toBeGreaterThan(0.9);
    });

    it("straight, fan and ray are the cone with other settings", () => {
      for (const [shape, spread] of [
        ["straight", 0],
        ["fan", 130],
        ["ray", 3],
      ] as const)
        expect(light({ type: "beam", shape }).spread).toBe(spread);
      expect(light({ type: "beam", shape: "fan", spread: 90 }).spread).toBe(90);
    });
  });
});
