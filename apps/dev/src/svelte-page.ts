import type { Quality, Scene } from "penumbra-light";
import { depth, type SceneActionOptions, scene } from "penumbra-light/svelte";

// The Svelte bindings in a real browser (e2e: svelte.spec.ts), without
// Svelte: an action is a plain function, so this page calls `scene` and
// `depth` on DOM nodes and calls their `update` as Svelte would when a
// parameter changes. In a component this page is
//   <main use:scene={{ quality, night, onscene }}>
//     <div class="card" use:depth={{ z }}>…</div>
//     <button use:depth={{ z: 4, material: "gloss", hover: 8, press: 1 }}>Buy</button>
//   </main>

const $ = <T extends HTMLElement>(selector: string) => document.querySelector(selector) as T;
const status = $<HTMLOutputElement>("#status");

// ?quality= (the e2e pins "medium"), ?transition=ms eases night.
const params = new URLSearchParams(location.search);
const quality = (params.get("quality") ?? "auto") as Quality;
const transition = Number(params.get("transition") ?? 0);

let night = 0;
let z = 8;
const options = (): SceneActionOptions => ({
  quality,
  night,
  transition,
  onscene: (s: Scene | null) => {
    (window as unknown as { penumbra: Scene | null }).penumbra = s;
    void s?.ready.then((mode) => {
      status.textContent = mode;
      status.dataset.state = "ready";
    });
  },
});

const lit = scene($("#root"), options());
const card = depth($("#card"), { z });
depth($("#buy"), { z: 4, material: "gloss", hover: 8, press: 1 });

// Each click builds a new parameter object, as an inline `{{ … }}` in a
// template would: the action forwards only what changed.
$("#night").addEventListener("click", (e) => {
  night = night === 0 ? 1 : 0;
  (e.currentTarget as HTMLElement).textContent = night ? "Day" : "Night";
  lit.update?.(options());
});
$("#raise").addEventListener("click", () => {
  z = z === 8 ? 24 : 8;
  $("#z").textContent = `z = ${z}`;
  card.update?.({ z });
});
