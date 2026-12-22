import { describe, expect, it } from "vitest";
import { lightFrom } from "./light-element.ts";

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
