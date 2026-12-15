import { createScene, type LightInput, sunAt } from "penumbra-light";

// A playground for the home page's materials section: drag the line to
// compare, and slide through the day to move the sun.
// On the home page this runs in a frame: hide the title and tell the page how tall it is.
if (location.hash === "#embed") {
  document.documentElement.classList.add("embed");
  new ResizeObserver(() =>
    parent.postMessage({ penumbraPlayHeight: document.body.scrollHeight }, "*"),
  ).observe(document.body);
}

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// The lamp is a real light: switching it swaps data-light on its bulb.
const lamp = $(".plamp");
lamp.addEventListener("click", () => {
  const on = lamp.getAttribute("aria-pressed") !== "true";
  lamp.setAttribute("aria-pressed", String(on));
  const bulb = lamp.querySelector("i") as HTMLElement;
  for (const a of ["data-light", "data-emission", "data-backlight"]) {
    if (on) bulb.setAttribute(a, "#ffb347");
    else bulb.removeAttribute(a);
  }
  if (on) bulb.setAttribute("data-material", "emissive");
  else bulb.removeAttribute("data-material");
});

const ambient: LightInput = { type: "ambient", strength: 0.35 };
const scene = createScene({ lights: [{ type: "directional", ...sunAt(16) }, ambient] });

// Time of day. sunAt() swaps the sun for the moon at 18:00, so fade one into
// the other through dusk (17:30 to 19:30) instead of jumping.
const time = $<HTMLInputElement>("#time");
const clock = $("#clock");
const moon = sunAt(0);
const setTime = () => {
  const t = Number(time.value);
  const h = Math.floor(t);
  const m = Math.round((t % 1) * 60) % 60;
  const label = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
  clock.textContent = label;
  time.setAttribute("aria-valuetext", label);
  const dark = Math.min(1, Math.max(0, (t - 17.5) / 2));
  const sun = sunAt(Math.min(t, 17.99));
  const lights: LightInput[] = [ambient];
  if (dark < 1) {
    lights.push({
      type: "directional",
      ...sun,
      intensity: (sun.intensity ?? 1) * (1 - dark),
      strength: (sun.strength ?? 0.3) * (1 - dark),
    });
  }
  if (dark > 0) {
    lights.push({
      type: "directional",
      ...moon,
      intensity: (moon.intensity ?? 0.3) * dark,
      strength: (moon.strength ?? 0.2) * dark,
    });
  }
  scene.setLights(lights);
  scene.setNight(0.85 * dark);
};
time.addEventListener("input", setTime);
// On the home page the slider lives outside the frame and sends the time here.
addEventListener("message", (e) => {
  const t = (e.data as { penumbraTime?: number } | null)?.penumbraTime;
  if (e.source === parent && typeof t === "number") {
    time.value = String(t);
    setTime();
  }
});
setTime();

// The line: the overlay is clipped to the scene, right of the line.
const grid = $("#grid");
const handle = $(".wipe");
const without = $(".wipe-labels span");
// Start fully lit; the line waits at the left edge to be pulled.
let at = 0;
const place = () => {
  const box = grid.getBoundingClientRect();
  // Keep the knob inside the scene even at the edges.
  handle.style.left = `clamp(16px, ${at * 100}%, calc(100% - 16px))`;
  without.style.opacity = at > 0.12 ? "1" : "0";
  handle.setAttribute("aria-valuenow", String(Math.round(at * 100)));
  const canvas = document.querySelector<HTMLCanvasElement>("canvas[data-penumbra-overlay]");
  if (canvas) {
    // Light only the scene, right of the line. Insets are measured from the
    // canvas, which can be larger than the window.
    const c = canvas.getBoundingClientRect();
    const left = box.left + box.width * at - c.left;
    canvas.style.clipPath = `inset(${box.top - c.top}px ${c.right - box.right}px ${c.bottom - box.bottom}px ${left}px round ${at < 0.02 ? 20 : 0}px 20px 20px ${at < 0.02 ? 20 : 0}px)`;
  }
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
// The overlay and the frame both resize after load, so re-measure every frame;
// writing the same clip again costs nothing.
const tick = () => {
  place();
  requestAnimationFrame(tick);
};
tick();
