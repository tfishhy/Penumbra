import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PenumbraSceneElement } from "./element.ts";
import { MATERIAL_NAMES } from "./material.ts";

// The penumbra-depth skill (packages/skill) must only teach what the engine
// has: real materials, documented attributes, real light types.
const dir = join(import.meta.dirname, "..", "..", "skill", "penumbra-depth");
const skill = readFileSync(join(dir, "SKILL.md"), "utf8");
const examples = readdirSync(join(dir, "examples")).map((f) => ({
  file: f,
  text: readFileSync(join(dir, "examples", f), "utf8"),
}));
const apiMd = readFileSync(join(import.meta.dirname, "..", "..", "..", "docs", "api.md"), "utf8");
const observed: readonly string[] = PenumbraSceneElement.observedAttributes;
const all = [skill, ...examples.map((e) => e.text)].join("\n");

describe("penumbra-depth skill", () => {
  it("has the frontmatter a skill needs", () => {
    const front = skill.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
    expect(front?.[1]).toBe("penumbra-depth");
    expect(front?.[2]?.length).toBeGreaterThan(80);
    expect(front?.[2]?.length).toBeLessThanOrEqual(1024);
  });

  it("wires the scene into every framework: bindings or <penumbra-scene> (24.4)", () => {
    for (const binding of ["penumbra-light/react", "penumbra-light/vue", "penumbra-light/svelte"])
      expect(skill, binding).toContain(binding);
    expect(skill).toContain("<penumbra-scene>");
    expect(skill).toContain('import "penumbra-light/element"');
    expect(skill).toMatch(/`lights` is a \*\*property\*\*/);
    const table = skill.split("| attribute (`night`")[1]?.split("\n\n")[0] ?? "";
    for (const [name, attr, prop] of [
      ["Angular", "[attr.night]", "[lights]"],
      ["Solid", "attr:night", "prop:lights"],
      // biome-ignore lint/suspicious/noTemplateCurlyInString: Lit's syntax, as text
      ["Lit", "night=${night}", ".lights=${lights}"],
      ["plain HTML", 'night="0.6"', "el.lights"],
    ] as const) {
      const row = table.split("\n").find((r) => r.startsWith(`| ${name}`)) ?? "";
      expect(row, name).toContain(attr);
      expect(row, name).toContain(prop);
    }
    expect(skill).toContain("CUSTOM_ELEMENTS_SCHEMA");
    expect(skill).toContain("docs/frameworks.md");
    // The element's attributes named in the skill are ones it observes.
    const attrs = skill.match(/are \*\*attributes\*\* \(([^)]*)\)/)?.[1] ?? "";
    const names = [...attrs.matchAll(/`([a-z]+)`/g)].map((m) => m[1]);
    expect(names.length).toBe(6);
    for (const n of names) expect(observed, n).toContain(n);
  });

  it("lights a page as it looks, not as the visitor's system is set", () => {
    // "auto" gives a page that is always light the lights of a dark one.
    const code = [...skill.matchAll(/createScene\(\{[^}]*\}|<DepthProvider[^>]*>/g)].map(
      (m) => m[0],
    );
    expect(code.length).toBeGreaterThanOrEqual(2);
    for (const c of code) if (/theme/.test(c)) expect(c).toContain('"page"');
    expect(skill).toMatch(/first --options '\{"theme":"light"\}'/); // it can't see the page
  });

  it("names only real materials", () => {
    const used = [...all.matchAll(/data-material="([a-z]+)"|material="([a-z]+)"/g)]
      .map((m) => m[1] ?? m[2])
      .filter((m): m is string => m !== undefined);
    expect(used.length).toBeGreaterThan(5);
    for (const m of used) expect(MATERIAL_NAMES, m).toContain(m);
    // Every material in the "Materials by role" table exists.
    const table = skill.split("## Materials by role")[1]?.split("##")[0] ?? "";
    for (const [, cell] of table.matchAll(/^\| .+ \| (.+) \|$/gm)) {
      for (const [, name] of (cell ?? "").matchAll(/`([a-z]+)`/g)) {
        if (!name?.startsWith("data")) expect(MATERIAL_NAMES, name).toContain(name);
      }
    }
  });

  it("uses only documented data- attributes", () => {
    for (const [, attr] of all.matchAll(/(data-[a-z-]+)/g)) {
      expect(apiMd, attr).toContain(`\`${attr}`);
    }
  });

  it("uses only real light types", () => {
    const types = new Set([...apiMd.matchAll(/^\| `([a-z]+)` \(/gm)].map((m) => m[1]));
    types.add("cursor");
    for (const [, t] of all.matchAll(/type: "([a-z]+)"/g)) expect(types, t).toContain(t);
  });

  it("lists every worked example it ships, and each sets up a scene", () => {
    expect(examples.length).toBeGreaterThanOrEqual(3);
    for (const { file, text } of examples) {
      expect(skill, file).toContain(`\`${file}\``);
      expect(text, file).toMatch(/import \{ createScene \} from "penumbra-light";/);
      expect(text, file).toMatch(/data-depth="\d+"/);
    }
  });
});
