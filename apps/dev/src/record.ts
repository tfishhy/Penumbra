import {
  createScene,
  type LightInput,
  type PresetName,
  presetLights,
  type Quality,
  type Scene,
} from "penumbra-light";
import { DAY, EVENING, EVENING_NIGHT } from "./home-lights.ts";

// The record playground (record.html). The home page shows it in a frame
// so its knobs light this scene only, never the page around it: bounce,
// gloss, quality, stacking and presets are scene-wide settings. The page
// sends its renderer and mood; the frame reports its height so nothing
// scrolls inside it.

type Renderer = "webgpu" | "css" | "off";
type Mood = "day" | "lamp" | "night";
type Kind = "lamp" | "candle" | "neon" | "spot";

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element>(s: string) => [...document.querySelectorAll<T>(s)];

const params = new URLSearchParams(location.search);
let renderer: Renderer =
  (params.get("renderer") as Renderer | null) ?? ("gpu" in navigator ? "webgpu" : "css");
let mood: Mood = (params.get("mood") as Mood | null) ?? "day";
/** The source is lit only while the room is on screen (candle and neon animate). */
let onScreen = true;

// The playground's source and its knobs.
const play = { kind: "lamp" as Kind, height: 220, size: 24, kelvin: 2800 };
const fx = {
  shadows: 0.7,
  ao: 0.4,
  bounce: 0.85,
  gloss: 0.35,
  haze: 0.2,
  quality: "auto" as Quality,
  grounded: true,
  preset: null as PresetName | null,
  material: "paper",
};
const FX_COPY: Record<string, { title: string; blurb: string }> = {
  shadows: {
    title: "Soft shadows",
    blurb: "Elevation on ordinary elements casts soft contact shadows across the page.",
  },
  ao: {
    title: "Ambient fill",
    blurb: "A soft fill keeps crevices readable without washing out the lamp.",
  },
  bounce: {
    title: "Bounce light",
    blurb:
      "Colour from nearby surfaces spills into the shadows — the sleeve warms the vinyl beside it.",
  },
  gloss: {
    title: "Floor gloss",
    blurb: "The page picks up faint reflections under raised cards, like a polished desk.",
  },
  haze: {
    title: "Beam haze",
    blurb: "A soft cone of haze makes spotlights readable without covering the UI.",
  },
  depth: {
    title: "Sleeve height",
    blurb: "Raise the sleeve and its shadow lengthens over the glossy vinyl.",
  },
  height: {
    title: "Light height",
    blurb: "Lift the lamp and shadows get sharper; drop it and they pool close.",
  },
  soft: {
    title: "Softness",
    blurb: "A larger source spreads a softer penumbra across the sleeve.",
  },
  warm: {
    title: "Warmth",
    blurb: "Colour temperature from candle amber to daylight white.",
  },
  mood: {
    title: "Page mood",
    blurb: "Use the Day / Evening / Night controls — your lamps stay on top.",
  },
  studio: {
    title: "Studio preset",
    blurb: "A softbox from the left and a faint fill sun — photo-studio lighting in one tap.",
  },
  "desk-lamp": {
    title: "Desk lamp preset",
    blurb: "One warm lamp up top-left with long shadows that fan across the page.",
  },
  sunset: {
    title: "Sunset preset",
    blurb: "A low warm sun and cooler fill — evening colour without flipping the theme.",
  },
  overcast: {
    title: "Overcast preset",
    blurb: "Soft sky light, almost no hard shadows — good for dense UI.",
  },
  gallery: {
    title: "Gallery preset",
    blurb: "Museum spots from above: crisp highlights on raised work.",
  },
  "neon-night": {
    title: "Neon night preset",
    blurb: "Dark room, magenta and cyan tubes — the dark theme comes with it.",
  },
  paper: {
    title: "Paper material",
    blurb: "Matte card stock — soft diffuse response, no hot specular.",
  },
  "sleeve-gloss": {
    title: "Gloss material",
    blurb: "A shiny sleeve that catches a tight highlight as you drag the lamp.",
  },
  glass: {
    title: "Glass material",
    blurb: "Tinted panes that cast coloured light and keep a soft shadow.",
  },
  frosted: {
    title: "Frosted material",
    blurb: "Blurred panels that still sit in the light like frosted glass.",
  },
  emissive: {
    title: "Emissive glow",
    blurb: "The sleeve emits into the room — bounce picks up its colour.",
  },
  grounded: {
    title: "Grounded stack",
    blurb: "Cards sit on the page like solid blocks — contact shadows hug the edges.",
  },
  plates: {
    title: "Floating plates",
    blurb: "Elements hover as plates — shadows soften and lift off the page.",
  },
  auto: {
    title: "Auto quality",
    blurb: "Pick a budget from the machine — medium on integrated GPUs.",
  },
  low: { title: "Low quality", blurb: "Cheapest path — still lit, lighter on the GPU." },
  medium: {
    title: "Medium quality",
    blurb: "The default product budget — within 4 ms on integrated graphics.",
  },
  high: { title: "High quality", blurb: "Richer cascades when you want the hero shot." },
};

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

/** The playground's light, from wherever its source is in the room. */
function playLight(): LightInput {
  const src = rectOf($(`.src-${play.kind}`));
  const { height, size, kelvin } = play;
  switch (play.kind) {
    case "candle": {
      const f = centreOf($("#candle-flame"));
      return {
        type: "point",
        x: f.x,
        y: f.y,
        height: Math.max(40, Math.round(height * 0.35)),
        size: 6,
        radius: 520,
        flicker: 0.6,
        startUp: "fade",
        temperature: Math.min(2400, 1600 + (kelvin - 1800) * 0.15),
        intensity: 1.3 * fx.shadows,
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
        colorEnd: "#5b7cff",
        startUp: "neon",
        pulse: 0.15,
        intensity: 1.2 * fx.shadows,
      } as LightInput;
    case "spot": {
      const aim = centreOf($(".src-spot"));
      return {
        type: "spot",
        x: aim.x,
        y: aim.y - 115,
        target: aim,
        height,
        cone: 26,
        feather: size / 100,
        temperature: kelvin,
        intensity: 1.8 * fx.shadows,
        haze: fx.haze,
        startUp: "fade",
      };
    }
    default: {
      // A bare bulb: a point light at the handle, `height` above the page.
      const { x, y } = centreOf($("#pendant-bulb"));
      return {
        type: "point",
        x,
        y,
        height,
        size,
        radius: 900,
        temperature: kelvin,
        intensity: 1.3 * fx.shadows,
        haze: fx.haze * 0.25,
        startUp: "bulb",
      } as LightInput;
    }
  }
}

/** Scale a light's intensity / strength by the shadows knob. */
function scaleLight(light: LightInput): LightInput {
  const next = { ...light } as LightInput & { intensity?: number; strength?: number };
  if (typeof next.intensity === "number") next.intensity *= fx.shadows;
  if (typeof next.strength === "number") next.strength *= fx.shadows;
  return next;
}

const dark = () => fx.preset === "neon-night" || mood === "night";

/** A light moved by (dx, dy) document px: its position, ends and target. */
function shift(light: LightInput, dx: number, dy: number): LightInput {
  const l = { ...light } as Record<string, unknown>;
  for (const [x, y] of [
    ["x", "y"],
    ["x1", "y1"],
    ["x2", "y2"],
  ] as const) {
    if (typeof l[x] === "number") l[x] = (l[x] as number) + dx;
    if (typeof l[y] === "number") l[y] = (l[y] as number) + dy;
  }
  const t = l.target as { x: number; y: number } | undefined;
  if (t && typeof t.x === "number") l.target = { x: t.x + dx, y: t.y + dy };
  return l as unknown as LightInput;
}

/** The page's sun, as strong as the Shadows knob says. */
const sun = (lights: LightInput[]) =>
  lights.flatMap((l) =>
    l.type === "directional"
      ? [
          {
            ...l,
            strength: (l.strength ?? 0.5) * fx.shadows,
            intensity: (l.intensity ?? 1) * fx.shadows,
          },
        ]
      : [],
  );

/** The room's lights: the page's mood (or a preset rig) plus the source. */
function lighting(): { lights: LightInput[]; night: number } {
  const own = onScreen ? [playLight()] : [];
  if (fx.preset) {
    // A rig is laid out for a viewport: build it for the room, then move it there.
    const box = rectOf(room);
    const rig = presetLights(fx.preset, { width: box.w, height: box.h });
    const moved = rig.lights.map((l) => scaleLight(shift(l, box.x, box.y)));
    return { lights: [...moved, ...own], night: dark() ? 0.55 : 0 };
  }
  const fill = 0.18 + fx.ao * 0.4;
  if (mood === "day")
    return {
      lights: [...sun(DAY), ...own, { type: "ambient", strength: fill }],
      night: 0,
    };
  if (mood === "night")
    return {
      lights: [...own, { type: "ambient", strength: 0.12 + fx.ao * 0.2 }],
      night: 0.48,
    };
  return {
    lights: [...sun(EVENING), ...own, { type: "ambient", strength: fill }],
    night: EVENING_NIGHT,
  };
}

function start() {
  scene?.destroy();
  scene = null;
  if (renderer === "off") return;
  const { lights, night } = lighting();
  scene = createScene({
    // Only the room's elements: the controls and code beside it stay unlit.
    root: room,
    theme: dark() ? "dark" : "light",
    renderer,
    lights,
    night,
    quality: fx.quality,
    bounce: fx.bounce > 0.02 ? { strength: fx.bounce } : false,
    floor: { gloss: fx.gloss },
    grounded: fx.grounded,
  });
  void scene.ready.then(clipToRoom);
}

/**
 * The lighting covers the whole frame (a canvas, or the CSS fallback's
 * layers): clip each to the room, so the controls and code beside it are
 * never lit, dimmed or tinted. Each layer is clipped by its own box (some
 * sit in the document, some are fixed); the fallback's html::before/::after
 * layers are fixed to the frame.
 */
const LAYERS = "canvas[data-penumbra-overlay], [data-penumbra-layer], [data-penumbra-tint]";
const clipRule = document.createElement("style");
document.head.append(clipRule);
const watched = new WeakSet<Element>();
function clipToRoom() {
  const r = room.getBoundingClientRect();
  const round = "round 12px";
  const inset = (b: DOMRect) =>
    `inset(${r.top - b.top}px ${b.right - r.right}px ${b.bottom - r.bottom}px ${r.left - b.left}px ${round})`;
  // Only on change: the observers below see our own writes, too.
  const rule = `html::before, html::after { clip-path: ${inset(new DOMRect(0, 0, innerWidth, innerHeight))} !important; }`;
  if (clipRule.textContent !== rule) clipRule.textContent = rule;
  for (const el of document.querySelectorAll<HTMLElement>(LAYERS)) {
    const clip = inset(el.getBoundingClientRect());
    if (el.style.getPropertyValue("clip-path") !== clip)
      el.style.setProperty("clip-path", clip, "important");
    if (!watched.has(el)) {
      watched.add(el);
      new MutationObserver(clipToRoom).observe(el, { attributes: true });
    }
  }
}
// Layers come and go with the renderer, and its stylesheets make them larger.
const layers = new MutationObserver(clipToRoom);
layers.observe(document.body, { childList: true, subtree: true });
layers.observe(document.head, { childList: true, subtree: true });
addEventListener("resize", clipToRoom);

/** Scene-wide settings from the knobs, without rebuilding the scene. */
function applyFx() {
  if (!scene) return;
  scene.setBounce(fx.bounce > 0.02 ? { strength: fx.bounce } : false);
  scene.setFloor({ gloss: fx.gloss });
  scene.setQuality(fx.quality);
  scene.setGrounded(fx.grounded);
  scene.setTheme(dark() ? "dark" : "light");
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

/** The frame's own colours follow the mood (home.css html.evening, html.night). */
function paintNight() {
  document.documentElement.classList.toggle("evening", mood === "lamp");
  document.documentElement.classList.toggle("night", mood === "night");
}

function syncKinds() {
  for (const b of $$<HTMLButtonElement>("[data-kind]"))
    b.setAttribute("aria-pressed", String(b.dataset.kind === play.kind));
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
    showCode();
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
    showCode();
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

// The playground.
const room = $<HTMLElement>("#room");
draggable($(".src-lamp"), room);
draggable($(".src-candle"), room);
draggable($(".src-spot"), room);
const NOTES: Record<Kind, string> = {
  lamp: "Drag the bulb. The shadow swings away from the light and gets shorter as you raise it.",
  candle: "A low flame casts a long shadow. Drag it close to the sleeve to see the edges flicker.",
  neon: "It strikes twice, then holds: pink at one end, blue at the other, across the grooves of the record.",
  spot: "Drag the target to aim the beam. Adjust softness to blur the edge of the light.",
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
}
function setKind(kind: Kind) {
  if (play.kind === kind) return;
  play.kind = kind;
  for (const source of $$<HTMLElement>(".room .src")) {
    source.inert = !source.classList.contains("src-" + kind);
  }
  room.dataset.kind = kind;
  $("#note").textContent = NOTES[kind];
  $<HTMLInputElement>("#k-warm").disabled = kind === "neon";
  $<HTMLInputElement>("#k-soft").disabled = kind === "candle";
  syncKinds();
  relight(); // the new light comes on by itself
  showCode();
}
for (const b of $$<HTMLButtonElement>("[data-kind]"))
  b.addEventListener("click", () => setKind(b.dataset.kind as Kind));

/** The Penumbra call behind a control, with its current value. */
function fxCode(id: string): string {
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const depth = $<HTMLElement>("#subject").dataset.depth ?? "14";
  switch (id) {
    case "shadows":
      return `light.intensity *= ${n(fx.shadows)}`;
    case "ao":
      return `{ type: "ambient", strength: ${n(0.18 + fx.ao * 0.4)} }`;
    case "bounce":
      return fx.bounce > 0.02
        ? `scene.setBounce({ strength: ${n(fx.bounce)} })`
        : "scene.setBounce(false)";
    case "gloss":
      return `scene.setFloor({ gloss: ${n(fx.gloss)} })`;
    case "haze":
      return `{ type: "spot", haze: ${n(fx.haze)} }`;
    case "depth":
      return `<article data-depth="${depth}">`;
    case "height":
      return `{ type: "point", height: ${play.height} }`;
    case "soft":
      return `{ type: "point", size: ${play.size} }`;
    case "warm":
      return `{ type: "point", temperature: ${play.kelvin} }`;
    case "auto":
    case "low":
    case "medium":
    case "high":
      return `scene.setQuality("${id}")`;
    case "mood":
      return "scene.setLights(mood)";
    case "grounded":
      return "scene.setGrounded(true)";
    case "plates":
      return "scene.setGrounded(false)";
    case "paper":
    case "glass":
    case "frosted":
    case "emissive":
      return `<article data-material="${id}">`;
    case "sleeve-gloss":
      return `<article data-material="gloss">`;
    default:
      return `scene.setPreset("${id}")`;
  }
}

function selectFx(id: string) {
  const copy = FX_COPY[id];
  if (!copy) return;
  $("#fx-cmd").textContent = fxCode(id);
  $("#fx-title").textContent = copy.title;
  $("#fx-blurb").textContent = copy.blurb;
  for (const knob of $$<HTMLElement>(".knob")) {
    knob.classList.toggle("active", knob.dataset.fx === id);
  }
}

function onKnob(id: string, value: number) {
  selectFx(id);
  switch (id) {
    case "shadows":
      fx.shadows = value / 100;
      relightSoon();
      break;
    case "ao":
      fx.ao = value / 100;
      relightSoon();
      break;
    case "bounce":
      fx.bounce = value / 100;
      applyFx();
      break;
    case "gloss":
      fx.gloss = value / 100;
      applyFx();
      break;
    case "haze":
      fx.haze = value / 100;
      relightSoon();
      break;
    case "depth":
      $<HTMLElement>("#subject").setAttribute("data-depth", String(value));
      break;
    case "height":
      play.height = value;
      relightSoon();
      break;
    case "soft":
      play.size = value;
      relightSoon();
      break;
    case "warm":
      play.kelvin = value;
      relightSoon();
      break;
  }
  showCode();
}

for (const knob of $$<HTMLElement>(".knob")) {
  const input = knob.querySelector("input");
  if (!input) continue;
  const id = knob.dataset.fx ?? "";
  input.addEventListener("pointerdown", () => selectFx(id));
  input.addEventListener("focus", () => selectFx(id));
  input.addEventListener("input", () => onKnob(id, Number(input.value)));
  knob.addEventListener("click", (e) => {
    if (e.target === input) return;
    selectFx(id);
    input.focus();
  });
}
function pressGroup(selector: string, active: HTMLButtonElement) {
  for (const chip of $$(selector)) {
    chip.setAttribute("aria-pressed", String(chip === active));
  }
}

for (const b of $$<HTMLButtonElement>("[data-quality]")) {
  b.addEventListener("click", () => {
    const id = b.dataset.quality ?? "auto";
    fx.quality = id as Quality;
    pressGroup("[data-quality]", b);
    selectFx(id);
    applyFx();
  });
}

for (const b of $$<HTMLButtonElement>("[data-preset]")) {
  b.addEventListener("click", () => {
    const id = b.dataset.preset ?? "mood";
    fx.preset = id === "mood" ? null : (id as PresetName);
    pressGroup("[data-preset]", b);
    selectFx(id);
    paintNight();
    applyFx();
    relight(400);
  });
}

for (const b of $$<HTMLButtonElement>("[data-material]")) {
  b.addEventListener("click", () => {
    const id = b.dataset.material ?? "paper";
    fx.material = id;
    const sleeve = $<HTMLElement>("#subject");
    sleeve.setAttribute("data-material", id);
    if (id === "emissive") {
      sleeve.setAttribute("data-emission", "#f2c14e");
      sleeve.setAttribute("data-light", "#f2c14e");
    } else {
      sleeve.removeAttribute("data-emission");
      sleeve.removeAttribute("data-light");
    }
    pressGroup("[data-material]", b);
    selectFx(id === "gloss" ? "sleeve-gloss" : id);
    showCode();
  });
}

for (const b of $$<HTMLButtonElement>("[data-grounded]")) {
  b.addEventListener("click", () => {
    fx.grounded = b.dataset.grounded === "1";
    pressGroup("[data-grounded]", b);
    selectFx(fx.grounded ? "grounded" : "plates");
    applyFx();
  });
}

// Light the source only while the room is on screen. A frame's observer
// measures against the top-level viewport, so this follows the page scroll.
new IntersectionObserver(
  ([e]) => {
    if (!e || e.isIntersecting === onScreen) return;
    onScreen = e.isIntersecting;
    relight(600);
  },
  { threshold: 0.25 },
).observe(room);

// The sleeve leans under a mouse (as in tilt.html), and catches the light by
// how it does. Not under a finger, which is there to scroll or to drag.
const sleeve = $<HTMLElement>("#subject");
const lean = (x: number, y: number) => {
  sleeve.style.setProperty("--x", x.toFixed(3));
  sleeve.style.setProperty("--y", y.toFixed(3));
};
sleeve.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || e.buttons) return;
  const r = sleeve.getBoundingClientRect();
  lean(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
});
sleeve.addEventListener("pointerleave", () => lean(0, 0));

// The page owns the renderer and mood buttons.
addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  const { penumbraRenderer: next, penumbraMood: nextMood } = e.data ?? {};
  if (nextMood === "day" || nextMood === "lamp" || nextMood === "night") {
    if (nextMood !== mood) {
      mood = nextMood;
      if (!fx.preset) {
        paintNight();
        applyFx();
        relight(900);
      }
    }
  }
  if (next === "webgpu" || next === "css" || next === "off") {
    if (next !== renderer) {
      renderer = next;
      start();
    }
  }
});

// Tell the page how tall the frame needs to be.
if (parent !== window) {
  document.documentElement.classList.add("embed");
  const report = () =>
    parent.postMessage(
      { penumbraRecordHeight: Math.ceil(document.documentElement.scrollHeight) },
      location.origin,
    );
  new ResizeObserver(report).observe(document.body);
}

new ResizeObserver(clipToRoom).observe(room);
room.dataset.kind = play.kind;
paintNight();
syncKinds();
showCode();
start();
