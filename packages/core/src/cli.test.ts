import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// `npx penumbra-light skill` puts the agent skill where agents look for it.
const bin = join(import.meta.dirname, "..", "bin", "penumbra-light.js");
const run = (cwd: string, ...args: string[]) =>
  execFileSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8" });
const skill = (root: string, folder: string) =>
  join(root, folder, "skills", "penumbra-depth", "SKILL.md");

describe("penumbra-light skill", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("installs into .agents and .claude, and into agent folders the project has", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-skill-"));
    mkdirSync(join(dir, ".cursor"));
    run(dir, "skill");
    for (const folder of [".agents", ".claude", ".cursor"]) {
      expect(readFileSync(skill(dir, folder), "utf8")).toContain("name: penumbra-depth");
    }
    expect(existsSync(skill(dir, ".gemini"))).toBe(false);
  });

  it("re-running replaces the old copy", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-skill-"));
    run(dir, "skill");
    expect(run(dir, "skill")).toContain("Installed");
  });

  it("explains itself without a command", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-skill-"));
    expect(run(dir)).toContain("npx penumbra-light skill");
  });
});
