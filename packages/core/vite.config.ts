import { readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";

/**
 * The shaders are commented for reading (every line explained), and the
 * comments are ~2/3 of their gzip size. The published build strips them:
 * comments, indentation and blank lines. WGSL has no string literals, so
 * "//" always starts a comment. Development builds keep the source as is.
 */
export function minifyWgsl(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

const wgsl = (): Plugin => ({
  name: "penumbra-wgsl-minify",
  enforce: "pre",
  async load(id) {
    const [file, query] = id.split("?");
    if (!file?.endsWith(".wgsl") || query !== "raw") return null;
    return `export default ${JSON.stringify(minifyWgsl(await readFile(file, "utf8")))};`;
  },
});

// Library build: ESM for bundlers and browsers. (The React entry keeps its
// "use client" directive, which Next.js needs: rolldown preserves it.) The bounce-light code stays
// a separate chunk (it is imported dynamically).
export default defineConfig({
  plugins: [wgsl()],
  base: "./",
  // The worker is inlined as a blob (worker-inline.ts), where relative
  // imports can't resolve: bundle it as one file, bounce code included.
  worker: {
    format: "es",
    plugins: () => [wgsl()],
    rollupOptions: { output: { codeSplitting: false } },
  },
  build: {
    target: "es2022",
    outDir: "dist",
    sourcemap: true,
    // Vite keeps whitespace in ES library builds on purpose, so
    // consumers' bundlers keep the tree-shaking annotations; they minify
    // anyway. The size budget is measured on this output: conservative.
    lib: {
      entry: { index: "src/index.ts", react: "src/react.ts" },
      formats: ["es"],
    },
    rollupOptions: {
      // React comes from the app (an optional peer dependency).
      external: ["react", "react-dom", "react/jsx-runtime"],
    },
  },
});
