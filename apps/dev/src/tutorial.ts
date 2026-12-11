import { createScene, type LightInput, type Quality, type SceneOptions } from "penumbra-light";

// docs/tutorial.md, rendered at each step: ?step=1..7 (default 7). Each step
// keeps everything before it and adds one tool, exactly as the doc's
// snippets do. ?quality= pins the lighting resolution (tests pin medium).
const params = new URLSearchParams(location.search);
const step = Math.min(7, Math.max(1, Number(params.get("step") ?? 7) || 7));

/** Set attributes on every element matching a selector. */
function mark(selector: string, attrs: Record<string, string>) {
  for (const el of document.querySelectorAll(selector))
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
}

// Step 1: one height, so the default sun has something to shade.
mark(".card", { "data-depth": "8" });

// Step 2: heights by role (the height ladder).
if (step >= 2) {
  mark(".top", { "data-depth": "6" }); // top bar
  mark(".side", { "data-depth": "2" }); // sidebar: barely off the page
  mark(".card button, .avatar", { "data-depth": "3" }); // inside a card: relative to it
  mark(".knob", { "data-depth": "4" }); // toggle knobs over flat tracks
  mark(".actions > .primary", { "data-depth": "4" }); // primary buttons
  mark(".toast", { "data-depth": "20" }); // a toast floats above everything
  // The heading has no background: a box shadow would show a plate behind
  // its letters, so it casts the shadow of its letters instead.
  mark("h1", { "data-depth": "6", "data-depth-shape": "text" });
}

// Step 3: things you click rise on hover and sink when pressed.
if (step >= 3) mark("button", { "data-depth-hover": "10", "data-depth-press": "1" });

// Step 4: materials, only where they say something.
if (step >= 4) {
  mark(".primary", { "data-material": "gloss" });
  mark(".knob", { "data-material": "plastic" });
  mark(".toast", { "data-material": "glass" });
  mark(".dot", { "data-depth": "2", "data-material": "emissive", "data-emission": "#22c55e" });
}

// Step 6: the dark palette (the doc uses a prefers-color-scheme media query
// with theme "auto"; here the class forces it for the screenshot).
if (step >= 6) document.documentElement.classList.add("dark");

/** A warm lamp over the middle of the card grid, in document px. */
function lamp(): LightInput {
  const r = document.querySelector(".grid")?.getBoundingClientRect() ?? new DOMRect(0, 0, 600, 300);
  return {
    type: "point",
    x: r.left + scrollX + r.width / 2,
    y: r.top + scrollY + r.height / 2,
    height: 220,
    temperature: 3200,
    radius: 600,
    ...(step >= 7 ? { haze: 0.3 } : {}),
  };
}

const options: SceneOptions = {
  quality: (params.get("quality") ?? "auto") as Quality,
  // ?renderer=css: the CSS fallback (roadmap 17.1 compares its pools with the GPU's).
  renderer: (params.get("renderer") ?? "auto") as "auto" | "webgpu" | "css",
};
if (step >= 5) {
  options.lights =
    step >= 6
      ? [{ type: "ambient", strength: 0.3 }, lamp(), { type: "cursor" }]
      : [
          // The default sun stays beside the lamp (roadmap 17.2); ?sun=0
          // drops it, the way step 5 looked before.
          ...(params.get("sun") === "0" ? [] : [{ type: "directional" } as LightInput]),
          { type: "ambient" },
          // ?lamp=0 leaves only the cursor (roadmap 16.2's test).
          ...(params.get("lamp") === "0" ? [] : [lamp()]),
          { type: "cursor" },
        ];
}
if (step >= 6) {
  options.theme = "dark";
  options.night = 0.6;
}
if (step >= 7) {
  // A text-shaped heading mirrors its letters, as it casts them.
  options.floor = { gloss: 0.3 };
}

const scene = createScene(options);
(window as unknown as { penumbra: typeof scene }).penumbra = scene;

const status = document.querySelector<HTMLOutputElement>("#status");
void scene.ready.then((m) => {
  if (!status) return;
  status.textContent = `Step ${step} · ${m === "webgpu" ? "WebGPU" : "CSS fallback"}`;
  status.dataset.state = "ready";
  status.dataset.mode = m;
});

// Step 7: what the lighting costs, from scene.stats().
if (step >= 7) {
  const out = document.querySelector<HTMLOutputElement>("#stats");
  setInterval(() => {
    const s = scene.stats();
    if (!out) return;
    const gpu = s.gpu?.totalMs;
    out.textContent = `scene.stats(): ${s.slabs} lit elements · ${s.level} · ${s.lightingSize.join("×")}${
      gpu === undefined ? "" : ` · ${gpu.toFixed(2)} ms GPU`
    }`;
  }, 1000);
}
