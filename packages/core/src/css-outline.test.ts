import { expect, it } from "vitest";
import { shadowFilter } from "./css-outline.ts";

it("draws each light's shadow of a shape, as far as it falls, and nothing on the shape", () => {
  const filter = shadowFilter(
    "x",
    [
      { dx: 6, dy: -8, sigma: 4, alpha: 0.4, rgb: "0 0 0" },
      { dx: 0, dy: 0, sigma: 2, alpha: 0.2, rgb: "10 20 30" },
    ],
    100,
    50,
  );
  expect(filter).toContain('<feOffset dx="6" dy="-8"');
  expect(filter).toContain('flood-color="rgb(10 20 30)" flood-opacity="0.2"');
  expect(filter).toContain('x="-20" y="-20" width="140" height="90"'); // 3 × 4 + 8
  expect(filter).toMatch(/in2="SourceAlpha" operator="out"\/><\/filter>$/);
});
