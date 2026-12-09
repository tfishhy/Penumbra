/**
 * Copy the built engine (packages/core/dist) to public/lib/, so the
 * playground's preview can load it through an import map: examples then
 * import "penumbra-light" exactly as an app would.
 */
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const from = resolve(here, "../../../packages/core/dist");
const to = resolve(here, "../public/lib");

const files = readdirSync(from).filter((f) => f.endsWith(".js") && f !== "react.js");
if (!files.includes("index.js"))
  throw new Error(`${from} has no index.js: build penumbra-light first`);
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const f of files) cpSync(join(from, f), join(to, f));
console.log(`copied ${files.length} engine files to public/lib/`);
