import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

function docsPages(): Record<string, string> {
  const dir = resolve(import.meta.dirname, "docs");
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith(".html"))
      .map((f) => [`docs-${f.slice(0, -5)}`, resolve(dir, f)]),
  );
}

export default defineConfig({
  // Relative asset URLs: the build works from any path, such as the
  // /penumbra/ subpath on GitHub Pages.
  base: "./",
  // The engine's rendering worker is inlined as a blob (worker-inline.ts in
  // the core), where relative imports can't resolve: one file, no splits.
  worker: { format: "es", rollupOptions: { output: { codeSplitting: false } } },
  build: {
    // Top-level await (awaiting the GPU device) needs ES2022 output.
    target: "es2022",
    // Pages: the dev page, the material showcase, the bounce-light bench and
    // the React, Vue and Svelte bindings' and the custom element's test pages.
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        showcase: resolve(import.meta.dirname, "showcase.html"),
        glow: resolve(import.meta.dirname, "glow.html"),
        react: resolve(import.meta.dirname, "react.html"),
        vue: resolve(import.meta.dirname, "vue.html"),
        lab: resolve(import.meta.dirname, "lab.html"),
        switches: resolve(import.meta.dirname, "switches.html"),
        day: resolve(import.meta.dirname, "day.html"),
        tilt: resolve(import.meta.dirname, "tilt.html"),
        desk: resolve(import.meta.dirname, "desk.html"),
        notebook: resolve(import.meta.dirname, "notebook.html"),
        outlines: resolve(import.meta.dirname, "outlines.html"),
        flip: resolve(import.meta.dirname, "flip.html"),
        dialog: resolve(import.meta.dirname, "dialog.html"),
        component: resolve(import.meta.dirname, "component.html"),
        presets: resolve(import.meta.dirname, "presets.html"),
        robust: resolve(import.meta.dirname, "robust.html"),
        contrast: resolve(import.meta.dirname, "contrast.html"),
        scenarios: resolve(import.meta.dirname, "scenarios.html"),
        skill: resolve(import.meta.dirname, "skill.html"),
        letters: resolve(import.meta.dirname, "letters.html"),
        recipes: resolve(import.meta.dirname, "recipes.html"),
        lamps: resolve(import.meta.dirname, "lamps.html"),
        controls: resolve(import.meta.dirname, "controls.html"),
        element: resolve(import.meta.dirname, "element.html"),
        stylesheet: resolve(import.meta.dirname, "stylesheet.html"),
        svelte: resolve(import.meta.dirname, "svelte.html"),
        tutorial: resolve(import.meta.dirname, "tutorial.html"),
        tour: resolve(import.meta.dirname, "tour.html"),
        gallery: resolve(import.meta.dirname, "gallery.html"),
        directions: resolve(import.meta.dirname, "directions.html"),
        directionsPage: resolve(import.meta.dirname, "directions-page.html"),
        fixture: resolve(import.meta.dirname, "fixture.html"),
        preload: resolve(import.meta.dirname, "preload.html"),
        hero: resolve(import.meta.dirname, "hero.html"),
        readmeArticle: resolve(import.meta.dirname, "readme-article.html"),
        readmePricing: resolve(import.meta.dirname, "readme-pricing.html"),
        standing: resolve(import.meta.dirname, "standing.html"),
        play: resolve(import.meta.dirname, "play.html"),
        record: resolve(import.meta.dirname, "record.html"),
        // The docs pages, generated from docs/*.md by scripts/docs.ts.
        ...docsPages(),
      },
    },
  },
});
