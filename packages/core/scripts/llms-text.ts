// Turns docs/api.md into llms.txt: the same reference as plain text for AI
// tools (https://llmstxt.org). Pictures are dropped (a model can't follow a
// relative image path, and they are only illustrations); links to other docs
// become absolute GitHub URLs so they still resolve outside the repo.

const REPO = "https://github.com/tfishhy/Penumbra/blob/main/docs/";

const HEADER = `# Penumbra (penumbra-light)

> Real lighting for web UI: WebGPU shadows, ambient occlusion, highlights and bounce light drawn over live HTML, with a CSS box-shadow fallback. Mark elements with \`data-depth\` (height in px), optionally \`data-material\`, and call \`createScene()\`.

This file is generated from docs/api.md by \`pnpm --filter penumbra-light llms\`; edit that file, not this one.

Install: \`npm i penumbra-light\`. The engine never changes layout, hit-testing, focus order or the accessibility tree.

AI coding agents: run \`npx penumbra-light skill\` in the project root. It installs the penumbra-depth skill (into .agents/skills, .claude/skills and the project's other agent folders), which says how much depth each kind of element gets, which material, and when to add a light.

`;

/** Splits a markdown table row into its cells (pipes inside backticks, written `\|`, stay put). */
const cells = (row: string) =>
  row
    .slice(1, -1)
    .split(/(?<!\\)\|/)
    .map((c) => c.trim());

/** Drops the image column of a table whose header ends in "Image". */
function dropImageColumns(lines: string[]): string[] {
  const out: string[] = [];
  let drop = -1;
  for (const line of lines) {
    if (!line.startsWith("|")) {
      drop = -1;
      out.push(line);
      continue;
    }
    const row = cells(line);
    if (drop < 0 && row.at(-1) === "Image") drop = row.length - 1;
    if (drop >= 0) row.splice(drop, 1);
    out.push(drop >= 0 ? `| ${row.join(" | ")} |` : line);
  }
  return out;
}

export function llmsText(md: string): string {
  const lines = dropImageColumns(md.split("\n"));
  let text = lines
    .join("\n")
    // The reference's own title line becomes a section of this file.
    .replace(/^# API reference.*\n/, "## API reference\n")
    .replace(", each with a picture rendered by the engine (click for full size)", "")
    // "([image](images/x.png))" asides and any remaining image links go.
    .replace(/ ?\(\[image\]\([^)]*\)\)/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    // Links to other docs: absolute, so they work from anywhere.
    .replace(/\]\((?!https?:|#)([^)]+)\)/g, (_, path: string) => `](${REPO}${path})`);
  // Headings shift down one level under the file's own title.
  text = text.replace(/^(#{2,5}) /gm, "#$1 ").replace(/^### API reference/m, "## API reference");
  return `${HEADER}${text.trim()}\n`;
}
