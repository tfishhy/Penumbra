// Bundle-size budget (brief §8): the core, i.e. the entry chunk and every
// chunk it imports statically, must stay within 30 KB gzip. Chunks loaded
// with import() (the bounce light) are reported but not counted.
// Run after `pnpm build`.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 30;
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
const total = [...core.values()].reduce((a, b) => a + b, 0);
for (const [name, kb] of core) console.log(`  core  ${name.padEnd(28)} ${kb.toFixed(2)} KB gzip`);
for (const [name, kb] of lazy) console.log(`  lazy  ${name.padEnd(28)} ${kb.toFixed(2)} KB gzip`);
console.log(`core total: ${total.toFixed(2)} KB gzip (budget ${BUDGET_KB} KB)`);
if (total > BUDGET_KB) {
  console.error(`Over budget by ${(total - BUDGET_KB).toFixed(2)} KB`);
  process.exit(1);
}
