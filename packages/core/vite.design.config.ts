import { defineConfig } from "vite";

// penumbra-light/design, on its own: built together with the core it would
// share light.ts through a third chunk, and gzipped apart the core grows
// (it did by 0.2 KB when emboss.ts was split off). It is a tool for the
// terminal and for agents; a page that lights itself never loads it. So is
// penumbra-light/first, which writes a stylesheet before there is a page.
export default defineConfig({
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: false,
    lib: { entry: { design: "src/design.ts", first: "src/first.ts" }, formats: ["es"] },
  },
});
