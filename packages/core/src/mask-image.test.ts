import { describe, expect, it } from "vitest";
import { fitted, missingIds } from "./mask-image.ts";

describe("pictures and icons that cast their shape", () => {
  it("bring what they refer to and don't have", () => {
    expect(missingIds('<svg><use href="#star"/></svg>')).toEqual(["star"]);
    expect(missingIds('<svg><use xlink:href="#a"/><path mask="url(#b)" id="c"/></svg>')).toEqual([
      "b",
      "a",
    ]);
    expect(missingIds('<svg style="mask: url(&quot;#m&quot;)"><mask id="m"/></svg>')).toEqual([]);
  });
  it("are where object-fit puts them", () => {
    const box = [200, 100] as const;
    const square = [50, 50] as const;
    expect(fitted("fill", "50% 50%", box, square)).toEqual([0, 0, 200, 100]);
    expect(fitted("contain", "50% 50%", box, square)).toEqual([50, 0, 100, 100]);
    expect(fitted("contain", "0% 0%", box, square)).toEqual([0, 0, 100, 100]);
    expect(fitted("cover", "50% 50%", box, square)).toEqual([0, -50, 200, 200]);
    expect(fitted("none", "10px 100%", box, square)).toEqual([10, 50, 50, 50]);
    expect(fitted("scale-down", "50% 50%", box, square)).toEqual([75, 25, 50, 50]);
  });
});
