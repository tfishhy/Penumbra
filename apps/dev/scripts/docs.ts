// Builds the docs section of the site from docs/*.md: one HTML page per topic
// with a sidebar (apps/dev/docs/*.html, which Vite then bundles), a markdown
// copy of each page next to it (public/docs/*.md) and llms.txt at the site
// root, so people and AI agents read the same text. Runs before `vite` and
// `vite build`; the output is generated, not committed.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { Marked } from "marked";

const app = join(import.meta.dirname, "..");
const repo = join(app, "..", "..");
const GITHUB = "https://github.com/tfishhy/Penumbra/blob/main/";

/** The sidebar: groups of [file in docs/ without .md, page slug, title]. */
const GROUPS: [string, [string, string, string][]][] = [
  [
    "Start",
    [
      ["install", "install", "Install"],
      ["tutorial", "tutorial", "Tutorial"],
      ["agents", "agents", "Use with an AI agent"],
      ["frameworks", "frameworks", "Frameworks"],
    ],
  ],
  [
    "Light a page",
    [
      ["website-lighting", "website-lighting", "Lighting a website"],
      ["recipes", "recipes", "Recipes"],
      ["lamps", "lamps", "Lamps to copy"],
      ["controls", "controls", "Controls to copy"],
      ["dark-themes", "dark-themes", "Dark pages"],
      ["phones", "phones", "Phones"],
      ["scrolling", "scrolling", "Scrolling"],
    ],
  ],
  [
    "Reference",
    [
      ["api", "api", "API"],
      ["compatibility", "compatibility", "Browser support"],
      ["performance", "performance", "Performance"],
      ["troubleshooting", "troubleshooting", "Troubleshooting"],
      ["HOW_IT_WORKS", "how-it-works", "How it works"],
      ["releases", "releases", "Releases"],
    ],
  ],
];
const PAGES = GROUPS.flatMap(([, items]) => items);
const slugOf = new Map(PAGES.map(([file, slug]) => [`${file}.md`, slug]));

/** GitHub's heading ids, so links like api.md#at-a-glance keep working. */
const githubSlug = (text: string) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .trim()
    .replace(/\s/g, "-");

/** Rewrites a link found in docs/*.md for the site. */
function rewrite(url: string): string {
  if (/^(https?:|mailto:|#)/.test(url)) return url;
  const [path = "", hash = ""] = url.split("#");
  const anchor = hash ? `#${hash}` : "";
  const slug = slugOf.get(path);
  if (slug) return `${slug}.html${anchor}`;
  // Images are bundled by Vite from the repo's docs/images.
  if (path.startsWith("images/")) return `../../../docs/${path}`;
  // Anything else (ADRs, source files) opens on GitHub.
  return GITHUB + posix.normalize(posix.join("docs", path)) + anchor;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function render(md: string): string {
  const seen = new Map<string, number>();
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        let id = githubSlug(text);
        const n = seen.get(id) ?? 0;
        seen.set(id, n + 1);
        if (n) id = `${id}-${n}`;
        return `<h${depth} id="${id}">${text}</h${depth}>\n`;
      },
    },
  });
  const html = marked.parse(md, { async: false });
  // Links and images, in markdown and in raw HTML alike.
  return html.replace(/(href|src)="([^"]+)"/g, (_, attr, url) => `${attr}="${rewrite(url)}"`);
}

// Use the rendered headings so search targets share the renderer's duplicate ids.
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

function sections(body: string, slug: string, title: string) {
  return body
    .split(/(?=<h[1-6] id=")/)
    .filter((part) => part.trim())
    .map((part) => {
      const heading = part.match(/^<h([1-6]) id="([^"]*)">(.*?)<\/h\1>/s);
      const anchor = heading && heading[1] !== "1" ? heading[2] : "";
      return {
        href: `${slug}.html${anchor ? `#${anchor}` : ""}`,
        title,
        heading: plain(heading?.[3] ?? ""),
        text: plain(part.slice(heading?.[0].length ?? 0)),
      };
    });
}

const sidebar = (current: string) =>
  GROUPS.map(
    ([label, items]) =>
      `<p>${label}</p><ul>${items
        .map(
          ([, slug, title]) =>
            `<li><a href="${slug}.html"${slug === current ? ' aria-current="page"' : ""}>${title}</a></li>`,
        )
        .join("")}</ul>`,
  ).join("");

/** Where the site is published; canonical links, the sitemap and share cards point here. */
const SITE = "https://tfishhy.github.io/Penumbra/";

/** What a page is found by, where the name in the menu says too little. */
const SEARCH_TITLES: Record<string, string> = {
  "website-lighting": "How to add lighting to a website",
  install: "Install Penumbra: lighting for HTML pages",
  tutorial: "Tutorial: light a web page step by step",
  recipes: "Website lighting recipes: sun, lamps, neon, night",
  lamps: "Glowing lamps and buttons in HTML to copy",
  "dark-themes": "Lighting a dark theme website",
  frameworks: "Lighting and shadows in React, Vue and Svelte",
};

function page(slug: string, name: string, body: string, description: string): string {
  const title = SEARCH_TITLES[slug] ?? name;
  const i = PAGES.findIndex(([, s]) => s === slug);
  const prev = PAGES[i - 1];
  const next = PAGES[i + 1];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} · Penumbra docs</title>
<meta name="description" content="${esc(description)}" />
<link rel="icon" type="image/svg+xml" href="../penumbra.svg" />
<link rel="alternate" type="text/markdown" href="${slug}.md" />
<link rel="canonical" href="${SITE}docs/${slug}.html" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Penumbra" />
<meta property="og:title" content="${esc(title)} · Penumbra docs" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${SITE}docs/${slug}.html" />
<meta property="og:image" content="${SITE}og.png" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,300;6..72,400;6..72,500&family=Hanken+Grotesk:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" />
<link rel="stylesheet" href="/src/home.css" />
<link rel="stylesheet" href="/src/site.css" />
<link rel="stylesheet" href="/src/docs-tools.css" />
<script type="module" src="/src/docs-tools.ts"></script>
</head>
<body>
<header class="nav">
<a class="brand" href="../"><span class="mark" aria-hidden="true"></span>Penumbra</a>
<nav aria-label="Site"><a href="../">Home</a><a href="../gallery.html">Gallery</a><a href="../directions.html">Directions</a><a href="install.html" aria-current="page">Docs</a></nav>
<a class="nav-gh" href="https://github.com/tfishhy/Penumbra"><span>Star on </span>GitHub</a>
</header>
<div class="docs">
<nav class="docs-nav" aria-label="Docs">
<button type="button" class="docs-search" aria-haspopup="dialog" hidden>Search docs <kbd aria-hidden="true">/</kbd></button>
${sidebar(slug)}</nav>
<dialog class="search-panel" aria-label="Search docs">
<div class="search-bar">
<input type="search" aria-label="Search docs" placeholder="Search docs…" autocomplete="off" />
<button type="button">Close</button>
</div>
<p role="status"></p>
<div class="search-results"></div>
</dialog>
<main class="prose">
${body}
<footer class="docs-foot">
${prev ? `<a href="${prev[1]}.html">Previous: ${prev[2]}</a>` : "<span></span>"}
${next ? `<a href="${next[1]}.html">Next: ${next[2]}</a>` : "<span></span>"}
<p>This page as markdown: <a href="${slug}.md">${slug}.md</a>. The whole API for AI agents: <a href="../llms.txt">llms.txt</a>.</p>
</footer>
</main>
</div>
</body>
</html>
`;
}

const outHtml = join(app, "docs");
const outMd = join(app, "public", "docs");
rmSync(outHtml, { recursive: true, force: true });
rmSync(outMd, { recursive: true, force: true });
mkdirSync(outHtml, { recursive: true });
mkdirSync(outMd, { recursive: true });
const index: ReturnType<typeof sections> = [];
for (const [file, slug, title] of PAGES) {
  const md = readFileSync(join(repo, "docs", `${file}.md`), "utf8");
  const first = md.split(/\r?\n\s*\r?\n/).find((p) => p && !p.startsWith("#")) ?? title;
  const description = first.replace(/[`*_[\]]|\(([^)]*)\)/g, "").slice(0, 160);
  const body = render(md);
  index.push(...sections(body, slug, title));
  const html = page(slug, title, body, description.replace(/\s+/g, " "));
  writeFileSync(join(outHtml, `${slug}.html`), html);
  if (slug === "install") writeFileSync(join(outHtml, "index.html"), html);
  writeFileSync(join(outMd, `${slug}.md`), md);
}
writeFileSync(join(outMd, "search.json"), JSON.stringify(index));
copyFileSync(join(repo, "packages", "core", "llms.txt"), join(app, "public", "llms.txt"));

// For search engines: every published page, and where to find the list.
const urls = [
  "",
  "gallery.html",
  "directions.html",
  ...PAGES.map(([, slug]) => `docs/${slug}.html`),
];
writeFileSync(
  join(app, "public", "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join("\n")}\n</urlset>\n`,
);
writeFileSync(
  join(app, "public", "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`,
);
console.log(`docs: ${PAGES.length} pages`);
