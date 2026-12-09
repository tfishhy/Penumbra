import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths, so the built page works from any sub-path
  // (e.g. GitHub Pages at /<repo>/bench/).
  base: "./",
  build: { target: "es2022" },
});
