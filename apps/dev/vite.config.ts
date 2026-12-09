import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset URLs: the build works from any path, such as the
  // /penumbra/ subpath on GitHub Pages.
  base: "./",
  build: {
    // Top-level await (awaiting the GPU device) needs ES2022 output.
    target: "es2022",
    // Pages: the dev page, the material showcase, the bounce-light bench and
    // the React bindings' test page.
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        showcase: resolve(import.meta.dirname, "showcase.html"),
        glow: resolve(import.meta.dirname, "glow.html"),
        react: resolve(import.meta.dirname, "react.html"),
      },
    },
  },
});
