#!/usr/bin/env node
// The penumbra-light command:
//   skill       install the penumbra-depth agent skill
//   check       find weak or lazy lighting in HTML, JSX, Vue and Svelte files
//   directions  list the lighting directions, or compose one as JSON
//   move        change a scene with words ("bolder", "softer")
//   critique    review a scene's lights
//
// `skill` teaches AI coding agents (Claude Code, Codex, Cursor, Copilot,
// Gemini CLI and others that read SKILL.md) how to light a UI with Penumbra.
// It always writes .agents/skills/ (the shared folder most agents read) and
// .claude/skills/ (Claude Code), plus <tool>/skills/ for each other agent
// folder the project already has. --global installs into the home folder.
// Re-running replaces the old copy, so it also updates the skill.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "penumbra-depth";
const here = dirname(fileURLToPath(import.meta.url));

const USAGE = `Usage: npx penumbra-light <command>

  skill [--global]          Install the ${NAME} skill so your AI coding agent
                            knows how to light a page. Run it from your project
                            root; --global installs it for every project.
  check <path...> [--json]  Find weak or lazy lighting in .html, .jsx, .tsx,
                            .vue, .svelte and .astro files. Exits 2 when there
                            is an error or a warning.
  directions [id]           List the lighting directions. With an id, print its
                            scene options and markup as JSON; place it with
                            --page 1280x800 --hero x,y,width,height
  move <word...>            Read scene options (JSON) on stdin and print them
                            changed: bolder, quieter, warmer, softer...
  critique                  Read scene options (JSON) on stdin and say what is
                            weak and how to fix it, worst first (P0 to P3).
                            Exits 2 when there is a P0 or P1.`;

const args = process.argv.slice(2);
const flags = {};
const words = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--page" || a === "--hero") flags[a.slice(2)] = args[++i] ?? "";
  else if (a.startsWith("-")) flags[a.replace(/^-+/, "")] = true;
  else words.push(a);
}
const [command, ...rest] = words;

const fail = (message) => {
  console.error(`penumbra-light: ${message}`);
  process.exit(1);
};
// The build in the package; the TypeScript source in the repo before one.
const design = () => {
  const built = join(here, "..", "dist", "design.js");
  return import(existsSync(built) ? built : join(here, "..", "src", "design.ts"));
};

if (flags.help || flags.h || !command) console.log(USAGE);
else if (command === "skill") installSkill();
else if (command === "check") await check(rest);
else if (command === "directions") await directions(rest[0]);
else if (command === "move") await move(rest);
else if (command === "critique") await critique();
else {
  console.log(USAGE);
  process.exit(1);
}

function installSkill() {
  const ALWAYS = [".agents", ".claude"];
  const IF_PRESENT = [".cursor", ".github", ".gemini", ".windsurf", ".opencode", ".kiro", ".codex"];
  // In the published package the skill sits next to bin/; in the repo, it is
  // packages/skill/ until a build copies it.
  const source = [join(here, "..", "skill", NAME), join(here, "..", "..", "skill", NAME)].find(
    (p) => existsSync(join(p, "SKILL.md")),
  );
  if (!source) fail(`the ${NAME} skill is missing from this install.`);
  const root = flags.global ? homedir() : process.cwd();
  const folders = [...ALWAYS, ...IF_PRESENT.filter((d) => existsSync(join(root, d)))];
  for (const folder of folders) {
    const target = join(root, folder, "skills", NAME);
    rmSync(target, { recursive: true, force: true });
    cpSync(source, target, { recursive: true });
    console.log(`  ${relative(root, target) || target}`);
  }
  console.log(
    `Installed the ${NAME} skill. Restart your agent, then ask it to "light this page" or to make the lighting bolder.`,
  );
}

async function check(paths) {
  if (!paths.length) fail("check needs a file or folder, such as src/");
  const { lintHtml, readableMarkup } = await design();
  const KINDS = new Set([".html", ".htm", ".jsx", ".tsx", ".vue", ".svelte", ".astro"]);
  const files = [];
  const walk = (p) => {
    if (statSync(p).isDirectory()) {
      for (const name of readdirSync(p).sort())
        if (!name.startsWith(".") && !["node_modules", "dist", "build"].includes(name))
          walk(join(p, name));
    } else if (KINDS.has(extname(p))) files.push(p);
  };
  for (const p of paths) {
    if (!existsSync(p)) fail(`${p} doesn't exist.`);
    walk(p);
  }
  const found = files.flatMap((file) =>
    lintHtml(readableMarkup(readFileSync(file, "utf8"))).map((f) => ({ file, ...f })),
  );
  if (flags.json) console.log(JSON.stringify(found, null, 2));
  else {
    for (const f of found)
      console.log(
        `${f.file}${f.line ? `:${f.line}` : ""}  ${f.severity}  ${f.rule}\n    ${f.element}: ${f.message}`,
      );
    console.log(
      `${files.length} file(s) checked, ${found.length ? `${found.length} finding(s).` : "nothing to fix."}`,
    );
  }
  if (found.some((f) => f.severity !== "info")) process.exitCode = 2;
}

async function directions(id) {
  const { composeDirection, critiqueScene, DIRECTIONS } = await design();
  if (!id) {
    for (const d of DIRECTIONS)
      console.log(`${d.id} (${d.page} page)\n    ${d.motive}\n    For: ${d.suits}\n`);
    return;
  }
  const numbers = (text, count, name) => {
    const n = String(text).split(/[x,]/).map(Number);
    if (n.length !== count || !n.every(Number.isFinite)) fail(`--${name} needs ${count} numbers.`);
    return n;
  };
  const [width, height] = numbers(flags.page ?? "1280x800", 2, "page");
  const frame = { width, height };
  if (flags.hero) {
    const [x, y, w, h] = numbers(flags.hero, 4, "hero");
    frame.hero = { x, y, width: w, height: h };
  }
  const composed = composeDirection(id, frame);
  if (!composed)
    fail(`no direction "${id}". There are: ${DIRECTIONS.map((d) => d.id).join(", ")}.`);
  const { motive, elements, avoid } = composed.direction;
  const findings = critiqueScene(composed.options);
  console.log(
    JSON.stringify({ motive, avoid, elements, options: composed.options, findings }, null, 2),
  );
}

/** The scene options on stdin; also takes what `directions <id>` prints. */
async function readOptions(name) {
  try {
    // Read to the end, not with readFileSync(0): in a pipe the command
    // before this one may not have written anything yet (EAGAIN).
    let text = "";
    if (!process.stdin.isTTY) for await (const chunk of process.stdin) text += chunk;
    const input = text.trim() ? JSON.parse(text) : {};
    return input.options ?? input;
  } catch {
    fail(`${name} reads scene options as JSON on stdin.`);
  }
}

async function critique() {
  const { critiqueScene } = await design();
  const findings = critiqueScene(await readOptions("critique"));
  for (const f of findings)
    console.log(`P${f.priority}  ${f.rule}\n    ${f.message}\n    ${f.fix}`);
  if (!findings.length) console.log("Nothing to fix.");
  if (findings.some((f) => f.priority <= 1)) process.exitCode = 2;
}

async function move(names) {
  const { applyMoves, critiqueScene, MOVES } = await design();
  if (!names.length) {
    for (const m of MOVES) console.log(`${m.id.padEnd(9)} ${m.says}`);
    return;
  }
  const options = await readOptions("move");
  try {
    const next = applyMoves(options, names);
    console.log(JSON.stringify({ options: next, findings: critiqueScene(next) }, null, 2));
  } catch (error) {
    fail(error.message);
  }
}
