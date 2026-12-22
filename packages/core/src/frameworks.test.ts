import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PenumbraSceneElement } from "./element.ts";
import { PRESET_NAMES } from "./presets.ts";

// docs/frameworks.md (roadmap 23.5): each framework's snippet must use
// <penumbra-scene> the way the element works. Attributes carry the options
// (only the ones the element observes), the `lights` property carries the
// array, and each framework's syntax says which is which: a binding that
// sets a `night` *property* would silently do nothing.

const doc = readFileSync(new URL("../../../docs/frameworks.md", import.meta.url), "utf8");

/** The first fenced code block under `## heading`. */
function snippet(heading: string): string {
  const start = doc.indexOf(`## ${heading}\n`);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const code = /```\w*\n([\s\S]*?)```/.exec(doc.slice(start))?.[1];
  if (!code) throw new Error(`no code under ${heading}`);
  return code;
}

/** The opening <penumbra-scene …> tag's attributes, as written: name → value. */
function sceneTag(code: string): Map<string, string> {
  const tag = /<penumbra-scene\s([^>]*)>/.exec(code)?.[1];
  if (!tag) throw new Error("no <penumbra-scene> tag");
  const attrs = new Map<string, string>();
  // name="v", name={v}, name=${v}, or a bare name.
  for (const m of tag.matchAll(/([^\s=]+)(?:=("[^"]*"|\{[^}]*\}|\$\{[^}]*\}))?/g)) {
    attrs.set(m[1] ?? "", m[2] ?? "");
  }
  return attrs;
}

const observed = new Set<string>(PenumbraSceneElement.observedAttributes);

/** The option name a binding sets, and whether as an attribute or a property. */
type Binding = { name: string; as: "attribute" | "property" | "event" };

const syntax: Record<string, (raw: string) => Binding> = {
  Angular: (raw) => {
    const attr = /^\[attr\.([\w-]+)\]$/.exec(raw)?.[1];
    if (attr) return { name: attr, as: "attribute" };
    const prop = /^\[([\w-]+)\]$/.exec(raw)?.[1];
    if (prop) return { name: prop, as: "property" };
    if (/^\(/.test(raw)) return { name: raw, as: "event" };
    return { name: raw, as: "attribute" };
  },
  Solid: (raw) => {
    const [ns, name = ""] = raw.split(":");
    if (ns === "attr") return { name, as: "attribute" };
    if (ns === "prop") return { name, as: "property" };
    // A bare prop on a custom element: Solid sets it as a property.
    return { name: raw, as: raw.startsWith("on") ? "event" : "property" };
  },
  Lit: (raw) => {
    if (raw.startsWith(".")) return { name: raw.slice(1), as: "property" };
    if (raw.startsWith("@")) return { name: raw.slice(1), as: "event" };
    return { name: raw, as: "attribute" };
  },
};

describe("framework recipes (docs/frameworks.md)", () => {
  for (const [framework, parse] of Object.entries(syntax)) {
    it(`${framework}: options as attributes, lights as a property`, () => {
      const code = snippet(framework);
      expect(code).toContain('import "penumbra-light/element"');
      expect(code).toMatch(/data-depth="\d+"/);
      const bindings = [...sceneTag(code).keys()].map(parse);
      expect(bindings.length).toBeGreaterThanOrEqual(3);
      for (const b of bindings) {
        if (b.as === "event") continue;
        if (b.as === "property") expect(b.name, `${framework} property`).toBe("lights");
        else expect(observed.has(b.name), `${framework} attribute ${b.name}`).toBe(true);
      }
      expect(bindings).toContainEqual({ name: "lights", as: "property" });
      expect(bindings.filter((b) => b.as === "attribute").map((b) => b.name)).toContain("night");
      // Any preset it names exists.
      for (const m of code.matchAll(/preset(?:\.set\()?[=(:\s]*["']([\w-]+)["']/g)) {
        expect(PRESET_NAMES as readonly string[]).toContain(m[1]);
      }
    });
  }

  it("Angular declares CUSTOM_ELEMENTS_SCHEMA, Lit renders the whole scene", () => {
    expect(snippet("Angular")).toContain("schemas: [CUSTOM_ELEMENTS_SCHEMA]");
    expect(snippet("Lit")).toContain("data-depth");
    // In its shadow root, which is lit too: no need to give up its styles.
    expect(snippet("Lit")).not.toContain("createRenderRoot");
  });
});
