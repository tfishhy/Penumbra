import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * The shaders are commented for reading (every line explained), and the
 * comments are ~2/3 of their gzip size. The published build strips them:
 * comments, indentation and blank lines. WGSL has no string literals, so
 * "//" always starts a comment. Development builds keep the source as is.
 */
export function minifyWgsl(source: string): string {
  return (
    source
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n")
      // Whitespace around punctuation and operators carry no meaning in WGSL
      // (identifiers and keywords stay separated: only spaces next to a
      // symbol go).
      .replace(/\s*([=+\-*/<>,;:{}()[\]!&|%^~.@])\s*/g, "$1")
      // 1.0 is 1., 0.5 is .5, and a vector of zeros needs none written.
      .replace(/(?<![\w.])(\d+)\.0(?![\d\w])/g, "$1.")
      .replace(/(?<![\w.])0\.(?=\d)/g, ".")
      .replace(/\b(vec[234]f)\(0\.\)/g, "$1()")
  );
}

/**
 * Shortens the shaders' own names (functions, constants, locals, structs
 * and their fields) to `A`, `B`… `Aa`… in the published build: ~1.7 KB gzip.
 * (A capital first: no keyword, builtin or two-letter local looks like that.)
 * One table serves every shader file, so code shared between files
 * (common.wgsl is prepended to each pass) keeps matching. Left alone:
 * entry points and override flags (JS names them), anything inside an
 * attribute (`@builtin(position)`), names of 1–2 letters (swizzles like
 * `.xy`), and a lowercase non-function name that is also called (it
 * shadows a builtin such as `max`).
 */
export function wgslRenames(sources: string[]): Map<string, string> {
  const all = sources.map(minifyWgsl).join("\n");
  const tokens = new Set(all.match(/[A-Za-z_]\w*/g));
  const declared = new Set(
    [...all.matchAll(/\b(?:fn|const|let|var(?:<[^>]*>)?|struct|alias)\s+([A-Za-z_]\w*)/g)].map(
      (m) => m[1] ?? "",
    ),
  );
  // Struct fields and parameters: a name before a colon. Overrides look the
  // same, but JS names those.
  const overrides = new Set([...all.matchAll(/\boverride\s+(\w+)/g)].map((m) => m[1]));
  for (const m of all.matchAll(/(?<![\w@.])([A-Za-z_]\w*):/g))
    if (m[1] && m[1] !== "default" && !overrides.has(m[1])) declared.add(m[1]);
  const fns = new Set([...all.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]));
  const keep = new Set(
    [...all.matchAll(/@(?:vertex|fragment|compute)[^{;]*?\bfn\s+(\w+)/g)].map((m) => m[1]),
  );
  for (const m of all.matchAll(/@\w+\(([^)]*)\)/g))
    for (const t of m[1]?.match(/\w+/g) ?? []) keep.add(t);
  for (const n of declared)
    if (!fns.has(n) && /^[a-z]/.test(n) && new RegExp(`\\b${n}\\(`).test(all)) keep.add(n);
  const uses = (n: string) => all.match(new RegExp(`\\b${n}\\b`, "g"))?.length ?? 0;
  const names = [...declared]
    .filter((n) => n.length > 2 && !keep.has(n) && !/^[xyzwrgba]+$/.test(n))
    .map((n) => ({ n, w: uses(n) * n.length }))
    .sort((a, b) => b.w - a.w || (a.n < b.n ? -1 : 1));
  const short = (k: number) => {
    const letter = (i: number) => String.fromCharCode(65 + (i % 26));
    if (k < 26) return letter(k);
    const rest = k - 26;
    return letter(rest) + "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(rest / 26)];
  };
  const map = new Map<string, string>();
  let k = 0;
  for (const { n } of names) {
    let s = short(k++);
    while (tokens.has(s)) s = short(k++);
    map.set(n, s);
  }
  return map;
}

export function renameWgsl(source: string, map: Map<string, string>): string {
  if (!map.size) return source;
  const re = new RegExp(`\\b(${[...map.keys()].join("|")})\\b`, "g");
  return source.replace(re, (n) => map.get(n) ?? n);
}

/**
 * Then, inside each function, its own parameters and variables to one
 * letter, in the order they come: `a`, `b`… mean something else in the next
 * function, so the same few letters serve them all, which gzip likes (0.2 KB).
 * Letters the function uses already are left to it, and so are names after a
 * dot (a field may share its name with a variable) and an entry point's
 * parameters, which carry attributes. Takes minified code: a function ends at the
 * brace that closes it.
 */
export function shortenLocals(source: string): string {
  let out = "";
  let from = 0;
  for (const m of source.matchAll(/\bfn \w+\(/g)) {
    if (m.index < from) continue;
    let end = source.indexOf("{", m.index) + 1;
    for (let depth = 1; depth > 0 && end < source.length; end++) {
      if (source[end] === "{") depth++;
      if (source[end] === "}") depth--;
    }
    const code = source.slice(m.index, end);
    out += source.slice(from, m.index);
    from = end;
    const params = code.slice(m[0].length, code.indexOf(")", m[0].length));
    const own = [
      // (An entry point's parameters carry attributes, and stay.)
      ...(code.includes("@") ? [] : [...params.matchAll(/(\w+):/g)].map((p) => p[1] ?? "")),
      ...[...code.matchAll(/\b(?:let|const|var) (\w+)/g)].map((v) => v[1] ?? ""),
    ].filter((name) => name.length > 1);
    const used = new Set(code.match(/\w+/g));
    const free = [..."abcdefghijklmnopqrstuvwxyz"].filter((c) => !used.has(c));
    const map = new Map<string, string>();
    for (const name of own) {
      if (map.has(name)) continue;
      const letter = free.shift();
      if (!letter) break;
      map.set(name, letter);
    }
    out += code.replace(/(?<![\w.])[A-Za-z_]\w*/g, (t) => map.get(t) ?? t);
  }
  return out + source.slice(from);
}

const shaderDir = join(import.meta.dirname, "src", "shaders");
const renames = wgslRenames(
  readdirSync(shaderDir)
    .filter((f) => f.endsWith(".wgsl"))
    .sort()
    .map((f) => readFileSync(join(shaderDir, f), "utf8")),
);

const wgsl = (): Plugin => ({
  name: "penumbra-wgsl-minify",
  enforce: "pre",
  async load(id) {
    const [file, query] = id.split("?");
    if (!file?.endsWith(".wgsl") || query !== "raw") return null;
    const code = shortenLocals(renameWgsl(minifyWgsl(await readFile(file, "utf8")), renames));
    return `export default ${JSON.stringify(code)};`;
  },
});

// Library build: ESM for bundlers and browsers. (The React entry keeps its
// "use client" directive, which Next.js needs: rolldown preserves it. The
// Svelte entry imports nothing from svelte, so it needs no external.) The bounce-light code stays
// a separate chunk (it is imported dynamically). The custom element is its
// own entry too: it shares the scene with the core through a common chunk
// and adds nothing to it.
export default defineConfig({
  plugins: [wgsl()],
  base: "./",
  // The worker is inlined as a blob (worker-inline.ts), where relative
  // imports can't resolve: bundle it as one file, bounce code included.
  worker: {
    format: "es",
    plugins: () => [wgsl()],
    rollupOptions: { output: { codeSplitting: false } },
  },
  build: {
    target: "es2022",
    outDir: "dist",
    sourcemap: true,
    // Vite keeps whitespace in ES library builds on purpose, so
    // consumers' bundlers keep the tree-shaking annotations; they minify
    // anyway. The size budget is measured on this output: conservative.
    lib: {
      entry: {
        index: "src/index.ts",
        react: "src/react.ts",
        vue: "src/vue.ts",
        svelte: "src/svelte.ts",
        element: "src/element.ts",
        css: "src/css.ts",
      },
      formats: ["es"],
    },
    rollupOptions: {
      // React and Vue come from the app (optional peer dependencies).
      external: ["react", "react-dom", "react/jsx-runtime", "vue"],
      // The WebGPU renderer in one chunk (webgpu.ts). Left to itself the
      // bundler puts what the worker's main-thread side also uses (the canvas,
      // the layout reader) and what the fallback does (anchor.ts) in chunks
      // of their own: three more requests, and 1 KB more, since small files
      // compress badly.
      output: {
        codeSplitting: {
          groups: [
            // A group takes its modules' imports along, so the shared code
            // is claimed for the core first.
            { name: "scene", priority: 2, test: /src\/(scene|anchor|light|material)\.ts/ },
            { name: "webgpu", priority: 1, test: /src\/webgpu\.ts/ },
          ],
        },
      },
    },
  },
});
