import { describe, expect, it } from "vitest";
import { ANCHOR_MARGIN, ANCHOR_SLACK, placeCanvas } from "./overlay.ts";

const VIEW = 900;
const DOC = 20_000;
const HEIGHT = VIEW + 2 * ANCHOR_MARGIN;

/**
 * Scroll at the given speeds (px a frame) and return the tallest unlit band
 * at either edge of the screen, when what the page places in a frame
 * reaches the screen `lag` frames later.
 */
function worstBand(speeds: number[], lag: number, start = 5000) {
  let y = start;
  let last = start;
  let at: number | null = placeCanvas(null, y, VIEW, y, HEIGHT, DOC);
  const shown = Array<number>(lag).fill(at);
  let worst = 0;
  for (const v of speeds) {
    y += v;
    at = placeCanvas(at, y, VIEW, last, HEIGHT, DOC);
    last = y;
    shown.push(at);
    const on = shown[shown.length - 1 - lag] ?? at;
    worst = Math.max(worst, on - y, y + VIEW - (on + HEIGHT));
  }
  return worst;
}
const ramp = (top: number, frames: number) =>
  Array.from({ length: frames }, (_, i) => Math.min((i + 1) * 12, top));

describe("placeCanvas", () => {
  it("stays put while the page scrolls inside it", () => {
    const at = placeCanvas(null, 5000, VIEW, 5000, HEIGHT, DOC);
    expect(at).toBe(5000 - ANCHOR_MARGIN);
    for (let y = 5000; y <= 5076; y += 4)
      expect(placeCanvas(at, y, VIEW, y - 4, HEIGHT, DOC)).toBe(at);
  });

  it("puts its spare room ahead of the scroll", () => {
    expect(placeCanvas(0, 5000, VIEW, 4900, HEIGHT, DOC)).toBe(5000 - ANCHOR_SLACK);
    expect(placeCanvas(9999, 5000, VIEW, 5100, HEIGHT, DOC)).toBe(
      5000 + VIEW + ANCHOR_SLACK - HEIGHT,
    );
  });

  // The owner's report: scrolling fast showed the lighting arriving late.
  // The canvas used to move only with 48 px left, whatever the speed.
  it("leaves no unlit band in a flick of 100 px a frame, two frames behind", () => {
    expect(worstBand(ramp(100, 60), 2)).toBeLessThanOrEqual(0);
    expect(
      worstBand(
        ramp(100, 60).map((v) => -v),
        2,
        12_000,
      ),
    ).toBeLessThanOrEqual(0);
  });

  it("leaves a sliver at most in a hard turn back mid-flick", () => {
    expect(
      worstBand([...ramp(60, 30), 30, 10, -10, -30, -50, -60, -60, -60], 2),
    ).toBeLessThanOrEqual(4);
  });

  it("never leaves the document", () => {
    expect(placeCanvas(null, 0, VIEW, 0, HEIGHT, DOC)).toBe(0);
    expect(placeCanvas(null, DOC - VIEW, VIEW, 0, HEIGHT, DOC)).toBe(DOC - HEIGHT);
    expect(placeCanvas(null, 0, VIEW, 0, HEIGHT, VIEW)).toBe(0); // a page as tall as the screen
  });
});
