import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset URLs: the build works from any path, such as the
  // /penumbra/ subpath on GitHub Pages.
  base: "./",
  // Top-level await in main.ts (awaiting the GPU device) needs ES2022 output.
  build: { target: "es2022" },
});
