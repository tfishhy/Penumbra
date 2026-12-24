#!/usr/bin/env node
// The penumbra-light command:
//   skill       install the penumbra-depth agent skill
//   check       find weak or lazy lighting in HTML, JSX, Vue and Svelte files,
//               or text a running page's lighting makes hard to read
//   directions  list the lighting directions, or compose one as JSON
//   move        change a scene with words ("bolder", "softer")
//   critique    review a scene's lights
//   lamp        list the lamps to copy, or print one
//   control     the same for a form's controls, cut into the page
//   first       the CSS that gives a page its shadows with the first paint
//
// `skill` teaches AI coding agents (Claude Code, Codex, Cursor, Copilot,
// Gemini CLI and others that read SKILL.md) how to light a UI with Penumbra.
// It always writes .agents/skills/ (the shared folder most agents read) and
// .claude/skills/ (Claude Code), plus <tool>/skills/ for each other agent
// folder the project already has. --global installs into the home folder.
// Re-running replaces the old copy, so it also updates the skill.
import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const NAME = "penumbra-depth";
const here = dirname(fileURLToPath(import.meta.url));

const USAGE = `Usage: npx penumbra-light <command>

  skill [--global]          Install the ${NAME} skill so your AI coding agent
                            knows how to light a page. Run it from your project
                            root; --global installs it for every project.
  check <path...> [--json]  Find weak or lazy lighting in .html, .jsx, .tsx,
                            .vue, .svelte and .astro files, and in the --lit-
                            properties of .css and .scss. The stylesheets a
                            page links or imports from beside it are read
                            with it. Exits 2 when there is an error or a
                            warning. With a \`\`\`penumbra block
                            in ./LIGHTING.md, also what leaves that brief: a
                            height, a material, a light or a colour it hasn't.
  check <url>               Open a page that runs Penumbra and find text its
                            lighting makes hard to read. Needs Playwright in
                            the project (npm i -D playwright); it uses its
                            browser, or an installed Chrome or Edge.
                            --page 390x844 sets the window (1280x800).
  directions [id]           List the lighting directions. With an id, print its
                            scene options and markup as JSON; place it with
                            --page 1280x800 --hero x,y,width,height, and
                            --accent "#2f6bff" lights it in your colour
  move <word...>            Read scene options (JSON) on stdin and print them
                            changed: bolder, quieter, warmer, softer...
  critique                  Read scene options (JSON) on stdin and say what is
                            weak and how to fix it, worst first (P0 to P3).
                            Exits 2 when there is a P0 or P1.
  lamp [id]                 List small pieces of markup with a light in them (a
                            neon sign, a picture light...). With an id, print
                            it with its CSS and what the page needs.
  control [id]              The same for a form's controls, cut into the page
                            and standing out of it (a field, a switch, a key...).
  first                     Print CSS for the page's <head>: the sun's shadows
                            with the first paint, until the lighting is there.
                            For a scene with options, --options '{"theme":"auto"}'
                            (as JSON: theme, lights, light, preset, night).`;

const args = process.argv.slice(2);
const flags = {};
const words = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--page" || a === "--hero" || a === "--accent" || a === "--options")
    flags[a.slice(2)] = args[++i] ?? "";
  else if (a.startsWith("-")) flags[a.replace(/^-+/, "")] = true;
  else words.push(a);
}
const [command, ...rest] = words;

const fail = (message) => {
  console.error(`penumbra-light: ${message}`);
  process.exit(1);
};
const numbers = (text, count, name) => {
  const n = String(text).split(/[x,]/).map(Number);
  if (n.length !== count || !n.every(Number.isFinite)) fail(`--${name} needs ${count} numbers.`);
  return n;
};
// Everything Penumbra puts on a page: its canvas, and the fallback's layers.
const LIGHTING =
  "[data-penumbra-overlay], [data-penumbra-fixed], [data-penumbra-layer], [data-penumbra-tint], [data-penumbra-pattern]";
const SHEETS = "style[data-penumbra-fallback], style[data-penumbra-night]";

// The build in the package; the TypeScript source in the repo before one.
const load = (name) => {
  const built = join(here, "..", "dist", `${name}.js`);
  return import(existsSync(built) ? built : join(here, "..", "src", `${name}.ts`));
};
const design = () => load("design");

if (flags.help || flags.h || !command) console.log(USAGE);
else if (command === "skill") installSkill();
else if (command === "check") await check(rest);
else if (command === "directions") await directions(rest[0]);
else if (command === "move") await move(rest);
else if (command === "critique") await critique();
else if (command === "lamp") await lamp(rest[0]);
else if (command === "control") await control(rest[0]);
else if (command === "first") await first();
else {
  console.log(USAGE);
  process.exit(1);
}

async function first() {
  let options = {};
  try {
    options = JSON.parse(flags.options || "{}");
  } catch {
    fail("--options needs the scene's options as JSON.");
  }
  const { firstLight } = await load("first");
  console.log(firstLight(options));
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
  if (!paths.length) fail("check needs a file or folder, such as src/, or a page's URL");
  if (/^https?:\/\//i.test(paths[0])) return checkPage(paths[0]);
  const {
    checkBrief,
    importedStyles,
    linkedStyles,
    lintCss,
    lintHtml,
    parseBrief,
    readableMarkup,
    stylesAsMarkup,
    stylesIn,
  } = await design();
  const MARKUP = new Set([".html", ".htm", ".jsx", ".tsx", ".vue", ".svelte", ".astro"]);
  const STYLES = new Set([".css", ".scss", ".pcss"]);
  // The project's brief, if it keeps one: scenes are often made in plain
  // scripts, so with a brief those are read too.
  const file = ["LIGHTING.md", "lighting.md"].find((f) => existsSync(f));
  const brief = file ? parseBrief(readFileSync(file, "utf8")) : null;
  const KINDS = new Set([...MARKUP, ...STYLES, ...(brief ? [".js", ".mjs", ".ts", ".mts"] : [])]);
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
  // What a page links or imports, if it is in the project (here, or in a folder
  // that is checked) and no larger than a stylesheet is. Else, without it.
  const roots = [".", ...paths.map((p) => (statSync(p).isDirectory() ? p : dirname(p)))].map(
    (p) => realpathSync(p).replace(/[\\/]$/, "") + sep,
  );
  const sheets = new Map();
  const readSheet = (path) => {
    if (!sheets.has(path)) {
      let text = "";
      try {
        const real = realpathSync(path);
        const { size } = statSync(real);
        if (roots.some((r) => real.startsWith(r)) && STYLES.has(extname(real)) && size < 1e6)
          text = readFileSync(real, "utf8");
      } catch {
        // Not there: built later, or by something else.
      }
      sheets.set(path, text);
    }
    return sheets.get(path);
  };
  // Where a stylesheet may be that is written so in `file`: beside it, as Sass finds
  // its own (`_x.scss` for "x"), or by a short name from the project's folder on.
  const placesOf = (file, href) => {
    const [, name, rest] = /^([@~]|\$lib)\/(.*)$/.exec(href) ?? [];
    if (!name) {
      const path = join(dirname(file), href);
      return [path, `${path}.scss`, join(dirname(path), `_${basename(path)}.scss`)];
    }
    const places = [];
    for (let dir = realpathSync(dirname(file)); roots.some((r) => `${dir}${sep}`.startsWith(r)); ) {
      places.push(
        ...(name === "$lib" ? ["src/lib"] : [".", "src", "app"]).map((d) => join(dir, d, rest)),
      );
      if (dir === dirname(dir)) break;
      dir = dirname(dir);
    }
    return places;
  };
  const sheetAt = (file, href) => placesOf(file, href).find((path) => readSheet(path));
  /** What `file` takes in, and what those do in turn. */
  const linked = (file, text) => {
    const seen = new Set();
    const take = (from, hrefs) => {
      for (const href of hrefs) {
        const path = sheetAt(from, href);
        if (!path || seen.has(path)) continue;
        seen.add(path);
        take(path, importedStyles(readSheet(path)));
      }
    };
    take(file, [...linkedStyles(text), ...importedStyles(stylesIn(text))]);
    return [...seen].map(readSheet).join("\n");
  };
  // Lighting said in one of them is checked too, under its own name.
  for (const file of files.filter((f) => MARKUP.has(extname(f))))
    linked(file, readFileSync(file, "utf8"));
  const have = new Set(files.map((f) => realpathSync(f)));
  for (const [path, text] of sheets)
    if (text.includes("--lit-") && !have.has(realpathSync(path))) files.push(path);
  const found = files.flatMap((file) => {
    const text = readFileSync(file, "utf8");
    // A stylesheet, or those in a page or a component (lines as in the file).
    const css = STYLES.has(extname(file)) ? text : MARKUP.has(extname(file)) ? stylesIn(text) : "";
    const source = STYLES.has(extname(file)) ? "" : readableMarkup(text);
    return [
      ...(MARKUP.has(extname(file)) ? lintHtml(source, { css: linked(file, text) }) : []),
      ...lintCss(css),
      ...(brief ? [source, stylesAsMarkup(css)].flatMap((s) => checkBrief(s, brief)) : []),
    ].map((f) => ({ file, ...f }));
  });
  if (flags.json) console.log(JSON.stringify(found, null, 2));
  else {
    // (Ten rows of a list with the same to say of each: said once, with their lines.)
    const alike = new Map();
    for (const f of found) {
      const key = [f.file, f.rule, f.element, f.message].join("\n");
      alike.set(key, [...(alike.get(key) ?? []), f]);
    }
    for (const [f, ...more] of alike.values()) {
      const lines = [...new Set(more.map((m) => m.line))].filter((l) => l && l !== f.line);
      const at = lines.length ? `, line ${lines.slice(0, 5).join(", ")}${lines[5] ? "…" : ""}` : "";
      console.log(
        `${f.file}${f.line ? `:${f.line}` : ""}  ${f.severity}  ${f.rule}\n    ${f.element}: ${f.message}${more.length ? ` (And ${more.length} more like it${at}.)` : ""}`,
      );
    }
    console.log(
      `${files.length} file(s) checked${brief ? ` against ${file}` : ""}, ${found.length ? `${found.length} finding(s).` : "nothing to fix."}`,
    );
  }
  if (found.some((f) => f.severity !== "info")) process.exitCode = 2;
}

// The project's own Playwright: this package doesn't depend on one.
async function playwright() {
  const from = createRequire(join(process.cwd(), "package.json"));
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    try {
      const m = await import(pathToFileURL(from.resolve(name)).href);
      return m.chromium ?? m.default.chromium;
    } catch {
      // not this one
    }
  }
  return fail("checking a page needs Playwright here: npm i -D playwright");
}

// Its browser, else an installed Chrome or Edge.
async function openBrowser() {
  const chromium = await playwright();
  let first;
  for (const channel of [undefined, "chrome", "msedge"]) {
    try {
      return await chromium.launch({ channel, args: ["--enable-unsafe-webgpu"] });
    } catch (error) {
      first ??= error;
    }
  }
  return fail(`no browser to open the page with. ${String(first?.message).split("\n")[0]}`);
}

async function checkPage(url) {
  const { dimLabelsInPage, labelsInPage, ownShadowsInPage } = await design();
  const [width, height] = numbers(flags.page ?? "1280x800", 2, "page");
  const browser = await openBrowser();
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(url, { waitUntil: "load" }).catch((e) => fail(e.message.split("\n")[0]));
    const found = await page
      .waitForSelector(`${LIGHTING}, ${SHEETS}`, { state: "attached", timeout: 15_000 })
      .catch(() => null);
    if (!found) fail(`no Penumbra scene on ${url} after 15 s.`);
    // Loaded, compiled and faded in.
    await page.waitForTimeout(2000);
    await page.waitForFunction("!document.querySelector('[data-penumbra-fading]')");
    const shot = async () =>
      (await page.screenshot({ animations: "disabled", scale: "css" })).toString("base64");
    const labels = await page.evaluate(labelsInPage);
    const lit = await shot();
    await page.evaluate(
      ([lighting, sheets]) => {
        for (const el of document.querySelectorAll(lighting)) el.style.visibility = "hidden";
        for (const el of document.querySelectorAll(sheets)) el.disabled = true;
        // The same sheets, in the shadow roots of web components.
        const ours = (sheet) => [...sheet.cssRules].some((r) => r.cssText.includes("penumbra"));
        const pages = [document];
        for (const p of pages)
          for (const { shadowRoot } of p.querySelectorAll("*")) {
            if (!shadowRoot) continue;
            pages.push(shadowRoot);
            shadowRoot.adoptedStyleSheets = shadowRoot.adoptedStyleSheets.filter((s) => !ours(s));
          }
      },
      [LIGHTING, SHEETS],
    );
    const plain = await shot();
    const shadows = await page.evaluate(ownShadowsInPage);
    // Read on a page of its own: the site's CSP might not allow it there.
    const desk = await browser.newPage();
    const dim = await desk.evaluate(dimLabelsInPage, { before: plain, after: lit, labels });
    if (flags.json) console.log(JSON.stringify([...dim, ...shadows], null, 2));
    else {
      for (const d of dim)
        console.log(
          `"${d.text}"  at ${d.x},${d.y}\n    contrast ${d.before}:1 as designed, ${d.after}:1 lit`,
        );
      for (const s of shadows)
        console.log(
          `${s.element}\n    has a shadow of its own (${s.shadow}) beside the one its data-depth casts: take it off.`,
        );
      console.log(
        `${labels.length} line(s) of text checked, ${
          dim.length
            ? `${dim.length} hard to read. Add ambient light ("softer"), lower the night, or move the light nearer.`
            : "all readable."
        }`,
      );
    }
    if (dim.length) process.exitCode = 2;
  } finally {
    await browser.close();
  }
}

async function directions(id) {
  const { composeDirection, critiqueScene, DIRECTIONS, writeBrief } = await design();
  if (!id) {
    for (const d of DIRECTIONS)
      console.log(`${d.id} (${d.page} page)\n    ${d.motive}\n    For: ${d.suits}\n`);
    return;
  }
  const [width, height] = numbers(flags.page ?? "1280x800", 2, "page");
  const frame = { width, height };
  if (flags.hero) {
    const [x, y, w, h] = numbers(flags.hero, 4, "hero");
    frame.hero = { x, y, width: w, height: h };
  }
  if (flags.accent !== undefined) {
    if (!/^#([\da-f]{3}|[\da-f]{6})$/i.test(flags.accent))
      fail("--accent needs a colour like #2f6bff.");
    frame.accent = flags.accent;
  }
  const composed = composeDirection(id, frame);
  if (!composed)
    fail(`no direction "${id}". There are: ${DIRECTIONS.map((d) => d.id).join(", ")}.`);
  const { motive, elements, avoid } = composed.direction;
  // Purple is flagged as a cliché; one that was asked for isn't.
  const findings = critiqueScene(composed.options).filter(
    (f) => !(flags.accent && f.rule === "purple-glow"),
  );
  console.log(
    JSON.stringify(
      {
        motive,
        avoid,
        elements,
        options: composed.options,
        findings,
        brief: writeBrief(composed.options, elements),
      },
      null,
      2,
    ),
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

async function lamp(id) {
  const { LAMPS, lampCode } = await design();
  piece(LAMPS, lampCode, id);
}

async function control(id) {
  const { CONTROLS, controlCode } = await design();
  piece(CONTROLS, controlCode, id);
}

/** Lists pieces to copy, or prints one. */
function piece(all, codeOf, id) {
  if (!id) for (const l of all) console.log(`${l.id}\n    ${l.says}\n`);
  else
    try {
      console.log(codeOf(id));
    } catch (error) {
      fail(error.message);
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
