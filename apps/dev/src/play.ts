import { createScene, type LightInput, sunAt } from "penumbra-light";

// A playground for the home page's materials section: drag the line to
// compare, and slide through the day to move the sun.
// On the home page this runs in a frame: hide the title and tell the page how tall it is.
if (location.hash === "#embed") {
  document.documentElement.classList.add("embed");
  const report = () => {
    const grid = document.querySelector(".pgrid");
    // Prefer the scene's laid-out height (500px desktop); never shrink to the iframe.
    const height = Math.ceil(
      Math.max(grid?.getBoundingClientRect().height ?? 0, grid?.scrollHeight ?? 0, 500),
    );
    parent.postMessage({ penumbraPlayHeight: height }, "*");
  };
  new ResizeObserver(report).observe(document.querySelector(".pgrid") ?? document.body);
  addEventListener("load", report);
}

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;

// CSS paints shadows on the objects themselves. Cover the left side with
// the same responsive layout, stripped of lighting and interactive controls.
const grid = $("#grid");
const unlit = grid.cloneNode(true) as HTMLElement;
unlit.removeAttribute("id");
unlit.classList.add("unlit");
unlit.inert = true;
unlit.querySelector(".wipe")?.remove();
unlit.querySelector(".wipe-labels")?.remove();
for (const el of unlit.querySelectorAll("*")) {
  for (const name of el.getAttributeNames()) {
    if (name.startsWith("data-")) el.removeAttribute(name);
  }
}
const plainLamp = unlit.querySelector(".plamp")!;

// The lamp is a real light: switching it swaps data-light on its bulb.
const lamp = $(".plamp");
lamp.addEventListener("click", () => {
  const on = lamp.getAttribute("aria-pressed") !== "true";
  lamp.setAttribute("aria-pressed", String(on));
  plainLamp.setAttribute("aria-pressed", String(on));
  const bulb = lamp.querySelector("i") as HTMLElement;
  for (const a of ["data-light", "data-emission", "data-backlight"]) {
    if (on) bulb.setAttribute(a, "#ffb347");
    else bulb.removeAttribute(a);
  }
  if (on) bulb.setAttribute("data-material", "emissive");
  else bulb.removeAttribute("data-material");
});

const ambient: LightInput = { type: "ambient", strength: 0.35 };
type Renderer = "auto" | "webgpu" | "css" | "off";
let renderer: Renderer = "auto";
let scene: ReturnType<typeof createScene> | null = null;
const handle = $(".wipe");
const labels = $(".wipe-labels");
function start(next: Renderer) {
  scene?.destroy();
  unlit.remove();
  renderer = next;
  handle.hidden = labels.hidden = next === "off";
  scene = next === "off" ? null : createScene({ renderer: next, zIndex: 2_000_000_000 });
  const active = scene;
  void active?.ready.then((mode) => {
    if (active !== scene) return;
    if (mode === "css") grid.after(unlit);
    place();
  });
}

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
  scene?.setLights(lights);
  scene?.setNight(0.85 * dark);
};
time.addEventListener("input", setTime);
// On the home page the slider lives outside the frame and sends the time here.
addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const { penumbraRenderer: next, penumbraTime: t } = e.data ?? {};
  if (next !== renderer && (next === "css" || next === "webgpu" || next === "off")) start(next);
  if (typeof t === "number") {
    time.value = String(t);
    setTime();
  }
});
start(renderer);
setTime();

// The line: the overlay is clipped to the scene, right of the line.
const without = $(".wipe-labels span");
let at = 0.5;
const place = () => {
  const box = grid.getBoundingClientRect();
  // Keep the knob inside the scene even at the edges.
  handle.style.left = `clamp(16px, ${at * 100}%, calc(100% - 16px))`;
  without.style.opacity = at > 0.12 ? "1" : "0";
  handle.setAttribute("aria-valuenow", String(Math.round(at * 100)));
  if (unlit.isConnected) unlit.style.clipPath = `inset(0 ${(1 - at) * 100}% 0 0)`;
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
handle.addEventListener("lostpointercapture", () =>
  handle.removeEventListener("pointermove", move),
);
handle.addEventListener("keydown", (e) => {
  if (e.key === "Home") at = 0;
  else if (e.key === "End") at = 1;
  else if (e.key === "ArrowLeft") at = Math.max(0, at - 0.05);
  else if (e.key === "ArrowRight") at = Math.min(1, at + 0.05);
  else return;
  e.preventDefault();
  place();
});
// Reclip only when geometry changes. Idle comparisons need no animation loop.
new ResizeObserver(place).observe(grid);
addEventListener("resize", place);
addEventListener("scroll", place, { passive: true });
place();
