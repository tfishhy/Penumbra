import { describe, expect, it } from "vitest";
import { dimmed, lightFrom } from "./light-element.ts";
import { levelOf } from "./switch.ts";

const attributes = (o: Record<string, string>) =>
  Object.entries(o).map(([name, value]) => ({ name, value }));
const lamp = { tagName: "DIV" } as Element;

describe("<penumbra-light>'s attributes", () => {
  it("are the light's fields, numbers as numbers", () => {
    expect(
      lightFrom(
        attributes({
          type: "beam",
          from: "bottom",
          spread: "60",
          "glare-size": "40.5",
          "shadow-color": "#001",
          pattern: "blinds",
          outline: "M0 0L20 0L10 30Z",
          class: "x",
          "data-v-1": "",
        }),
        lamp,
      ),
    ).toEqual({
      type: "beam",
      from: "bottom",
      spread: 60,
      glareSize: 40.5,
      shadowColor: "#001",
      pattern: { shape: "blinds" },
      outline: "M0 0L20 0L10 30Z",
      at: lamp,
    });
  });

  it("say all of a pattern, and aim at an element or at a place", () => {
    const read = (o: Record<string, string>) => lightFrom(attributes(o), null);
    expect(read({ pattern: "window", "pattern-size": "210", "pattern-angle": "-8" })).toEqual({
      type: "point",
      pattern: { shape: "window", size: 210, angle: -8 },
    });
    expect(read({ "pattern-size": "210" })).toEqual({ type: "point" }); // of nothing
    expect(read({ "pattern-outline": "M0 0H9V9Z", "pattern-open": "0.5" })).toEqual({
      type: "point",
      pattern: { outline: "M0 0H9V9Z", open: 0.5 },
    });
    expect(read({ type: "spot", target: "520 330.5" })).toMatchObject({
      target: { x: 520, y: 330.5 },
    });
    expect(read({ type: "spot", target: "-20, 40" })).toMatchObject({ target: { x: -20, y: 40 } });
    for (const target of ["#hero", "cursor", ".a .b"])
      expect(read({ type: "spot", target })).toMatchObject({ target });
  });

  it("hang it from its parent, unless they or its type say otherwise", () => {
    expect(lightFrom([], lamp)).toEqual({ type: "point", at: lamp });
    expect(lightFrom(attributes({ at: "#x" }), lamp)).toEqual({ type: "point", at: "#x" });
    expect(lightFrom(attributes({ x: "10" }), { tagName: "BODY" } as Element)).toEqual({
      type: "point",
      x: 10,
    });
    expect(lightFrom(attributes({ type: "ambient" }), lamp)).toEqual({ type: "ambient" });
    expect(lightFrom(attributes({ type: "beam", off: "" }), lamp)).toBeNull();
  });
});

describe("a light's switch", () => {
  const control = (props: object, aria: Record<string, string> = {}) =>
    ({ type: "", getAttribute: (n: string) => aria[n] ?? null, ...props }) as unknown as Element;

  it("is a checkbox, a pressed button, something open, or nothing", () => {
    expect(levelOf(control({ type: "checkbox", checked: false }))).toBe(0);
    expect(levelOf(control({ type: "checkbox", checked: true }))).toBe(1);
    expect(levelOf(control({ type: "button" }, { "aria-pressed": "false" }))).toBe(0);
    expect(levelOf(control({ type: "button" }, { "aria-pressed": "true" }))).toBe(1);
    expect(levelOf(control({ open: false }))).toBe(0);
    expect(levelOf(control({}))).toBe(1);
    // A design system's own, web components: Shoelace's switch and slider, Material's switch.
    expect(levelOf(control({ localName: "sl-switch", checked: false }))).toBe(0);
    expect(levelOf(control({ localName: "md-switch", selected: true }))).toBe(1);
    expect(levelOf(control({ localName: "sl-range", value: 3, min: 0, max: 10 }))).toBe(0.3);
  });

  it("can be a dimmer", () => {
    const range = (value: string, min = "", max = "") =>
      levelOf(control({ type: "range", value, min, max }));
    expect(range("25")).toBe(0.25);
    expect(range("3", "1", "5")).toBe(0.5);
    expect(range("9", "1", "5")).toBe(1);
    const lamp = { type: "point", glare: 0.4 } as const;
    expect(dimmed(lamp, 1)).toBe(lamp);
    const half = dimmed(lamp, 0.5) as { glare: number; intensity: number };
    expect(half.glare).toBeCloseTo(0.2);
    expect(half.intensity).toBeGreaterThan(0);
  });
});
