import { createScene, type LightInput, type Quality, type Scene, sunAt } from "penumbra-light";
import { EVENING } from "./home-evening.ts";

// The product page (index.html): Penumbra's landing page, lit by Penumbra.
//
// One scene lights the whole page. Its lights are the mood's (day, evening,
// night) plus the hero's light (drag its handle; a click switches it,
// fading). The two hands-on examples, the before-and-after and the record
// playground, run in frames with scenes of their own, so their controls
// never relight the page; they follow its renderer and mood. The compare
// bar switches the renderer (WebGPU, the CSS fallback that browsers without
// WebGPU get, or off). Renderer and mood are kept in the URL
// (?renderer=webgpu|css|off&mood=day|lamp|night) so a view can be shared.
//
// The sticky nav and the compare bar sit above the lighting (the scene's
// zIndex is below theirs): screen-fixed things drawn into the lighting
// would lag a frame behind a scroll; above it they move with the page's
// own compositing, with plain CSS shadows.

type Renderer = "webgpu" | "css" | "off";
type Mood = "day" | "lamp" | "night";

/** The lighting's stacking level: under the page's chrome (nav, compare bar). */
const LIGHT_Z = 2_000_000_000;

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element>(s: string) => [...document.querySelectorAll<T>(s)];

const params = new URLSearchParams(location.search);
const hasWebGPU = "gpu" in navigator;
let renderer: Renderer =
  (params.get("renderer") as Renderer | null) ?? (hasWebGPU ? "webgpu" : "css");
if (renderer === "webgpu" && !hasWebGPU) renderer = "css";
let mood: Mood = (params.get("mood") as Mood | null) ?? "lamp";
if (!["day", "lamp", "night"].includes(mood)) mood = "lamp";
let lampOn = true;
// The head's shadows are the evening's: none of them in another light, or in none.
if (mood !== "lamp" || renderer === "off") document.documentElement.dataset.penumbraLit = "";

const status = $<HTMLOutputElement>("#status");
let scene: Scene | null = null;

/** An element's rectangle in document px. */
function rectOf(el: Element) {
  const r = el.getBoundingClientRect();
  return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
}

/** The centre of an element, in document px. */
function centreOf(el: Element) {
  const r = rectOf(el);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/**
 * The hero's light: a warm point light at the handle, a little above the
 * page. Drag it and every shadow in the hero turns away from it.
 */
function heroLamp(): LightInput {
  const { x, y } = centreOf($("#orb"));
  return {
    type: "point",
    x,
    y,
    height: 150,
    size: 18,
    radius: 820,
    temperature: 2900,
    intensity: 1.5,
  } as LightInput;
}

/** A low strip along each top edge spreads light across the whole surface.
 * Its endpoints follow the section width, including the mobile facts grid. */
const highlights = $$<HTMLElement>(".facts, .nums, .code[data-highlight]");
function readingLights(): LightInput[] {
  return highlights.map((el) => {
    const { x, y, w } = rectOf(el);
    const inset = Math.min(36, w * 0.08);
    return {
      type: "tube",
      x1: x + inset,
      x2: x + w - inset,
      y1: y,
      y2: y,
      height: 110,
      size: 48,
      radius: 320,
      temperature: 3800,
      intensity: 0.38,
    };
  });
}

/** Everything the page is lit by now, and how dark the room is. */
function lighting(): { lights: LightInput[]; night: number } {
  const own = lampOn ? [heroLamp()] : [];
  if (mood === "day")
    return {
      lights: [{ type: "directional", ...sunAt(10) }, ...own, { type: "ambient", strength: 0.36 }],
      night: 0,
    };
  if (mood === "night")
    return {
      lights: [...own, ...readingLights(), { type: "ambient", strength: 0.22 }],
      night: 0.48,
    };
  // Evening: a warm afternoon sun across the page, and the hero's light.
  return { lights: [...EVENING, ...own], night: 0 };
}

function show(text: string, state: string) {
  document.documentElement.classList.toggle("illuminated", renderer !== "off" && text !== "Unlit");
  status.textContent = text;
  status.dataset.state = state;
}

// The framed examples follow the page's renderer and mood.
const materials = document.querySelector<HTMLIFrameElement>("iframe.materials");
const record = document.querySelector<HTMLIFrameElement>("iframe.record");
const changing = document.querySelector<HTMLIFrameElement>("iframe.moving-frame");
const time = $<HTMLInputElement>("#time");
function syncMaterials() {
  materials?.contentWindow?.postMessage(
    { penumbraRenderer: renderer, penumbraTime: Number(time.value) },
    location.origin,
  );
  record?.contentWindow?.postMessage(
    { penumbraRenderer: renderer, penumbraMood: mood },
    location.origin,
  );
  changing?.contentWindow?.postMessage({ penumbraRenderer: renderer }, location.origin);
}
materials?.addEventListener("load", syncMaterials);
record?.addEventListener("load", syncMaterials);
changing?.addEventListener("load", syncMaterials);
/** Its scene would compile at the same time as this page's: filled once that is lit. */
const fillChanging = () => {
  if (changing && !changing.srcdoc)
    void import("./moving-frame.ts").then((m) => m.fillMoving(changing, renderer));
};

/** (Re)start the scene for the chosen renderer; off destroys it. */
function start() {
  syncMaterials();
  scene?.destroy();
  scene = null;
  (window as unknown as { penumbra: Scene | null }).penumbra = null;
  if (renderer === "off") {
    show("Unlit: the plain page", "ready");
    fillChanging();
    return;
  }
  const { lights, night } = lighting();
  show("starting…", "starting");
  const next = createScene({
    theme: mood === "night" ? "dark" : "light",
    renderer,
    lights,
    night,
    // ?quality=low: a fixed one, for the tests (auto is still measuring).
    quality: (params.get("quality") as Quality | null) ?? "auto",
    zIndex: LIGHT_Z,
  });
  scene = next;
  (window as unknown as { penumbra: Scene }).penumbra = next;
  void next.ready.then((mode) => {
    if (scene !== next) return;
    show(
      mode === "webgpu" ? "Lit by WebGPU" : mode === "css" ? "Lit by the CSS fallback" : "Unlit",
      "ready",
    );
    // The framed examples start their own scenes: now that this page is lit,
    // rather than when they are scrolled to.
    for (const frame of [materials, record, changing]) if (frame) frame.loading = "eager";
    fillChanging();
  });
}

/** Re-light: eased (a mood, a switch) or at once (a drag). */
function relight(ms = 0) {
  if (!scene) return;
  const { lights, night } = lighting();
  const ease =
    ms > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches
      ? { duration: ms }
      : undefined;
  scene.setLights(lights, ease);
  scene.setNight(night, ease);
}

// One re-light per frame while dragging or sliding.
let pending = false;
function relightSoon() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    relight();
  });
}

/**
 * Night turns the page itself dark (home.css html.night), not just the
 * lighting: colours glide across while .switching is on.
 */
let switching = 0;
function paintNight(glide: boolean) {
  const root = document.documentElement;
  if (glide && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("switching");
    clearTimeout(switching);
    switching = window.setTimeout(() => root.classList.remove("switching"), 950);
  }
  root.classList.toggle("night", mood === "night");
}

function syncButtons() {
  for (const b of $$<HTMLButtonElement>("[data-renderer]")) {
    b.setAttribute("aria-pressed", String(b.dataset.renderer === renderer));
    if (b.dataset.renderer === "webgpu" && !hasWebGPU) {
      b.disabled = true;
      b.title = "This browser has no WebGPU: it gets the CSS fallback.";
    }
  }
  for (const b of $$<HTMLButtonElement>("[data-mood]")) {
    b.setAttribute("aria-pressed", String(b.dataset.mood === mood));
    b.disabled = renderer === "off";
  }
  const url = new URL(location.href);
  url.searchParams.set("renderer", renderer);
  url.searchParams.set("mood", mood);
  history.replaceState(null, "", url);
}

function setRenderer(next: Renderer) {
  if (next === renderer) return;
  renderer = next;
  syncButtons();

  start();
}
for (const b of $$<HTMLButtonElement>("[data-renderer]"))
  b.addEventListener("click", () => setRenderer(b.dataset.renderer as Renderer));
for (const b of $$<HTMLButtonElement>("[data-mood]")) {
  b.addEventListener("click", () => {
    const next = b.dataset.mood as Mood;
    if (next === mood) return;
    mood = next;
    syncButtons();
    syncMaterials();
    paintNight(true);
    scene?.setTheme(mood === "night" ? "dark" : "light");
    relight(900);
  });
}

/**
 * Drag an absolutely positioned element inside its container, re-lighting
 * as it moves. `limit` keeps it in part of the container (fractions of its
 * height).
 */
function draggable(el: HTMLElement, box: HTMLElement, limit = { top: 0, bottom: 1 }) {
  el.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 40 : 12;
    const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    el.style.left = `${Math.max(0, Math.min(el.offsetLeft + dx, box.clientWidth - el.offsetWidth))}px`;
    el.style.top = `${Math.max(0, Math.min(el.offsetTop + dy, box.clientHeight - el.offsetHeight))}px`;
    relightSoon();
  });
  let from: { x: number; y: number; left: number; top: number } | null = null;
  el.addEventListener("pointerdown", (e) => {
    from = { x: e.clientX, y: e.clientY, left: el.offsetLeft, top: el.offsetTop };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (!from) return;
    if (Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y) > 3) el.dataset.dragged = "1";
    const maxX = box.clientWidth - el.offsetWidth;
    const minY = box.clientHeight * limit.top;
    const maxY = box.clientHeight * limit.bottom - el.offsetHeight;
    const left = Math.min(Math.max(from.left + e.clientX - from.x, 0), maxX);
    const top = Math.min(Math.max(from.top + e.clientY - from.y, minY), maxY);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.transform = "none";
    relightSoon();
  });
  const end = () => {
    from = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  new ResizeObserver(() => {
    if (!el.style.left || !el.offsetWidth) return;
    el.style.left = Math.max(0, Math.min(el.offsetLeft, box.clientWidth - el.offsetWidth)) + "px";
    el.style.top = Math.max(0, Math.min(el.offsetTop, box.clientHeight - el.offsetHeight)) + "px";
    relightSoon();
  }).observe(box);
}

// The hero's light: drag it anywhere on the desk; a click (no drag)
// switches it off and on.
const orb = $<HTMLButtonElement>("#orb");
draggable(orb, $("#desk"));
orb.addEventListener("click", () => {
  if (orb.dataset.dragged) {
    delete orb.dataset.dragged;
    return;
  }
  lampOn = !lampOn;
  orb.setAttribute("aria-pressed", String(lampOn));
  orb.classList.toggle("off", !lampOn);
  relight(500);
});

// Copy buttons in the install steps.
for (const b of $$<HTMLButtonElement>("[data-copy]")) {
  b.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy ?? "");
      b.textContent = "Copied";
    } catch {
      b.textContent = "Select it";
    }
    setTimeout(() => {
      b.textContent = "Copy";
    }, 1500);
  });
}

// Text blocks appear as they scroll in: from a little below the screen, so
// that they and their light (as faint as they are) are there when looked at.
const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      seen.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px 20% 0px" },
);
for (const el of $$(".reveal")) seen.observe(el);

// The lights hang over the layout: follow it when it changes width.
let width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === width) return;
  width = innerWidth;
  relight();
});

const layoutObserver = new ResizeObserver(() => {
  if (mood === "night") relightSoon();
});
for (const section of $$(
  ".hero, .facts, #difference, #playground, #moving, #agents, #built, #install",
)) {
  layoutObserver.observe(section);
}
paintNight(false);
syncButtons();
start();

// The time of day for the materials scene: the slider is on this page, the scene in its frame.
time.addEventListener("input", () => {
  const t = Number(time.value);
  const h = Math.floor(t);
  const m = Math.round((t % 1) * 60) % 60;
  const label = `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
  $("#clock").textContent = label;
  time.setAttribute("aria-valuetext", label);
  syncMaterials();
});

// The framed examples report their height so nothing scrolls inside them.
addEventListener("message", (e) => {
  const data = e.data as {
    penumbraPlayHeight?: number;
    penumbraRecordHeight?: number;
    penumbraMovingHeight?: number;
  } | null;
  const play = data?.penumbraPlayHeight;
  if (materials && typeof play === "number" && play >= 400 && e.source === materials.contentWindow)
    materials.style.height = `${play}px`;
  const tall = data?.penumbraRecordHeight;
  if (record && typeof tall === "number" && tall > 0 && e.source === record.contentWindow)
    record.style.height = `${tall}px`;
  const frame = data?.penumbraMovingHeight;
  if (changing && typeof frame === "number" && frame > 0 && e.source === changing.contentWindow)
    changing.style.height = `${frame}px`;
  // (It listens from now on: what was switched while it loaded.)
  if (frame) syncMaterials();
});

// Soft in-page jumps (Install, Try the playground, …). Wheel / touch / keys
// cancel mid-flight so the user can take over; pointerdown is left alone so
// the same click that starts the jump doesn't cancel it.
let scrollFrame = 0;
let softScrolling = false;
const cancelJump = () => {
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  scrollFrame = 0;
  softScrolling = false;
};
for (const event of ["wheel", "touchstart", "keydown"]) {
  addEventListener(event, () => softScrolling && cancelJump(), { passive: true });
}
for (const link of $$<HTMLAnchorElement>('a[href^="#"]')) {
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
    const id = link.hash.slice(1);
    const target = id === "top" ? document.body : document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    cancelJump();
    const nav = document.querySelector(".nav");
    const pad = (nav?.getBoundingClientRect().height ?? 0) + 12;
    const from = scrollY;
    const top = id === "top" ? 0 : Math.max(0, target.getBoundingClientRect().top + from - pad);
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    // Longer trips take longer, so a jump down the whole page still reads as
    // a scroll. Reduced motion gets a short glide instead of a cut.
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const distance = Math.abs(top - from);
    const duration = calm ? 320 : Math.min(1300, 450 + distance * 0.18);
    softScrolling = true;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // ease-in-out cubic — soft settle, not a snap
      const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      scrollTo(0, from + (top - from) * e);
      if (t < 1) scrollFrame = requestAnimationFrame(step);
      else {
        softScrolling = false;
        scrollFrame = 0;
        if (id !== "top") {
          target.tabIndex = -1;
          target.focus({ preventScroll: true });
        }
      }
    };
    scrollFrame = requestAnimationFrame(step);
  });
}
