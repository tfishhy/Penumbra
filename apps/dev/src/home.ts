import { createScene, type LightInput, type Scene, sunAt } from "penumbra-light";

// The product page (home.html): Penumbra's landing page, lit by Penumbra.
//
// One scene lights the whole page. Its lights are the mood's (day, evening,
// night) plus two you can touch: the hero's desk lamp (drag it; its cord
// switches it, fading) and the playground's source (a pendant lamp or a
// candle you drag, a neon sign, a window). The compare bar switches the
// renderer (WebGPU, the CSS fallback that browsers without WebGPU get, or
// off). Renderer and mood are kept in the URL
// (?renderer=webgpu|css|off&mood=day|lamp|night) so a view can be shared.
//
// The sticky nav and the compare bar sit above the lighting (the scene's
// zIndex is below theirs): screen-fixed things drawn into the lighting
// would lag a frame behind a scroll; above it they move with the page's
// own compositing, with plain CSS shadows.

type Renderer = "webgpu" | "css" | "off";
type Mood = "day" | "lamp" | "night";
type Kind = "lamp" | "candle" | "neon" | "window";

/** The lighting's stacking level: under the page's chrome (nav, compare bar). */
const LIGHT_Z = 2_000_000_000;

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element>(s: string) => [...document.querySelectorAll<T>(s)];

const params = new URLSearchParams(location.search);
const hasWebGPU = "gpu" in navigator;
let renderer: Renderer =
  (params.get("renderer") as Renderer | null) ?? (hasWebGPU ? "webgpu" : "css");
if (renderer === "webgpu" && !hasWebGPU) renderer = "css";
let lastLit: Renderer = renderer === "off" ? (hasWebGPU ? "webgpu" : "css") : renderer;
let mood: Mood = (params.get("mood") as Mood | null) ?? "lamp";
if (!["day", "lamp", "night"].includes(mood)) mood = "lamp";
let lampOn = true;
let inPlayground = false;

// The playground's source and its sliders.
const play = { kind: "lamp" as Kind, height: 220, size: 24, kelvin: 2800 };

const status = $<HTMLOutputElement>("#status");
let scene: Scene | null = null;

/** An element's rectangle in document px. */
function rectOf(el: Element) {
  const r = el.getBoundingClientRect();
  return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
}

/**
 * The hero's desk lamp: a spotlight from its bulb, aimed just below it, so
 * it shines down from the shade onto the desk and not up the wall.
 */
function heroLamp(): LightInput {
  const b = rectOf($(".lamp .bulb"));
  const x = b.x + b.w / 2;
  const y = b.y + b.h;
  return {
    type: "spot",
    x,
    y,
    height: 190,
    target: { x: x + 20, y: y + 150 },
    cone: 34,
    size: 18,
    radius: 900,
    temperature: 2700,
    intensity: 1.4,
  } as LightInput;
}

/** The playground's light, from wherever its source is in the room. */
function playLight(): LightInput {
  const src = rectOf($(`.src-${play.kind}`));
  const { height, size, kelvin } = play;
  switch (play.kind) {
    case "candle": {
      const f = rectOf($(".flame"));
      return {
        type: "point",
        x: f.x + f.w / 2,
        y: f.y + f.h / 2,
        height: Math.max(40, Math.round(height * 0.35)),
        size: 6,
        radius: 520,
        flicker: 0.6,
        temperature: Math.min(kelvin, 2000),
        intensity: 1.3,
      } as LightInput;
    }
    case "neon":
      return {
        type: "tube",
        x1: src.x + 10,
        y1: src.y + src.h / 2,
        x2: src.x + src.w - 10,
        y2: src.y + src.h / 2,
        height: Math.max(40, Math.round(height * 0.4)),
        size: Math.max(2, Math.round(size * 0.25)),
        radius: 620,
        color: "#ff4fb3",
        pulse: 0.15,
        intensity: 1.2,
      } as LightInput;
    case "window":
      // The sun through the room's window: its panes fall across the whole
      // page, and Light height sets how high the sun is.
      return {
        type: "directional",
        angle: 135,
        elevation: Math.round(18 + ((height - 60) / 440) * 50),
        softness: Math.round(size) / 200,
        temperature: kelvin,
        strength: 0.55,
        pattern: { shape: "window", size: 140 },
      } as LightInput;
    default: {
      const x = src.x + src.w / 2;
      const y = src.y + src.h;
      return {
        type: "spot",
        x,
        y,
        height,
        target: { x, y: y + 120 },
        cone: 30,
        size,
        radius: 900,
        temperature: kelvin,
        intensity: 1.3,
      } as LightInput;
    }
  }
}

/** Night's wall lights: one warm light over each section, alternating sides. */
function sconces(): LightInput[] {
  return ["#difference", "#playground", "#agents", "#built"].map((id, i) => {
    const s = rectOf($(id));
    return {
      type: "point",
      x: s.x + s.w * (i % 2 ? 0.8 : 0.2),
      y: s.y + 140,
      height: 300,
      size: 30,
      radius: 760,
      temperature: 2600,
      intensity: 1.15,
    } as LightInput;
  });
}

/** Everything the page is lit by now, and how dark the room is. */
function lighting(): { lights: LightInput[]; night: number } {
  // The playground's light is on only while the playground is on screen: a
  // window's sun would otherwise fall across the whole page.
  const own = [...(lampOn ? [heroLamp()] : []), ...(inPlayground ? [playLight()] : [])];
  if (mood === "day")
    return {
      lights: [{ type: "directional", ...sunAt(10) }, ...own, { type: "ambient", strength: 0.3 }],
      night: 0,
    };
  if (mood === "night")
    return {
      lights: [
        ...own,
        ...sconces(),
        { type: "cursor", color: "#ffc98f" },
        { type: "ambient", strength: 0.22 },
      ],
      night: 0.78,
    };
  // Evening: a low golden sun across the page, the lamp warm on the desk.
  return {
    lights: [
      { type: "directional", ...sunAt(17.6), strength: 0.45 } as LightInput,
      ...own,
      { type: "ambient", strength: 0.3 },
    ],
    night: 0,
  };
}

function show(text: string, state: string) {
  status.textContent = text;
  status.dataset.state = state;
}

/** (Re)start the scene for the chosen renderer; off destroys it. */
function start() {
  scene?.destroy();
  scene = null;
  (window as unknown as { penumbra: Scene | null }).penumbra = null;
  if (renderer === "off") {
    show("Unlit: the plain page", "ready");
    return;
  }
  const { lights, night } = lighting();
  show("starting…", "starting");
  const next = createScene({
    theme: "light",
    renderer,
    lights,
    night,
    quality: "auto",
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
  });
}

/** Re-light: eased (a mood, a switch) or at once (a drag). */
function relight(ms = 0) {
  if (!scene) return;
  const { lights, night } = lighting();
  const ease = ms > 0 ? { duration: ms } : undefined;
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
  for (const b of $$<HTMLButtonElement>("[data-kind]"))
    b.setAttribute("aria-pressed", String(b.dataset.kind === play.kind));
  $<HTMLInputElement>("#lit").checked = renderer !== "off";
  const url = new URL(location.href);
  url.searchParams.set("renderer", renderer);
  url.searchParams.set("mood", mood);
  history.replaceState(null, "", url);
}

function setRenderer(next: Renderer) {
  if (next === renderer) return;
  renderer = next;
  if (next !== "off") lastLit = next;
  syncButtons();
  start();
}
for (const b of $$<HTMLButtonElement>("[data-renderer]"))
  b.addEventListener("click", () => setRenderer(b.dataset.renderer as Renderer));
$<HTMLInputElement>("#lit").addEventListener("change", (e) =>
  setRenderer((e.target as HTMLInputElement).checked ? lastLit : "off"),
);
for (const b of $$<HTMLButtonElement>("[data-mood]")) {
  b.addEventListener("click", () => {
    const next = b.dataset.mood as Mood;
    if (next === mood) return;
    mood = next;
    syncButtons();
    relight(900);
  });
}

/**
 * Drag an absolutely positioned element inside its container, re-lighting
 * as it moves. `limit` keeps it in part of the container (fractions of its
 * height).
 */
function draggable(el: HTMLElement, box: HTMLElement, limit = { top: 0, bottom: 1 }) {
  let from: { x: number; y: number; left: number; top: number } | null = null;
  el.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("button")) return; // the cord is a button
    from = { x: e.clientX, y: e.clientY, left: el.offsetLeft, top: el.offsetTop };
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.addEventListener("pointermove", (e) => {
    if (!from) return;
    const maxX = box.clientWidth - el.offsetWidth;
    const minY = box.clientHeight * limit.top;
    const maxY = box.clientHeight * limit.bottom - el.offsetHeight;
    const left = Math.min(Math.max(from.left + e.clientX - from.x, 0), maxX);
    const top = Math.min(Math.max(from.top + e.clientY - from.y, minY), maxY);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.transform = "none";
    relightSoon();
    showCode();
  });
  const end = () => {
    from = null;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}

// The hero lamp: drag it; its cord switches it.
draggable($("#lamp"), $("#desk"), { top: 0, bottom: 0.62 });
$<HTMLButtonElement>("#cord").addEventListener("click", () => {
  lampOn = !lampOn;
  $("#lamp").classList.toggle("off", !lampOn);
  $("#cord").setAttribute("aria-pressed", String(lampOn));
  relight(500);
});

// The playground.
const room = $<HTMLElement>("#room");
draggable($(".src-lamp"), room, { top: 0.02, bottom: 0.55 });
draggable($(".src-candle"), room, { top: 0.4, bottom: 0.98 });
const HINTS: Record<Kind, string> = {
  lamp: "Drag the lamp",
  candle: "Drag the candle",
  neon: "A neon sign on the wall",
  window: "Sun through the window",
};
const NOTES: Record<Kind, string> = {
  lamp: "A pendant lamp: a spotlight aimed straight down from its shade. Drag it and its pool and shadows follow; raise it and the pool grows and softens.",
  candle:
    "A candle: a low, warm point light that flickers. Low lights cast long shadows: drag it close to the card.",
  neon: "A neon sign: a glowing element with a tube light along it. Its pink light falls on the wall and the desk, and it breathes slowly (pulse).",
  window:
    "The sun through a window: a directional light with a window pattern. Its panes fall across the whole page; Light height sets the sun's elevation.",
};
function showCode() {
  const light = playLight() as unknown as Record<string, unknown>;
  const depth = $<HTMLElement>("#subject").dataset.depth;
  const fmt = (v: unknown): string =>
    typeof v === "number"
      ? String(Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 100) / 100)
      : typeof v === "object" && v
        ? `{ ${Object.entries(v)
            .map(([k, x]) => `${k}: ${fmt(x)}`)
            .join(", ")} }`
        : JSON.stringify(v);
  const body = Object.entries(light)
    .map(([k, v]) => `    ${k}: ${fmt(v)},`)
    .join("\n");
  $("#code").textContent =
    `scene.setLights([\n  …mood,\n  {\n${body}\n  },\n]);\n\n<article data-depth="${depth}">`;
  $("#note").textContent = NOTES[play.kind];
  $("#hint").textContent = HINTS[play.kind];
}
function setKind(kind: Kind) {
  play.kind = kind;
  room.dataset.kind = kind;
  syncButtons();
  relight(400);
  showCode();
}
for (const b of $$<HTMLButtonElement>("[data-kind]"))
  b.addEventListener("click", () => setKind(b.dataset.kind as Kind));

const sliders: [string, string, (v: number) => void][] = [
  ["depth", " px", (v) => $<HTMLElement>("#subject").setAttribute("data-depth", String(v))],
  ["height", " px", (v) => (play.height = v)],
  ["size", "", (v) => (play.size = v)],
  ["temp", " K", (v) => (play.kelvin = v)],
];
for (const [id, unit, set] of sliders) {
  const input = $<HTMLInputElement>(`#s-${id}`);
  const out = $<HTMLOutputElement>(`#o-${id}`);
  input.addEventListener("input", () => {
    out.textContent = `${input.value}${unit}`;
    set(Number(input.value));
    if (id !== "depth") relightSoon();
    showCode();
  });
}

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

// The playground's light comes on as it scrolls into view, and goes as it
// leaves (eased).
new IntersectionObserver(
  ([e]) => {
    if (!e || e.isIntersecting === inPlayground) return;
    inPlayground = e.isIntersecting;
    relight(600);
  },
  { threshold: 0.25 },
).observe($("#room"));

// Text blocks appear as they scroll in.
const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      seen.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px -10% 0px" },
);
for (const el of $$(".reveal")) seen.observe(el);

// The lights hang over the layout: follow it when it changes width.
let width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === width) return;
  width = innerWidth;
  relight();
});

room.dataset.kind = play.kind;
syncButtons();
showCode();
start();
