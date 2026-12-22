import { describe, expect, it } from "vitest";
import { type Light, resolveLight } from "./light.ts";
import { createStartUps, START_MS, type StartUp, startLevel } from "./start-up.ts";

const KINDS = Object.keys(START_MS) as StartUp[];
const lamp = (more: object = {}): Light =>
  resolveLight({ type: "point", x: 0, y: 0, intensity: 1, strength: 0.5, ...more });

describe("startLevel", () => {
  it.each(KINDS)("%s goes from out to full and stays there", (kind) => {
    expect(startLevel(kind, 0)).toBe(0);
    expect(startLevel(kind, START_MS[kind])).toBe(1);
    expect(startLevel(kind, 1e6)).toBe(1);
    // No jump at the end.
    expect(startLevel(kind, START_MS[kind] - 1)).toBeGreaterThan(0.98);
  });
  it.each(KINDS)("%s flashes at most three times in a second (WCAG 2.3.1)", (kind) => {
    // A flash: up and back down by a tenth of full brightness or more.
    let flashes = 0;
    let rising = true;
    let turn = 0; // the highest (rising) or lowest (falling) since the last turn
    for (let ms = 0; ms <= START_MS[kind]; ms++) {
      const k = startLevel(kind, ms);
      if (rising ? k > turn : k < turn) turn = k;
      else if (Math.abs(k - turn) >= 0.1) {
        if (rising) flashes++;
        rising = !rising;
        turn = k;
      }
    }
    expect(flashes).toBeLessThanOrEqual(3);
    expect(flashes > 0).toBe(kind === "neon");
  });
});

describe("createStartUps", () => {
  it("holds a light out until it may be seen, then brings it on once", () => {
    const s = createStartUps();
    const list = [lamp({ startUp: "fade" })];
    expect(s.at(list, 100, 500)[0]?.intensity).toBe(0);
    expect(s.at(list, 900, 500)[0]?.intensity).toBeCloseTo(0.5);
    expect(s.busy).toBe(true);
    expect(s.at(list, 1300, 500)[0]).toBe(list[0]);
    expect(s.busy).toBe(false);
  });
  it("waits for its delay", () => {
    const s = createStartUps();
    const list = [lamp({ startUp: "fade" }), lamp({ startUp: "fade", delay: 1000 })];
    s.at(list, 0, 0);
    const [a, b] = s.at(list, 900, 0);
    expect([a?.intensity, b?.intensity]).toEqual([1, 0]);
    expect(s.busy).toBe(true);
    s.at(list, 1800, 0);
    expect(s.busy).toBe(false);
  });
  it("doesn't start over when it moves, and does after it was out", () => {
    const s = createStartUps();
    s.at([lamp({ startUp: "neon" })], 0, 0);
    const moved = lamp({ startUp: "neon", x: 50, color: "#ff0000" });
    expect(s.at([moved], 5000, 0)[0]).toBe(moved);
    s.at([{ ...moved, strength: 0, intensity: 0 }], 6000, 0);
    expect(s.at([moved], 7000, 0)[0]?.intensity).toBe(0);
  });
  it("knows a light again in another place of the list", () => {
    const s = createStartUps();
    const sky = resolveLight({ type: "ambient" });
    const [neon, bulb] = [lamp({ startUp: "neon" }), lamp({ startUp: "bulb" })];
    s.at([sky, neon], 0, 0);
    s.at([sky, neon], 5000, 0);
    // A light put before it, and the sky gone: still on. The new one starts.
    const [a, b] = s.at([bulb, neon], 6000, 0);
    expect([a?.intensity, b?.intensity]).toEqual([0, 1]);
    expect(s.at([neon, sky, bulb], 9000, 0)[0]).toBe(neon);
    // Two of a kind: the second is new.
    const two = s.at([neon, neon], 9100, 0);
    expect(two.map((l) => l.intensity)).toEqual([1, 0]);
  });
  it("starts a bulb red, and keeps a little haze so its shader stays", () => {
    const s = createStartUps();
    const list = [lamp({ startUp: "bulb", color: "#ffffff", haze: 0.5 })];
    expect(s.at(list, 0, 0)[0]?.haze).toBeCloseTo(0.005);
    const [r, , b] = (s.at(list, 90, 0)[0]?.color.match(/\d+/g) ?? []).map(Number);
    expect(r).toBe(255);
    expect(b).toBeLessThan(80);
  });
});
