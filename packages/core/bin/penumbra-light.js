#!/usr/bin/env node
// `npx penumbra-light skill`: installs the penumbra-depth agent skill, which
// teaches AI coding agents (Claude Code, Codex, Cursor, Copilot, Gemini CLI
// and others that read SKILL.md) how to light a UI with Penumbra.
//
// It always writes .agents/skills/ (the shared folder most agents read) and
// .claude/skills/ (Claude Code), plus <tool>/skills/ for each other agent
// folder the project already has. --global installs into the home folder.
// Re-running replaces the old copy, so it also updates the skill.
import { cpSync, existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "penumbra-depth";
const here = dirname(fileURLToPath(import.meta.url));
// In the published package the skill sits next to bin/; in the repo, it is
// packages/skill/ until a build copies it.
const source = [join(here, "..", "skill", NAME), join(here, "..", "..", "skill", NAME)].find((p) =>
  existsSync(join(p, "SKILL.md")),
);

const ALWAYS = [".agents", ".claude"];
const IF_PRESENT = [".cursor", ".github", ".gemini", ".windsurf", ".opencode", ".kiro", ".codex"];

const args = process.argv.slice(2);
const command = args.find((a) => !a.startsWith("-"));

if (command !== "skill" || args.includes("--help") || args.includes("-h")) {
  console.log(`Usage: npx penumbra-light skill [--global]

Installs the ${NAME} skill so your AI coding agent knows how to add
Penumbra lighting to a page. Run it from your project root.
  --global   install for every project (in your home folder)`);
  process.exit(command === "skill" || !command ? 0 : 1);
}
if (!source) {
  console.error(`penumbra-light: the ${NAME} skill is missing from this install.`);
  process.exit(1);
}

const root = args.includes("--global") ? homedir() : process.cwd();
const folders = [...ALWAYS, ...IF_PRESENT.filter((d) => existsSync(join(root, d)))];
for (const folder of folders) {
  const target = join(root, folder, "skills", NAME);
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  console.log(`  ${relative(root, target) || target}`);
}
console.log(
  `Installed the ${NAME} skill. Restart your agent, then ask it to "add depth" or "light this page".`,
);
