import { describe, expect, it } from "vitest";
import { atRest, attributeOf, findRules, lightFromCss, partsOf } from "./css.ts";

const rule = (selectorText: string, cssText: string, cssRules: object[] = []) => ({
  selectorText,
  style: { cssText },
  cssRules,
});

describe("attributeOf", () => {
  it("is null where nothing is set, and bare for auto", () => {
    for (const unset of ["", " ", "none", "-99999"]) expect(attributeOf(unset)).toBeNull();
    expect(attributeOf("auto")).toBe("");
    expect(attributeOf(" 12 ")).toBe("12");
    expect(attributeOf('"fine leather"')).toBe("fine leather");
  });
});

describe("atRest", () => {
  it("leaves out what comes and goes with the pointer", () => {
    expect(atRest(".card:hover")).toBe(".card:is(*)");
    expect(atRest(".a > :focus-visible .b")).toBe(".a > :is(*) .b");
    expect(atRest(".card:not(:hover)")).toBe(".card:is(*)");
  });
  it("leaves the rest alone", () => {
    for (const s of [".card:first-child", ".hover", "[aria-pressed=true]", "a:hover-me"])
      expect(atRest(s)).toBe(s);
  });
});

it("cuts a list of selectors at its own commas", () => {
  expect(partsOf('.a, :is(.b, .c) d, [x="1,2"]')).toEqual([".a", ":is(.b, .c) d", '[x="1,2"]']);
});

describe("findRules", () => {
  it("knows whose state a rule is about", () => {
    const of = (selector: string) =>
      findRules([{ cssRules: [rule(selector, "--lit-depth: 1;")] }]).far;
    expect(of(".card:hover")).toBe("");
    expect(of(".a .card:hover, .b:active")).toBe("");
    expect(of(".list:hover .card")).toBe(".list:is(*) .card");
    expect(of("input:checked + .card")).toBe("input:is(*) + .card");
  });
  it("takes the selectors of rules with a property, however deep", () => {
    const { selector, states, names } = findRules([
      {
        cssRules: [
          rule(".plain", "color: red;"),
          rule(".card", "--lit-depth: 12; --lit-material: gloss;"),
          { cssRules: [rule(".wide", "--lit-depth: 20;")] }, // @media, @layer…
          rule(".list, .grid", "gap: 1px;", [
            rule("& > li:hover", "--lit-depth: 4;"),
            rule("img", "--lit-shape: alpha;"),
          ]),
        ],
      },
    ]);
    expect(selector).toBe(
      '[style*="--lit-"],.card,.wide,:is(.list, .grid) > li:is(*),:is(.list, .grid) img',
    );
    expect(states).toBe(":is(.list, .grid) > li:is(*)");
    expect(names.sort()).toEqual(["depth", "material", "shape"]);
  });
  it("skips a stylesheet it may not read", () => {
    const foreign = {
      get cssRules(): never {
        throw new Error("SecurityError");
      },
    };
    expect(findRules([foreign, { cssRules: [rule(".a", "--lit-depth: 1;")] }]).names).toEqual([
      "depth",
    ]);
  });
});

it("does nothing where there is no page", () => {
  const css = lightFromCss(null);
  css.refresh();
  css.destroy();
});
