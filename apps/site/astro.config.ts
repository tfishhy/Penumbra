import { satteri } from "@astrojs/markdown-satteri";
import { defineConfig } from "astro/config";
import { githubLinks } from "./src/github-links.ts";

// SITE_BASE: the path the site is served from. "/" on a domain or Cloudflare
// Pages; "/Penumbra/" on GitHub Pages (set by the deploy workflow).
const base = process.env.SITE_BASE ?? "/";

export default defineConfig({
  base,
  trailingSlash: "always",
  build: { format: "directory" },
  // docs/api.md links to ADRs with repo-relative paths; on the site they
  // point at GitHub.
  markdown: { processor: satteri({ hastPlugins: [githubLinks] }) },
  vite: {
    build: { target: "es2022" },
    // The engine's worker is inlined as a blob: one file, no splits.
    worker: { format: "es", rollupOptions: { output: { codeSplitting: false } } },
  },
});
