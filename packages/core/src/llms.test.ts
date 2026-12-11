import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { llmsText } from "../scripts/llms-text.ts";

const core = join(import.meta.dirname, "..");
const apiMd = readFileSync(join(core, "..", "..", "docs", "api.md"), "utf8");
const llms = readFileSync(join(core, "llms.txt"), "utf8");

describe("llms.txt", () => {
  it("matches docs/api.md (run `pnpm --filter penumbra-light llms` after editing it)", () => {
    expect(llms).toBe(llmsText(apiMd));
  });

  it("carries every section of the reference", () => {
    for (const [, title] of apiMd.matchAll(/^#{2,4} (.+)$/gm)) {
      expect(llms).toContain(` ${title}\n`);
    }
  });

  it("has no pictures or links that only resolve inside the repo", () => {
    expect(llms).not.toMatch(/<img src|<a href|\]\(images\//);
    for (const [, url] of llms.matchAll(/\]\(([^)]+)\)/g)) expect(url).toMatch(/^https:\/\//);
  });

  it("starts the way llmstxt.org asks: a title, then a one-line summary", () => {
    expect(llms).toMatch(/^# .+\n\n> .+\n/);
  });
});
