// The landing page: the engine, the lights on/off switch, the copy button.
import { startEngine } from "./engine.ts";

// Depth as a CSS variable too, for the lights-off comparison shadows.
for (const el of document.querySelectorAll<HTMLElement>("[data-depth]")) {
  el.style.setProperty("--d", el.dataset.depth ?? "8");
}

const engine = startEngine();

const toggle = document.getElementById("lights-switch");
const label = document.getElementById("lights-label");
toggle?.addEventListener("click", () => {
  const on = toggle.getAttribute("aria-checked") !== "true";
  toggle.setAttribute("aria-checked", String(on));
  if (label) label.textContent = on ? "Lights on." : "Lights off.";
  engine.setLights(on);
});

const copy = document.getElementById("copy-install");
copy?.addEventListener("click", async () => {
  await navigator.clipboard?.writeText("npm i penumbra-light").catch(() => {});
  const code = copy.querySelector("code");
  if (!code) return;
  code.textContent = "Copied";
  setTimeout(() => {
    code.textContent = "npm i penumbra-light";
  }, 1200);
});
