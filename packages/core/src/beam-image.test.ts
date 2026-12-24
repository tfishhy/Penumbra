import { describe, expect, it } from "vitest";
import { beamReach } from "./beam.ts";
import { beamGrid, beamImage, longGrid, missingAt, shadeLayer } from "./beam-image.ts";
import { lampShadow, loadBeams, type PoolShape, poolLayer } from "./css-renderer.ts";
import { type BeamLight, type Light, type LightInput, resolveLight } from "./light.ts";

const beam = (fields: Partial<BeamLight>) =>
  resolveLight({ type: "beam", x: 500, y: 100, ...fields } as LightInput) as BeamLight;

describe("a beam as a picture", () => {
  const shapes: Partial<BeamLight>[] = [
    { spread: 50, radius: 600 },
    { shape: "fan", angle: 120 },
    { shape: "ray", angle: 250 },
    { shape: "half", angle: 30 },
    { shape: "ring", spread: 30 },
    { shape: "rect", angle: 45, spread: 20 },
    { outline: "M0 0L20 0L10 30Z", opening: 300, angle: 70 },
  ];
  it.each(shapes)("holds all of its light, where the shader puts it: %o", (fields) => {
    const l = beam(fields);
    const g = beamGrid(l);
    const cell = Math.max(g.width / g.cols, g.height / g.rows);
    let most = 0;
    for (let y = -900; y <= 1300; y += 17)
      for (let x = -700; x <= 1700; x += 17) {
        const want = beamReach(l, x, y, 0.8 * cell);
        const i = Math.floor(((x - l.x - g.x) / g.width) * g.cols);
        const j = Math.floor(((y - l.y - g.y) / g.height) * g.rows);
        const inside = i >= 0 && j >= 0 && i < g.cols && j < g.rows;
        if (!inside) expect(want, `outside its box at ${x}, ${y}`).toBeLessThan(0.01);
        // At the cell's own middle it is the same number.
        else {
          const mx = l.x + g.x + ((i + 0.5) * g.width) / g.cols;
          const my = l.y + g.y + ((j + 0.5) * g.height) / g.rows;
          const got = g.values[j * g.cols + i] ?? 0;
          expect(Math.abs(got - beamReach(l, mx, my, 0.8 * cell))).toBeLessThan(0.005);
          most = Math.max(most, got);
        }
      }
    expect(most).toBeGreaterThan(0.4);
  });

  it("is no larger than it has to be, and nothing where there is no canvas", () => {
    for (const fields of shapes) {
      const g = beamGrid(beam(fields));
      expect(g.cols * g.rows).toBeLessThanOrEqual(256 * 256);
    }
    expect(beamGrid(beam({ radius: 0 })).height).toBeLessThan(2500);
  });
});

describe("a beam in the fallback's layers", () => {
  it("is drawn once its code is loaded", async () => {
    const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
    const l = beam({ strength: 0.5 });
    const box = { cx: 500, cy: 300, halfW: 40, halfH: 40, z: 20, receiverZ: 0, opacity: 1 };
    expect(poolLayer([l], 0, view, null)).toBe("");
    expect(lampShadow(box, [l], null)).toBe("0 0 #0000");
    await loadBeams();
    // The page beside it is in its shadow (½) and out of its pool (7 %).
    expect(poolLayer([l], 0, view, null)).toContain("/ 0.535)");
    // Its shadow falls away from the opening, straight down here...
    expect(lampShadow(box, [l], null)).toMatch(/^0px \d/);
    // ...and an element beside the beam or behind it casts none.
    expect(lampShadow({ ...box, cx: 900 }, [l], null)).toBe("0 0 #0000");
    expect(lampShadow({ ...box, cy: 40 }, [l], null)).toBe("0 0 #0000");
  });

  it("without a canvas is an empty layer", () => {
    expect(beamImage(beam({}), 0, 0, () => "rgb(0 0 0 / 1)")).toContain("transparent");
  });
});

describe("a tube or a panel as a picture (roadmap 107.8)", () => {
  const at = (g: ReturnType<typeof longGrid>, x: number, y: number) =>
    g.values[
      Math.floor(((y - g.y) / g.height) * g.rows) * g.cols +
        Math.floor(((x - g.x) / g.width) * g.cols)
    ] ?? 0;
  const lamp = { height: 90, radius: 0 };
  it("lights as much at a tube's ends as in its middle, and across it as far", () => {
    const g = longGrid({ c: [0, 0], along: [350, 0], halfWidth: 0 }, lamp, 1);
    expect(at(g, 0, 0)).toBeGreaterThan(0.95);
    expect(at(g, 345, 0)).toBeGreaterThan(0.95);
    expect(at(g, 350 + 90, 0)).toBeCloseTo(at(g, 0, 90), 1);
    expect(at(g, 0, 90)).toBeCloseTo(2 ** -1.5, 1);
    expect(g.values[0]).toBe(0);
  });
  it("is one tube's light from the two halves of one in two colours, all along", () => {
    const tube = { c: [0, 0], along: [400, 0], halfWidth: 0 } as const;
    const [whole, a, b] = [0, -1, 1].map((half) => longGrid(tube, lamp, 1, half));
    for (const x of [-390, -200, 0, 200, 390]) {
      const sum = at(a as typeof b & object, x, 0) + at(b as typeof a & object, x, 0);
      expect(sum).toBeCloseTo(at(whole as typeof a & object, x, 0), 5);
    }
    expect(at(a as typeof b & object, -390, 0)).toBeGreaterThan(0.95);
    expect(at(b as typeof a & object, -390, 0)).toBeLessThan(0.05);
  });
  it("turns with it", () => {
    const g = longGrid({ c: [0, 0], along: [0, 200], halfWidth: 30 }, lamp, 1);
    expect(at(g, 0, 195)).toBeGreaterThan(0.95);
    expect(at(g, 25, 100)).toBeGreaterThan(0.95);
    expect(at(g, 195, 0)).toBeLessThan(0.3);
  });
});

describe("shadeLayer (roadmap 93.4)", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800 };
  const cutPools = () => "";
  const poolShapes = (lights: readonly Light[]) =>
    lights.flatMap((light) =>
      light.type === "spot" ? [{ cut: { light, make: () => "" } } as unknown as PoolShape] : [],
    );
  const shade = (type: "point" | "spot", night: number, dark: number) =>
    shadeLayer({ poolShapes, cutPools }, [resolveLight({ type, x: 1, y: 1 })], night, view, dark);
  it("is only there beside a spotlight or a beam, by day, on a dark page", () => {
    expect(shade("point", 0, 1)).toBe("");
    expect(shade("spot", 0, 0)).toBe("");
    expect(shade("spot", 1, 1)).toBe("");
    expect(shade("spot", 0, 1)).toContain("background: rgb(0 0 0 / ");
  });
});

describe("missingAt (roadmap 111.4)", () => {
  const spot = (x: number, radius = 0) =>
    resolveLight({
      ...{ type: "spot", x, y: 0, target: { x, y: 200 }, height: 200 },
      ...{ cone: 20, strength: 0.3, radius },
    });
  it("is what the other cones leave out, where one shines", () => {
    const three = [spot(200), spot(1000), spot(1800)];
    const w = 0.3 / 0.7;
    expect(missingAt(three, 200, 200)).toBeCloseTo((2 * w) / (1 + 3 * w), 3);
    expect(missingAt(three, 600, 900)).toBeCloseTo((3 * w) / (1 + 3 * w), 3);
    // One that doesn't reach so far has no part in it.
    expect(missingAt([spot(200), spot(1800, 300)], 200, 200)).toBeCloseTo(0, 3);
  });
  it("counts the light of lamps that shine to all sides", () => {
    const lamp = resolveLight({ type: "point", x: 0, y: 0, strength: 0.5, radius: 0 });
    const w = 0.3 / 0.7;
    expect(missingAt([spot(1000), lamp], 0, 900)).toBeCloseTo(w / (2 + w), 3);
  });
});
