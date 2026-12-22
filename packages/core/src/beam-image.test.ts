import { describe, expect, it } from "vitest";
import { beamReach } from "./beam.ts";
import { beamGrid, beamImage } from "./beam-image.ts";
import { lampShadow, loadBeams, poolLayer } from "./css-renderer.ts";
import { type BeamLight, type LightInput, resolveLight } from "./light.ts";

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
    expect(poolLayer([l], 0, view, null)).toContain("/ 0.57)");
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
