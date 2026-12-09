// tsc keeps the source's relative import specifiers ("./light.ts") in
// declaration files: rewriteRelativeImportExtensions only rewrites JS.
// Consumers resolve "./light.js" → light.d.ts everywhere, so rewrite them.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const dist = join(import.meta.dirname, "..", "dist");
for (const name of await readdir(dist)) {
  if (!name.endsWith(".d.ts")) continue;
  const file = join(dist, name);
  const source = await readFile(file, "utf8");
  const fixed = source.replace(/(from\s+|import\()(["'])(\.\.?\/[^"']+)\.ts\2/g, "$1$2$3.js$2");
  if (fixed !== source) await writeFile(file, fixed);
}
