import { createScene, type LightInput } from "penumbra-light";

// A dialog that dims the room (docs/recipes.md): the page's sun goes down
// and a lamp comes up over the question; closed, it is day again.
const day: LightInput[] = [
  { type: "directional", angle: 145, elevation: 48, strength: 0.42 },
  { type: "ambient", strength: 0.35 },
];
const evening: LightInput[] = [
  // Over the dialog's upper edge, wherever that is on this screen.
  {
    type: "point",
    at: "#ask",
    x: 0,
    y: -70,
    height: 170,
    size: 26,
    radius: 430,
    temperature: 3000,
    intensity: 1.35,
  },
  { type: "ambient", strength: 0.16 },
];
const quality = new URLSearchParams(location.search).get("quality") as "medium" | null;
const scene = createScene({ lights: day, ...(quality && { quality }) });
Object.assign(window, { penumbra: scene });

const ask = document.querySelector<HTMLDialogElement>("#ask");
const light = (lights: LightInput[], night: number) => {
  scene.setLights(lights, { duration: 500 });
  scene.setNight(night, { duration: 500 });
};
for (const table of document.querySelectorAll("li"))
  table.querySelector("button")?.addEventListener("click", () => {
    const which = ask?.querySelector("h2");
    const name = table.querySelector("h2")?.textContent ?? "";
    if (which) which.textContent = `Book ${name.charAt(0).toLowerCase()}${name.slice(1)}?`;
    ask?.showModal();
    light(evening, 0.95);
  });
// However it is closed: a button, or Escape.
ask?.addEventListener("close", () => light(day, 0));

const status = document.querySelector<HTMLElement>("#status");
scene.ready.then((mode) => {
  if (status) Object.assign(status, { textContent: mode }).dataset.state = "ready";
});
