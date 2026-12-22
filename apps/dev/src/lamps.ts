import { createScene } from "penumbra-light";
import { CONTROLS, CUTS, controlCode, cutCode, LAMPS, lampCode } from "penumbra-light/design";
import "penumbra-light/element";

const params = new URLSearchParams(location.search);
// controls.html and cut-outs.html are the same page with other lists.
const list = document.querySelector("#lamps") as HTMLElement;
const [kind, pieces, codeOf] =
  list.dataset.of === "controls"
    ? (["control", CONTROLS, controlCode] as const)
    : list.dataset.of === "cuts"
      ? (["cut", CUTS, cutCode] as const)
      : (["lamp", LAMPS, lampCode] as const);
const only = params.get(kind);
const root = document.documentElement;
type Theme = "light" | "dark";
const asked = params.get("theme");
let theme: Theme =
  asked === "light" || asked === "dark"
    ? asked
    : matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";

const style = document.createElement("style");
for (const lamp of pieces) {
  if (only && lamp.id !== only) continue;
  const section = document.createElement("section");
  section.id = lamp.id;
  section.className = `lamp ${kind}`;
  section.innerHTML = `<div class="lamp-text"><h2></h2><p></p></div>
    <div class="lamp-stage">${kind === "control" ? `<div class="control-card" data-depth="10">${lamp.html}</div>` : lamp.html}</div>
    <div class="lamp-code"><span class="mono">HTML and CSS</span><button type="button">Copy</button><pre tabindex="0"><code></code></pre></div>`;
  (section.querySelector(".lamp-text h2") as HTMLElement).textContent = lamp.title;
  (section.querySelector(".lamp-text p") as HTMLElement).textContent = lamp.says;
  const code = codeOf(lamp.id);
  (section.querySelector("code") as HTMLElement).textContent = `${lamp.html}\n\n${lamp.css}`;
  const pre = section.querySelector("pre") as HTMLElement;
  pre.setAttribute("role", "region");
  pre.setAttribute("aria-label", `Code: ${lamp.title}`);
  const copy = section.querySelector(".lamp-code button") as HTMLButtonElement;
  copy.setAttribute("aria-label", `Copy the code of: ${lamp.title}`);
  copy.addEventListener("click", async () => {
    // With what the page needs, as `npx penumbra-light lamp` (or `control`) prints it.
    const done = await navigator.clipboard.writeText(code).then(
      () => true,
      () => false,
    );
    copy.textContent = done ? "Copied" : "Select it";
    setTimeout(() => {
      copy.textContent = "Copy";
    }, 1500);
  });
  list.append(section);
  style.textContent += lamp.css;
}
document.head.append(style);

const buttons = document.querySelectorAll<HTMLButtonElement>("[data-theme-is]");
const paint = () => {
  root.classList.toggle("night", theme === "dark");
  for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.themeIs === theme));
};
paint();

const renderer = params.get("renderer");
const scene = createScene({
  theme,
  ...(renderer === "css" || renderer === "webgpu" ? { renderer } : {}),
});
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
for (const b of buttons)
  b.addEventListener("click", () => {
    theme = b.dataset.themeIs as Theme;
    paint();
    scene.setTheme(theme);
    const url = new URL(location.href);
    url.searchParams.set("theme", theme);
    history.replaceState(null, "", url);
  });
const status = document.querySelector("#status") as HTMLOutputElement;
void scene.ready.then((mode) => {
  status.textContent =
    mode === "webgpu" ? "Lit by WebGPU" : mode === "css" ? "Lit by the CSS fallback" : "Unlit";
  status.dataset.state = "ready";
});
