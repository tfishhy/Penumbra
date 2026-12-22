import { createScene, preload, type Quality } from "penumbra-light";

const params = new URLSearchParams(location.search);
if (params.get("preload") !== "0") preload();
await new Promise((r) => setTimeout(r, Number(params.get("wait") ?? 500)));
performance.mark("create-scene");
const scene = createScene({ quality: (params.get("quality") ?? "auto") as Quality });
Object.assign(window, { penumbra: scene });
const mode = await scene.ready;
performance.mark("lit");
const status = document.querySelector<HTMLElement>("#status");
if (status) {
  status.textContent = mode;
  status.dataset.mode = mode;
  status.dataset.state = "ready";
}
