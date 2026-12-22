import { expect, it } from "vitest";
import { spotGrid } from "./beam-image.ts";
import { type LightInput, resolveLight, type SpotLight, spotReach } from "./light.ts";

const spot = (more: object = {}) =>
  resolveLight({
    type: "spot",
    x: 100,
    y: 0,
    height: 400,
    target: { x: 500, y: 300 },
    cone: 25,
    ...more,
  } as LightInput) as SpotLight;

it("a spotlight's picture holds its whole cone, an ellipse longer than wide", () => {
  const light = spot();
  const g = spotGrid(light, false);
  // What is lit of the page beside the picture: nothing.
  let [least, most] = [1, 0];
  for (let x = -600; x < 2600; x += 40)
    for (let y = -900; y < 2600; y += 40) {
      const inside = x - 100 >= g.x && x - 100 <= g.x + g.width && y >= g.y && y <= g.y + g.height;
      const lit = spotReach(light, x, y);
      if (inside) most = Math.max(most, lit);
      else least = Math.min(least, 1 - lit);
    }
  expect(least).toBeGreaterThan(0.99);
  expect(most).toBe(1);
  // And its values are the cone's.
  const [i, j] = [Math.floor(g.cols * 0.4), Math.floor(g.rows * 0.4)];
  expect(g.values[j * g.cols + i]).toBeCloseTo(
    spotReach(
      light,
      100 + g.x + ((i + 0.5) * g.width) / g.cols,
      g.y + ((j + 0.5) * g.height) / g.rows,
    ),
    5,
  );
});

it("its light is less the further it comes, and ends at its radius", () => {
  const sum = (g: { values: Float32Array }) => g.values.reduce((a, v) => a + v, 0);
  expect(sum(spotGrid(spot(), true))).toBeLessThan(sum(spotGrid(spot(), false)) / 2);
  const near = spotGrid(spot({ radius: 420 }), false);
  expect(Math.max(near.width, near.height)).toBeLessThan(1300);
});
