import { MAX_LIGHTS, sunAt } from "penumbra-light";
import { describe, expect, it } from "vitest";
// Internal to the engine (not exported): fills a light's missing fields from its type's defaults.
import { resolveLight } from "../../core/src/light.ts";
import { composeScene, darkness } from "./scene-options.ts";

/** Every key a composed options object may have, from docs/api.md's createScene table. */
const SCENE_KEYS = ["theme", "lights", "night", "floor"];

/** The options survive a JSON round trip, use only known keys and resolve as real lights. */
function valid(options: object) {
  expect(JSON.parse(JSON.stringify(options))).toEqual(options);
  for (const k of Object.keys(options)) expect(SCENE_KEYS).toContain(k);
  const o = options as { lights?: Parameters<typeof resolveLight>[0][]; night?: number };
  expect(o.lights?.length ?? 0).toBeLessThanOrEqual(MAX_LIGHTS);
  for (const l of o.lights ?? []) {
    const resolved = resolveLight(l);
    for (const v of Object.values(resolved)) {
      if (typeof v === "number") expect(Number.isFinite(v)).toBe(true);
    }
  }
  if (o.night !== undefined) expect(o.night).toBeGreaterThanOrEqual(0);
  if (o.night !== undefined) expect(o.night).toBeLessThanOrEqual(1);
}

describe("darkness", () => {
  it("is 0 through the day, 1 at night, and eases between", () => {
    expect(darkness(12)).toBe(0);
    expect(darkness(8)).toBe(0);
    expect(darkness(0)).toBe(1);
    expect(darkness(23)).toBe(1);
    expect(darkness(18)).toBeGreaterThan(0);
    expect(darkness(18)).toBeLessThan(darkness(19));
  });
});

describe("composeScene", () => {
  it("lights a noon street with sunAt's sun and a plain sky", () => {
    const { options, notes } = composeScene({ time: 12, setting: "outdoor" });
    valid(options);
    expect(options.theme).toBe("light");
    expect(options.night).toBeUndefined();
    const [sun, sky] = options.lights ?? [];
    const want = sunAt(12);
    expect(sun).toMatchObject({ type: "directional", color: want.color });
    expect((sun as { angle: number }).angle).toBeCloseTo(want.angle ?? 0, 1);
    expect((sun as { elevation: number }).elevation).toBeCloseTo(want.elevation ?? 0, 1);
    expect(sky).toEqual({ type: "ambient" });
    expect(notes.join(" ")).toMatch(/sunAt\(12\)/);
  });

  it("makes a wet night street: moon, cool sky, warm glaring lamps, gloss", () => {
    const { options } = composeScene({
      time: 23,
      setting: "outdoor",
      dark: true,
      gloss: 0.6,
      lamps: [{ x: 300, y: 200 }],
    });
    valid(options);
    expect(options.theme).toBe("dark");
    expect(options.night).toBe(0.85);
    expect(options.floor).toEqual({ gloss: 0.6 });
    const lights = options.lights ?? [];
    expect(lights[0]).toMatchObject({ type: "directional", color: sunAt(23).color });
    expect(lights[1]).toMatchObject({ type: "ambient", color: "#9db4ff", strength: 0.3 });
    expect(lights[2]).toEqual({
      type: "point",
      x: 300,
      y: 200,
      height: 300,
      temperature: 2700,
      warmth: 0.4,
      glare: 0.25,
    });
  });

  it("brings morning light in through a window on the left, afternoon on the right", () => {
    const morning = composeScene({ time: 9, setting: "indoor" }).options;
    const afternoon = composeScene({ time: 15, setting: "indoor" }).options;
    valid(morning);
    expect(morning.lights?.[0]).toMatchObject({
      type: "edge",
      side: "left",
      color: sunAt(9).color,
    });
    expect(afternoon.lights?.[0]).toMatchObject({ type: "edge", side: "right" });
    expect(morning.lights?.[1]).toEqual({ type: "ambient", gradient: 0.3 });
  });

  it("lights a room at night with its lamps, or a ceiling light without any", () => {
    const lamplit = composeScene({
      time: 22,
      setting: "indoor",
      lamps: [{ x: 100, y: 100, temperature: 1800, height: 200 }],
    }).options;
    valid(lamplit);
    expect(lamplit.night).toBe(0.75);
    expect(lamplit.lights?.map((l) => l.type)).toEqual(["ambient", "point"]);
    expect(lamplit.lights?.[1]).toMatchObject({ temperature: 1800, height: 200 });
    const bare = composeScene({ time: 22, setting: "indoor" });
    valid(bare.options);
    expect(bare.options.lights?.map((l) => l.type)).toEqual(["ambient", "overhead"]);
    expect(bare.notes.join(" ")).toMatch(/ceiling light/);
  });

  it("dims at dusk rather than switching", () => {
    const dusk = composeScene({ time: 18, setting: "outdoor" }).options;
    expect(dusk.night).toBeGreaterThan(0);
    expect(dusk.night).toBeLessThan(0.85);
  });

  it("keeps to the 8-light limit and says what it left out", () => {
    const lamps = Array.from({ length: 10 }, (_, k) => ({ x: k * 100, y: 0 }));
    const { options, notes } = composeScene({ time: 20, setting: "outdoor", lamps });
    valid(options);
    expect(options.lights).toHaveLength(MAX_LIGHTS);
    expect(notes.join(" ")).toMatch(/4 lamp\(s\) left out/);
  });
});

describe("dark pages (roadmap 20.5)", () => {
  it("notes that lamps add their light on a dark page by day", () => {
    const { notes } = composeScene({
      time: 14,
      setting: "indoor",
      dark: true,
      lamps: [{ x: 300, y: 200 }],
    });
    expect(notes[0]).toMatch(/lamps also add their light to the page/);
    const light = composeScene({ time: 14, setting: "indoor", lamps: [{ x: 300, y: 200 }] });
    expect(light.notes[0]).toBe('theme "light".');
  });
});
