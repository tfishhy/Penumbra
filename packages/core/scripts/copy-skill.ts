// Copies the agent skill (packages/skill/penumbra-depth) into the package,
// so `npx penumbra-light skill` can install it from npm.
import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";

const from = join(import.meta.dirname, "..", "..", "skill", "penumbra-depth");
const to = join(import.meta.dirname, "..", "skill", "penumbra-depth");
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
