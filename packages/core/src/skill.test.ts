import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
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
const all = [skill, ...examples.map((e) => e.text)].join("\n");

describe("penumbra-depth skill", () => {
  it("has the frontmatter a skill needs", () => {
    const front = skill.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
    expect(front?.[1]).toBe("penumbra-depth");
    expect(front?.[2]?.length).toBeGreaterThan(80);
    expect(front?.[2]?.length).toBeLessThanOrEqual(1024);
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
