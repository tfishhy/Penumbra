import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { firstLight } from "penumbra-light/first";
import { defineConfig } from "vite";
import { DAY } from "./src/home-lights.ts";

function pagesIn(folder: string): Record<string, string> {
  const dir = resolve(import.meta.dirname, folder);
  if (!existsSync(dir)) return {};
  return Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith(".html"))
      .map((f) => [`${folder}-${f.slice(0, -5)}`, resolve(dir, f)]),
  );
}

/** What the home page's light loads with import(), as the network panel shows it. */
const HOME_NEEDS = [
  "webgpu",
  "gpu-timer",
  "auto-quality",
  "hue",
  "caustics",
  "bloom",
  "lift",
  "follow",
  "has-components",
];

export default defineConfig({
  plugins: [
    {
      // The home page's shadows with its first paint, until WebGPU has drawn.
      name: "first-light",
      transformIndexHtml: (_, { filename }) =>
        filename === resolve(import.meta.dirname, "index.html")
          ? [
              {
                tag: "style",
                children: firstLight({ lights: DAY }),
                injectTo: "head",
              },
            ]
          : [],
    },
    {
      // The renderer and what this page's lights need are found only once the
      // scripts before them have run, each step a round trip to the server.
      // Asked for from the head they come with the rest; only where there is
      // WebGPU to use them.
      name: "early-renderer",
      transformIndexHtml: {
        order: "post",
        handler: (_, { filename, bundle }) => {
          if (!bundle || filename !== resolve(import.meta.dirname, "index.html")) return [];
          const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
          const files = new Set<string>();
          const add = (file: string) => {
            const chunk = chunks.find((c) => c.fileName === file);
            if (!chunk || files.has(file)) return;
            files.add(file);
            chunk.imports.forEach(add);
          };
          for (const name of HOME_NEEDS) {
            const chunk = chunks.find((c) => c.name === name);
            // (Renamed or gone: say so, or the hint is quietly of no use.)
            if (!chunk) throw new Error(`HOME_NEEDS: there is no chunk "${name}"`);
            add(chunk.fileName);
          }
          return [
            {
              tag: "script",
              children: `if(navigator.gpu)for(const f of${JSON.stringify([...files])}){const l=document.createElement("link");l.rel="modulepreload";l.href=f;document.head.append(l)}`,
              injectTo: "head-prepend",
            },
          ];
        },
      },
    },
  ],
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
        readme: resolve(import.meta.dirname, "readme.html"),
        readmeArticle: resolve(import.meta.dirname, "readme-article.html"),
        readmePricing: resolve(import.meta.dirname, "readme-pricing.html"),
        standing: resolve(import.meta.dirname, "standing.html"),
        play: resolve(import.meta.dirname, "play.html"),
        record: resolve(import.meta.dirname, "record.html"),
        moving: resolve(import.meta.dirname, "moving.html"),
        // The gallery's example sites.
        ...pagesIn("sites"),
        // The docs pages, generated from docs/*.md by scripts/docs.ts.
        ...pagesIn("docs"),
      },
    },
  },
});
