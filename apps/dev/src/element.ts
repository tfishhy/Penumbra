import type { PenumbraSceneElement } from "penumbra-light/element";

// The custom element in a real browser (e2e: element.spec.ts). Attributes
// from the query string are set first and the element defined after, as on
// a page whose HTML carries them: the scene starts with them, not with a
// change to them.
const el = document.querySelector<PenumbraSceneElement>("#scene");
const params = new URLSearchParams(location.search);
for (const name of ["theme", "quality", "night", "preset", "gloss", "transition", "css"]) {
  const value = params.get(name);
  if (value !== null) el?.setAttribute(name, value);
}
// Importing the module defines <penumbra-scene>, which upgrades `el`.
await import("penumbra-light/element");

const scene = el?.scene;
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
const status = document.querySelector<HTMLOutputElement>("#status");
void scene?.ready.then((mode) => {
  if (!status) return;
  status.textContent = mode;
  status.dataset.state = "ready";
});

// The button flips the `night` attribute: the element forwards it.
document.querySelector("#night")?.addEventListener("click", (e) => {
  const night = el?.getAttribute("night") === "1";
  el?.setAttribute("night", night ? "0" : "1");
  (e.currentTarget as HTMLButtonElement).textContent = night ? "Night" : "Day";
});
