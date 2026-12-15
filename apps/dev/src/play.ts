import { createScene, type LightInput, sunAt } from "penumbra-light";

// A playground for the home page's materials section: drag the line to
// compare, and slide through the day to move the sun.
const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// The lamp is a real light: switching it swaps data-light on its bulb.
const lamp = $(".plamp");
lamp.addEventListener("click", () => {
  const on = lamp.getAttribute("aria-pressed") !== "true";
  lamp.setAttribute("aria-pressed", String(on));
  const bulb = lamp.querySelector("i") as HTMLElement;
  if (on) bulb.setAttribute("data-light", "#ffb347");
  else bulb.removeAttribute("data-light");
});

const ambient: LightInput = { type: "ambient", strength: 0.35 };
const scene = createScene({ lights: [{ type: "directional", ...sunAt(16) }, ambient] });

// Time of day. Dusk runs from 18:00 to 20:00, then it's night and the lamp carries the room.
const time = $<HTMLInputElement>("#time");
const clock = $("#clock");
const setTime = () => {
  const t = Number(time.value);
  clock.textContent = `${String(Math.floor(t)).padStart(2, "0")}:${String(Math.round((t % 1) * 60) % 60).padStart(2, "0")}`;
  const dark = Math.min(1, Math.max(0, (t - 18) / 2));
  scene.setLights([{ type: "directional", ...sunAt(Math.min(t, 19)) }, ambient]);
  scene.setNight(0.85 * dark);
};
time.addEventListener("input", setTime);
setTime();

// The line: the overlay is clipped to the right of it.
const grid = $("#grid");
const handle = $(".wipe");
let at = 0.5;
const place = () => {
  const box = grid.getBoundingClientRect();
  handle.style.left = `${at * 100}%`;
  handle.setAttribute("aria-valuenow", String(Math.round(at * 100)));
  const canvas = document.querySelector<HTMLCanvasElement>("canvas[data-penumbra-overlay]");
  if (canvas) canvas.style.clipPath = `inset(0 0 0 ${box.left + box.width * at}px)`;
};
const move = (e: PointerEvent) => {
  const box = grid.getBoundingClientRect();
  at = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
  place();
};
handle.addEventListener("pointerdown", (e) => {
  handle.setPointerCapture(e.pointerId);
  handle.addEventListener("pointermove", move);
});
handle.addEventListener("pointerup", () => handle.removeEventListener("pointermove", move));
handle.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") at = Math.max(0, at - 0.05);
  if (e.key === "ArrowRight") at = Math.min(1, at + 0.05);
  place();
});
addEventListener("scroll", place, { passive: true });
addEventListener("resize", place);
// The overlay canvas appears once the renderer starts.
new MutationObserver(place).observe(document.body, { childList: true });
place();
