import { createScene } from "penumbra-light";
import { LAMPS } from "penumbra-light/design";
import "penumbra-light/element";

const params = new URLSearchParams(location.search);
const only = params.get("lamp");
const theme = params.get("theme");
if (theme) document.documentElement.dataset.theme = theme;

const main = document.querySelector("main") as HTMLElement;
const style = document.createElement("style");
for (const lamp of LAMPS) {
  if (only && lamp.id !== only) continue;
  const section = document.createElement("section");
  section.id = lamp.id;
  section.innerHTML = `<h2>${lamp.title}</h2><p>${lamp.says}</p>${lamp.html}`;
  main.append(section);
  style.textContent += lamp.css;
}
document.head.append(style);

const renderer = params.get("renderer");
const scene = createScene({
  theme: theme === "light" || theme === "dark" ? theme : "auto",
  ...(renderer === "css" || renderer === "webgpu" ? { renderer } : {}),
});
(window as unknown as { penumbra: typeof scene }).penumbra = scene;
const status = document.querySelector("#status") as HTMLOutputElement;
void scene.ready.then((mode) => {
  status.textContent = mode;
  status.dataset.state = "ready";
});
