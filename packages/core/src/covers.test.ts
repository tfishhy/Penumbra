import { describe, expect, it } from "vitest";
import { levelOf, type Standee, stackOf } from "./covers.ts";

const style = (over: Partial<CSSStyleDeclaration> = {}) => ({
  position: "static",
  zIndex: "auto",
  opacity: "1",
  transform: "none",
  ...over,
});

describe("where an element is painted", () => {
  it("is with the flow, over it when placed, and at its z-index", () => {
    const flow = levelOf([style(), style()]);
    const placed = levelOf([style(), style({ position: "absolute" })]);
    expect(placed).toBeGreaterThan(flow);
    expect(levelOf([style({ position: "sticky", zIndex: "5" })])).toBe(5);
    // A picture behind the page is under all of it.
    expect(levelOf([style({ position: "fixed", zIndex: "-1" })])).toBeLessThan(flow);
  });

  it("is that of the outermost with a stacking context of its own", () => {
    expect(
      levelOf([style({ position: "relative" }), style({ position: "absolute", zIndex: "4" })]),
    ).toBe(4);
    const inside = style({ position: "absolute", zIndex: "99" });
    expect(levelOf([style({ opacity: "0.9" }), inside])).toBe(0);
    expect(levelOf([style({ transform: "matrix(1, 0, 0, 1, 5, 0)" }), inside])).toBe(0);
    expect(levelOf([style({ position: "fixed" }), inside])).toBe(0);
  });
});

describe("lit elements painted over each other", () => {
  const el = (name: string) => name as unknown as Element;
  const at = (name: string, z: number, on: string | null = null): Standee => ({
    el: el(name),
    z,
    on: on === null ? null : el(on),
  });

  it("stand a little higher, one after the other, in a row as high", () => {
    const [a, b, c] = [at("a", 4), at("b", 4), at("c", 4)];
    const stack = stackOf(
      [a, b, c],
      [
        [c, b],
        [b, a],
      ],
    );
    expect([a, b, c].map((e) => stack.get(e.el))).toEqual([0, 1, 2]);
  });

  it("stand over a taller one, and over what is on it, with all that is on them", () => {
    const [tall, chip, low, own] = [
      at("tall", 14),
      at("chip", 18, "tall"),
      at("low", 5),
      at("own", 7, "low"),
    ];
    const stack = stackOf(
      [tall, chip, low, own],
      [
        [low, tall],
        [low, chip],
      ],
    );
    expect(low.z + (stack.get(low.el) ?? 0)).toBeGreaterThan(18);
    expect(stack.get(own.el)).toBe(stack.get(low.el));
    expect(stack.get(tall.el)).toBe(0);
  });

  it("are never put over what is on them", () => {
    const [card, chip] = [at("card", 8), at("chip", 12, "card")];
    expect(stackOf([card, chip], [[card, chip]]).size).toBe(0);
  });

  it("stay as they are where they are higher already", () => {
    const [a, b] = [at("a", 4), at("b", 9)];
    expect(stackOf([a, b], [[b, a]]).size).toBe(0);
  });
});
