import { expect, it } from "vitest";
import { curlHeight, curlOf } from "./curl.ts";

it("is as high as it says at the tip, and level from the fold on", () => {
  const curl = curlOf("20 bottom right");
  expect(curlHeight(curl, 150, 100, 150, 100)).toBe(20);
  expect(curlHeight(curl, 150, 100, 150, 50)).toBe(5); // half the way to the fold
  expect(curlHeight(curl, 150, 100, 150, 0)).toBe(0);
  expect(curlHeight(curl, 150, 100, 0, 0)).toBe(0);
  expect(curlHeight(curl, 150, 100, -150, 100)).toBe(0); // that corner is down
});
