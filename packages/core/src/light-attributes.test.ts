import { createElement, type JSX } from "react";
import { describe, expect, it } from "vitest";
import type { GlobalComponents } from "vue";
import { lightFrom, type PenumbraLightAttributes } from "./light-element.ts";
import "./react.ts";
import "./vue.ts";

// Checked by `pnpm typecheck`: each @ts-expect-error is an error if the line
// below it is right.
const right: PenumbraLightAttributes[] = [
  { type: "beam", from: "bottom", spread: 60, "start-up": "bulb", delay: "300", when: "view" },
  { type: "tube", x1: -50, x2: "50", color: "#ff4fa0", "color-end": "#4f8bff", "glare-size": 60 },
  { at: "#list", along: "scroll", pattern: "blinds", off: "" },
];
const wrong: PenumbraLightAttributes[] = [
  // @ts-expect-error
  { "start-up": "flash" },
  // @ts-expect-error
  { startUp: "neon" },
  // @ts-expect-error
  { type: "laser" },
  // @ts-expect-error
  { height: "tall" },
];

describe("the types of <penumbra-light>", () => {
  it("fit what the element reads", () => {
    const [beam] = right.map((a) =>
      lightFrom(
        Object.entries(a).map(([name, value]) => ({ name, value: String(value) })),
        null,
      ),
    );
    expect(beam).toMatchObject({ type: "beam", spread: 60, startUp: "bulb", delay: 300 });
    expect(wrong).toHaveLength(4);
  });
  it("are known to React's JSX and Vue's templates", () => {
    const inJsx: JSX.IntrinsicElements["penumbra-light"] = {
      type: "spot",
      target: "#hero",
      key: 1,
    };
    // @ts-expect-error
    const notInJsx: JSX.IntrinsicElements["penumbra-light"] = { when: "later" };
    type InVue = InstanceType<GlobalComponents["penumbra-light"]>["$props"];
    const inVue: InVue = { type: "point", along: "scroll" };
    // @ts-expect-error
    const notInVue: InVue = { along: "down" };
    expect([notInJsx.when, notInVue.along, inVue.along]).toEqual(["later", "down", "scroll"]);
    expect(createElement("penumbra-light", inJsx).props).toMatchObject({ target: "#hero" });
  });
});
