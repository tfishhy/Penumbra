// Bundle-size budget (brief §8, "about 30 KB"): what a page downloads to be
// lit must stay within 31 KB gzip. That is the core (the entry chunk and
// every chunk it imports statically) plus the renderer it uses, which the
// core loads with import(): the WebGPU one, or the CSS fallback. Raised from
// 30 by the owner in December 2026 at 30.59 KB (async shader compiles and the
// load fade), before the first release. Other import()ed chunks (bounce
// light, night…) are reported but not counted.
// Run after `pnpm build`.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 31;
const dist = join(import.meta.dirname, "..", "dist");

const gzipKb = (code: string) => gzipSync(code, { level: 9 }).length / 1024;
// `import … from "./x.js"`, `import "./x.js"` and `export … from "./x.js"`.
const staticImports = (code: string) =>
  [
    ...code.matchAll(
      /(?:^|[;\n}])\s*(?:import|export)\s*(?:[^"'()]*?from\s*)?["'](\.\/[^"']+)["']/g,
    ),
  ].map((m) => m[1] ?? "");
const dynamicImports = (code: string) =>
  [...code.matchAll(/import\(\s*["'](\.\/[^"']+)["']\s*\)/g)].map((m) => m[1] ?? "");

async function walk(entry: string) {
  const core = new Map<string, number>();
  const lazy = new Map<string, number>();
  const queue = [entry];
  while (queue.length) {
    const name = queue.pop() ?? "";
    if (core.has(name)) continue;
    const code = await readFile(join(dist, name), "utf8");
    core.set(name, gzipKb(code));
    queue.push(...staticImports(code).map((s) => s.slice(2)));
    for (const d of dynamicImports(code)) {
      const lazyName = d.slice(2);
      lazy.set(lazyName, gzipKb(await readFile(join(dist, lazyName), "utf8")));
    }
  }
  for (const name of core.keys()) lazy.delete(name);
  return { core, lazy };
}

const { core, lazy } = await walk("index.js");
const sum = (sizes: Map<string, number>) => [...sizes.values()].reduce((a, b) => a + b, 0);
// Each path: the core and one renderer, a chunk they share counted once.
const paths = await Promise.all(
  ["webgpu", "css-renderer"].map(async (name) => {
    const chunk = [...lazy.keys()].find((k) => k.startsWith(`${name}-`));
    if (!chunk) throw new Error(`no ${name} chunk in dist: is it loaded with import()?`);
    const chunks = new Map([...core, ...(await walk(chunk)).core]);
    return { name, chunks, total: sum(chunks) };
  }),
);
for (const [name, kb] of core) console.log(`  core  ${name.padEnd(28)} ${kb.toFixed(2)} KB gzip`);
for (const [name, kb] of lazy) console.log(`  lazy  ${name.padEnd(28)} ${kb.toFixed(2)} KB gzip`);
console.log(`core alone: ${sum(core).toFixed(2)} KB gzip`);
for (const { name, total } of paths)
  console.log(`core + ${name}: ${total.toFixed(2)} KB gzip (budget ${BUDGET_KB} KB)`);
// --breakdown (roadmap 26.2): each source module's share of the core, from
// the source maps. Every minified character is charged to the module its
// mapping segment comes from, and a chunk's gzip size is split in
// proportion (gzip compresses modules about alike, so the shares are
// estimates, good for finding what to move out).
if (process.argv.includes("--breakdown")) {
  const share = new Map<string, number>();
  for (const [name, kb] of paths[0]?.chunks ?? core) {
    const code = await readFile(join(dist, name), "utf8");
    const raw = await readFile(join(dist, `${name}.map`), "utf8").catch(() => null);
    if (!raw) {
      share.set(name, (share.get(name) ?? 0) + kb); // re-exports only: no map
      continue;
    }
    const map = JSON.parse(raw) as { sources: string[]; mappings: string };
    const chars = sourceChars(code, map);
    const all = [...chars.values()].reduce((a, b) => a + b, 0) || 1;
    for (const [source, n] of chars) {
      const key = source.replace(/^.*\/src\//, "");
      share.set(key, (share.get(key) ?? 0) + (kb * n) / all);
    }
  }
  for (const [source, kb] of [...share].sort((a, b) => b[1] - a[1]))
    console.log(`  ${source.padEnd(34)} ${kb.toFixed(2)} KB gzip`);
}

/** Minified characters per source, from a source map's mappings (VLQ). */
function sourceChars(code: string, map: { sources: string[]; mappings: string }) {
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const lines = code.split("\n");
  const out = new Map<string, number>();
  let source = 0;
  map.mappings.split(";").forEach((line, row) => {
    const width = lines[row]?.length ?? 0;
    let col = 0;
    const segments: [number, number][] = []; // [column, source]
    for (const seg of line.split(",")) {
      if (!seg) continue;
      const fields: number[] = [];
      let value = 0;
      let shift = 0;
      for (const c of seg) {
        const digit = B64.indexOf(c);
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else {
          fields.push(value & 1 ? -(value >> 1) : value >> 1);
          value = 0;
          shift = 0;
        }
      }
      col += fields[0] ?? 0;
      if (fields.length > 1) source += fields[1] ?? 0;
      segments.push([col, source]);
    }
    segments.forEach(([c, src], i) => {
      const end = segments[i + 1]?.[0] ?? width;
      const name = map.sources[src] ?? "?";
      out.set(name, (out.get(name) ?? 0) + Math.max(end - c, 0));
    });
  });
  return out;
}

for (const { name, total } of paths)
  if (total > BUDGET_KB) {
    console.error(`core + ${name} is over budget by ${(total - BUDGET_KB).toFixed(2)} KB`);
    process.exitCode = 1;
  }
