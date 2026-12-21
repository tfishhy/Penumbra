import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    expect(run(dir)).toMatch(/npx penumbra-light[\s\S]*skill \[--global\][\s\S]*check/);
  });
});

describe("penumbra-light check, directions and move", () => {
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const exec = (args: string[], input = "") => {
    return spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: "utf8", input });
  };

  it("finds lazy lighting in a folder and exits 2", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "App.tsx"), "<main>\n<div data-depth={90} />\n</main>");
    writeFileSync(join(dir, "src", "notes.txt"), '<div data-depth="90">');
    const r = exec(["check", "src"]);
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("App.tsx:2  error  depth-off-ladder");
    expect(r.stdout).toContain("1 file(s) checked");
    expect(JSON.parse(exec(["check", "src", "--json"]).stdout)).toHaveLength(1);
  });

  it("exits 0 on clean files and 1 on a missing path", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    writeFileSync(join(dir, "a.html"), '<div data-depth="8"></div>');
    expect(exec(["check", "a.html"]).status).toBe(0);
    expect(exec(["check", "nowhere"]).status).toBe(1);
  });

  it("composes a direction around the hero, and a move changes it", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    const d = exec([
      "directions",
      "follow-spot",
      "--page",
      "1000x700",
      "--hero",
      "100,100,200,100",
    ]);
    expect(JSON.parse(d.stdout).options.lights[0].target).toEqual({ x: 200, y: 150 });
    const m = exec(["move", "quieter"], d.stdout);
    expect(JSON.parse(m.stdout).options.night).toBeLessThan(JSON.parse(d.stdout).options.night);
    // A real pipe: the second command starts before the first has written.
    const piped = spawnSync(
      "sh",
      ["-c", '"$0" "$1" directions blinds | "$0" "$1" move bolder', process.execPath, bin],
      { encoding: "utf8" },
    );
    expect(piped.stderr).toBe("");
    expect(JSON.parse(piped.stdout).options.lights).toHaveLength(2);
    expect(exec(["critique"], d.stdout).stdout).toContain("Nothing to fix");
    const dark = exec(["critique"], '{"night":0.9,"lights":[{"type":"ambient","strength":0}]}');
    expect(dark.status).toBe(2);
    expect(dark.stdout).toContain("P0  unreadable-dark");
    expect(exec(["directions"]).stdout).toContain("morning-window");
    expect(exec(["directions", "disco"]).status).toBe(1);
    expect(exec(["move", "pop"], "{}").stderr).toContain("bolder");
  });
});
