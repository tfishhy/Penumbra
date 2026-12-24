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

  it("says once what it has to say of the rows of a list, with their lines", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    const row = '<li data-depth="6">x</li>';
    writeFileSync(join(dir, "a.html"), `<ul data-depth="6">\n${row}\n${row}\n${row}\n</ul>`);
    const r = exec(["check", "."]);
    expect(r.stdout.match(/nested-absolute/g)).toHaveLength(1);
    expect(r.stdout).toContain("(And 2 more like it, line 3, 4.)");
    expect(r.stdout).toContain("3 finding(s)");
    expect(JSON.parse(exec(["check", ".", "--json"]).stdout)).toHaveLength(3);
  });

  it("reads the lighting in stylesheets, and in a component's styles", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    writeFileSync(join(dir, "a.css"), ".card {\n  --lit-depth: 8;\n  --lit-materal: gloss;\n}");
    writeFileSync(join(dir, "b.vue"), "<style>\n.x { --lit-shape: round }\n</style>");
    writeFileSync(join(dir, "c.css"), ".plain { box-shadow: 0 1px 2px #000 }");
    const r = exec(["check", "."]);
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("a.css:3  error  css-property\n    .card:");
    expect(r.stdout).toContain("Did you mean --lit-material?");
    expect(r.stdout).toContain("b.vue:2  error  css-value");
    expect(r.stdout).toContain("3 file(s) checked, 2 finding(s)");
  });

  it("reads the stylesheets a page links and a component imports", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    const app = join(dir, "app");
    mkdirSync(join(app, "css"), { recursive: true });
    const shadow = ".card { box-shadow: 0 4px 12px #0003 }";
    writeFileSync(join(app, "css", "x.css"), shadow);
    writeFileSync(join(app, "s.module.css"), `${shadow}\n.b { --lit-materal: gloss }`);
    writeFileSync(join(dir, "outside.css"), shadow);
    const page = (href: string) =>
      `<link rel="stylesheet" href="${href}">\n<div class="card" data-depth="8"></div>`;
    writeFileSync(join(app, "a.html"), page("css/x.css"));
    writeFileSync(
      join(app, "B.tsx"),
      'import s from "./s.module.css";\nexport const B = () => <div className={s.card} data-depth={8} />;',
    );
    writeFileSync(join(app, "gone.html"), page("./gone.css"));
    writeFileSync(join(app, "out.html"), page("../outside.css"));
    const check = (file: string) => {
      const r = spawnSync(process.execPath, [bin, "check", file, "--json"], {
        cwd: app,
        encoding: "utf8",
      });
      expect(r.stderr).toBe("");
      return JSON.parse(r.stdout).map((f: { file: string; line: number; rule: string }) =>
        [f.file, f.line, f.rule].join(" "),
      );
    };
    expect(check("a.html")).toEqual(["a.html 2 class-shadow"]);
    // What is wrong in the stylesheet itself has its name, once.
    const both = ["B.tsx 2 class-shadow", "s.module.css 2 css-property"];
    expect(check("B.tsx")).toEqual(both);
    expect(check(".").sort()).toEqual([...both, "a.html 2 class-shadow"].sort());
    // Not there, or not of this project.
    expect(check("gone.html")).toEqual([]);
    expect(check("out.html")).toEqual([]);
  });

  it("follows @import, @use and short names from the project's folder", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    mkdirSync(join(dir, "src", "styles"), { recursive: true });
    mkdirSync(join(dir, "src", "ui"));
    const shadow = ".card { box-shadow: 0 4px 12px #0003 }";
    writeFileSync(join(dir, "src", "styles", "all.scss"), '@use "cards";\n@import "./all.scss";');
    writeFileSync(join(dir, "src", "styles", "_cards.scss"), shadow);
    const card = '<div class="card" data-depth="8"></div>';
    writeFileSync(
      join(dir, "src", "ui", "A.vue"),
      `<script>\nimport "@/styles/all.scss";\n</script>\n<template>${card}</template>`,
    );
    writeFileSync(join(dir, "b.html"), `<style>@import "src/styles/all.scss";</style>\n${card}`);
    writeFileSync(join(dir, "c.html"), `<style>@import "src/styles/none.css";</style>\n${card}`);
    const r = spawnSync(process.execPath, [bin, "check", ".", "--json"], {
      cwd: dir,
      encoding: "utf8",
    });
    expect(r.stderr).toBe("");
    const found = JSON.parse(r.stdout).map((f: { file: string; line: number; rule: string }) =>
      [f.file, f.line, f.rule].join(" "),
    );
    expect(found.sort()).toEqual(["b.html 2 class-shadow", "src/ui/A.vue 4 class-shadow"]);
  });

  it("lists the controls, and prints one", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    expect(exec(["control"]).stdout).toContain("switch");
    expect(exec(["control", "key"]).stdout).toContain('data-depth-press="-2"');
    expect(exec(["control", "knob"]).stderr).toMatch(/field, switch/);
  });
  it("lists the lamps, and prints one", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    expect(exec(["lamp"]).stdout).toContain("picture-light");
    expect(exec(["lamp", "sign"]).stdout).toContain('data-light-start="neon view"');
    const r = exec(["lamp", "torch"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("sign, neon-word");
  });

  it("exits 0 on clean files and 1 on a missing path", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    writeFileSync(join(dir, "a.html"), '<div data-depth="8"></div>');
    expect(exec(["check", "a.html"]).status).toBe(0);
    expect(exec(["check", "nowhere"]).status).toBe(1);
  });

  it("holds a page to the brief in LIGHTING.md, scripts too", () => {
    dir = mkdtempSync(join(tmpdir(), "penumbra-cli-"));
    mkdirSync(join(dir, "src"));
    const { brief } = JSON.parse(exec(["directions", "picture-light"]).stdout);
    writeFileSync(join(dir, "LIGHTING.md"), `# Lighting\n\nOne lamp.\n\n${brief}\n`);
    writeFileSync(join(dir, "src", "page.html"), '<div data-depth="6">A card</div>');
    writeFileSync(
      join(dir, "src", "scene.ts"),
      'import { createScene } from "penumbra-light";\ncreateScene({ lights: [{ type: "beam", temperature: 3000 }] });\n',
    );
    const clean = exec(["check", "src"]);
    expect(clean.stdout).toContain("2 file(s) checked against LIGHTING.md, nothing to fix.");
    writeFileSync(join(dir, "src", "page.html"), '<div data-depth="14">A card</div>');
    writeFileSync(
      join(dir, "src", "scene.ts"),
      'import { createScene } from "penumbra-light";\ncreateScene({ lights: [{ type: "point" }] });\n',
    );
    const r = exec(["check", "src"]);
    expect(r.status).toBe(2);
    expect(r.stdout).toContain("page.html:1  warning  brief-height");
    expect(r.stdout).toContain("scene.ts:2  warning  brief-light");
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
    const violet = JSON.parse(exec(["directions", "wet-street", "--accent", "#8e4ec6"]).stdout);
    expect(violet.options.lights[0].color).not.toBe("#ff6a3d");
    expect(violet.findings).toEqual([]); // purple, but asked for
    expect(exec(["directions", "wet-street", "--accent", "violet"]).status).toBe(1);
    expect(exec(["move", "pop"], "{}").stderr).toContain("bolder");
  });
});

describe("penumbra-light first", () => {
  it("prints the first paint's CSS for a scene's options", () => {
    const css = run(".", "first", "--options", '{"theme":"dark"}');
    expect(css).toContain(":root:not([data-penumbra-lit])");
    expect(css).toContain("100vmax");
  });

  it("says so when the options aren't JSON", () => {
    const r = spawnSync(process.execPath, [bin, "first", "--options", "dark"], {
      encoding: "utf8",
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("as JSON");
  });
});
