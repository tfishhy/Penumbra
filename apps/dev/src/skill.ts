import { createScene, type Quality, type Scene } from "penumbra-light";
import dashboard from "../../../packages/skill/penumbra-depth/examples/dashboard.html?raw";
import landing from "../../../packages/skill/penumbra-depth/examples/landing.html?raw";
import modal from "../../../packages/skill/penumbra-depth/examples/modal.html?raw";

// The penumbra-depth skill's worked examples (roadmap 11.4), run exactly as
// the skill gives them: the fragment's styles and markup go into the page,
// and its module script runs with `createScene` from this build in place of
// its `import` line. ?example=dashboard|modal|landing.
const EXAMPLES: Record<string, string> = { dashboard, modal, landing };
const name = new URLSearchParams(location.search).get("example") ?? "dashboard";
const source = EXAMPLES[name] ?? dashboard;

const host = document.querySelector<HTMLElement>("#example");
const nameEl = document.querySelector("#name");
if (nameEl) nameEl.textContent = `Skill example: ${name}`;
const template = document.createElement("template");
template.innerHTML = source;
const script = template.content.querySelector("script");
script?.remove();
host?.append(template.content);

// ?quality= overrides the example's own (pixel tests pin "medium").
const quality = new URLSearchParams(location.search).get("quality") as Quality | null;
let scene: Scene | undefined;
const capture = (options: Parameters<typeof createScene>[0] = {}) => {
  scene = createScene(quality ? { ...options, quality } : options);
  return scene;
};
const code = (script?.textContent ?? "").replace(/^\s*import .* from "penumbra-light";$/m, "");
new Function("createScene", code)(capture);

(window as unknown as { penumbra: Scene | undefined }).penumbra = scene;
const status = document.querySelector<HTMLOutputElement>("#status");
void scene?.ready.then((m) => {
  if (!status) return;
  status.textContent = m === "webgpu" ? "WebGPU" : "No WebGPU: CSS fallback";
  status.dataset.state = "ready";
  status.dataset.mode = m;
});
