// Writes packages/core/llms.txt from docs/api.md. `src/llms.test.ts` fails
// when the two drift apart, so rerun this after editing the API reference.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { llmsText } from "./llms-text.ts";

const root = join(import.meta.dirname, "..");
const md = readFileSync(join(root, "..", "..", "docs", "api.md"), "utf8");
writeFileSync(join(root, "llms.txt"), llmsText(md));
console.log("wrote llms.txt");
