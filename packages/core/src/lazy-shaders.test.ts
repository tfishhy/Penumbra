import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { OVERRIDES } from "./shadow-pass.ts";

// Optional effects keep their WGSL in a file loaded on first use, with a
// stub standing in until then (shadow-pass.ts, `extras`). These check that
// the always-loaded shader (common.wgsl + shadows.wgsl) no longer carries
// their code, and that each stub matches its file's function signatures,
// so swapping one for the other still compiles.
const shader = (name: string) =>
  readFileSync(new URL(`shaders/${name}.wgsl`, import.meta.url), "utf8");
const code = (src: string) => src.replace(/\/\/.*$/gm, "");
const signatures = (code: string) => code.match(/^fn [^{]+/gm)?.map((s) => s.trim()) ?? [];

const LAZY = [
  "beam",
  "ends",
  "hue",
  "gobo",
  "grounded",
  "caustics",
  "bloom",
  "haze",
  "knobs",
  "glare",
  "rim",
  "night",
  "reflect",
  "matx",
  "mask",
];

describe("shader code loaded on demand", () => {
  const core = shader("common") + shader("shadows");

  it("leaves haze, glare and glow rims out of the core shader", () => {
    for (const fn of ["airLight", "hazeAt", "fs_haze", "fs_haze_blur", "glareAt", "glowRim"]) {
      expect(core).not.toMatch(new RegExp(`fn ${fn}\\(`));
    }
    expect(core).not.toMatch(/fn glassEdgeAt\(/);
    expect(core).not.toMatch(/fn withKnobs\(/);
    for (const fn of ["throughGlow", "filmTint", "materialGlow"]) {
      expect(core).not.toMatch(new RegExp(`fn ${fn}\\(`));
    }
    for (const fn of ["nightPool", "litBounce", "nightRoom", "nightVision"]) {
      expect(core).not.toMatch(new RegExp(`fn ${fn}\\(`));
    }
  });

  it("takes lights from lightAt, wherever their colour is used", () => {
    for (const name of ["shadows", "haze", "reflect"]) {
      expect(shader(name).match(/ = lightAt\(li, p\);/g)).toHaveLength(1);
      // (But for the colour an element has as a light, all of it: 112.1.)
      const own = "let own = lights[li].color;";
      expect(code(shader(name)).replace(own, "")).not.toContain("lights[li]");
    }
  });

  it.each(LAZY)("%s: the stub has the file's signatures", (name) => {
    const real = signatures(shader(name));
    for (const sig of signatures(shader(`${name}-stub`))) {
      expect(real).toContain(sig);
    }
  });

  // Pipelines use "auto" layouts, which keep only the bindings a shader
  // uses, while the bind groups always carry every one: a binding only a
  // function the stub replaces uses must still be named by the stub (the
  // file's own entry points only run in pipelines built once it's loaded).
  it.each(LAZY)("%s: the stub keeps the file's bindings", (name) => {
    const bindings = [...core.matchAll(/@binding\(\d+\) var(?:<[^>]*>)? (\w+)/g)].map(
      (m) => m[1] ?? "",
    );
    const coreUses = code(core).replace(/^@group.*$/gm, "");
    const file = code(shader(name));
    const stub = code(shader(`${name}-stub`));
    const real = signatures(stub)
      .map((sig) => file.slice(file.indexOf(sig), file.indexOf("\n}\n", file.indexOf(sig))))
      .join("\n");
    for (const b of bindings) {
      const used = new RegExp(`\\b${b}\\b`);
      if (used.test(real) && !used.test(coreUses)) expect(stub).toMatch(used);
    }
  });
});

// The shading passes sample the glow and the haze through this sampler, which
// the bind group always carries. With no optional code loaded, some function
// they call must still name it: without that, pages with letter shadows drew
// nothing (their code loads alone).
it("the stubs alone keep the lighting sampler in the shading passes", () => {
  const always = code(shader("shadows"));
  const reached = always.slice(0, always.indexOf("fn upsampled(")).replace(/^@group.*$/gm, "");
  const stubs = LAZY.map((n) => code(shader(`${n}-stub`))).join("\n");
  expect(reached + stubs).toMatch(/\blightingSampler\b/);
});

// The pipelines' constants are built from OVERRIDES (shadow-pass.ts): WebGPU
// rejects a constant the shader doesn't declare, and one left out would
// keep its feature off for good.
describe("override constants", () => {
  it("are the shading shader's, all of them", () => {
    const files = ["common", "shadows", ...LAZY].map((f) => code(shader(f))).join("\n");
    const declared = [...files.matchAll(/^override (\w+)/gm)].map((m) => m[1] ?? "");
    expect(OVERRIDES.map((f) => f.toUpperCase()).sort()).toEqual(declared.sort());
  });
});
