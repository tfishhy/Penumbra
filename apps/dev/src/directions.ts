import { createScene, type Scene } from "penumbra-light";
import {
  DIRECTIONS as ALL,
  applyMoves,
  composeDirection,
  type DesignOptions,
  type Direction,
  MOVE_IDS,
  MOVES,
} from "penumbra-light/design";
import type { PageMessage, PageReply } from "./directions-page.ts";

// Lighting directions: pick a source of light, push it with moves, copy the
// scene. The same functions an agent calls (penumbra-light/design), so what
// is seen here is what `npx penumbra-light directions` prints.
//   ?d=<direction>&moves=bolder,softer   share a look
//   ?accent=2f6bff                       in a colour of your own
//   ?renderer=css                        without WebGPU

interface Look {
  title: string;
  body: string;
  cta: string;
  cards: [string, string][];
  /** ground, ink, hero, hero ink, card, button, button ink */
  colors: [string, string, string, string, string, string, string];
}

const LOOKS: Record<string, Look> = {
  "morning-window": {
    title: "Stay for breakfast",
    body: "Nine rooms above the harbour. The kitchen opens at seven and the bread is still warm at ten.",
    cta: "See the rooms",
    cards: [
      ["Harbour room", "Two windows, one bath"],
      ["Attic room", "Low beams, best light"],
      ["Garden room", "Opens onto the herbs"],
    ],
    colors: ["#cdd7d8", "#1f2a2e", "#fbfbf8", "#1f2a2e", "#eff3f2", "#1f4a52", "#fff"],
  },
  blinds: {
    title: "The Long Second Shift",
    body: "A night clerk, a missing guest and a phone that only rings after three. In cinemas this winter.",
    cta: "Watch the trailer",
    cards: [
      ["Friday", "21:10 and 23:40"],
      ["Saturday", "18:30 and 22:00"],
      ["Sunday", "20:15"],
    ],
    colors: ["#3a3f45", "#eceae5", "#4a5057", "#f6f3ec", "#434950", "#d8d2c4", "#1f2225"],
  },
  "candle-table": {
    title: "Supper at eight",
    body: "One table, twelve chairs, whatever the boats brought in. Bring someone you like listening to.",
    cta: "Ask for a chair",
    cards: [
      ["First", "Oysters, burnt butter"],
      ["Then", "Brill on the bone"],
      ["Last", "Quince and cream"],
    ],
    colors: ["#5a2f28", "#fff3e6", "#f1dfc6", "#3a1d17", "#5f3128", "#7a2417", "#fff"],
  },
  "follow-spot": {
    title: "Opening night",
    body: "Forty dancers, one bare stage. Tickets go on sale the moment the lights come up.",
    cta: "Get two seats",
    cards: [
      ["Stalls", "From £28"],
      ["Circle", "From £22"],
      ["Standing", "£8 on the day"],
    ],
    colors: ["#2b3437", "#ffffff", "#8e2419", "#fff", "#364144", "#fff", "#4a0f08"],
  },
  poolside: {
    title: "Open till sundown",
    body: "Lanes before nine, floats after noon. Towels are free and so is the shade.",
    cta: "Book a lounger",
    cards: [
      ["Lanes", "07:00 to 09:00"],
      ["Families", "10:00 to 16:00"],
      ["Last swim", "19:30"],
    ],
    colors: [
      "#7fcdd3",
      "#083a42",
      "rgb(255 255 255 / 0.62)",
      "#083a42",
      "rgb(255 255 255 / 0.55)",
      "#d8432b",
      "#fff",
    ],
  },
  canopy: {
    title: "Saturday under the limes",
    body: "Twenty-two growers, a knife sharpener and the good cheese van. Come early for the strawberries.",
    cta: "Who's coming",
    cards: [
      ["Bread", "Stall 4, sells out"],
      ["Honey", "Stall 11"],
      ["Coffee", "By the fountain"],
    ],
    colors: ["#b7c69a", "#26331a", "#fdfcf4", "#26331a", "#eef2e0", "#3f6b2a", "#fff"],
  },
  jeweller: {
    title: "No. 7",
    body: "A hand-wound watch in brushed steel. Thirty-one made, each one timed for a month before it leaves.",
    cta: "Hold one",
    cards: [
      ["Case", "38 mm, 9 mm deep"],
      ["Reserve", "72 hours"],
      ["Glass", "Domed sapphire"],
    ],
    colors: ["#2a2c2e", "#ffffff", "#aeb4b9", "#121416", "#35383a", "#1b1d1f", "#fff"],
  },
  eclipse: {
    title: "Totality",
    body: "2 August 2027, over Cádiz, Luxor and Jeddah.",
    cta: "Remind me",
    cards: [
      ["Cádiz", "About 3 minutes"],
      ["Luxor", "About 6 minutes"],
      ["Jeddah", "About 5 minutes"],
    ],
    colors: ["#232a35", "#dfe5ee", "#1a202a", "#f3ead9", "#1f2631", "#f0c987", "#231a0c"],
  },
  "wet-street": {
    title: "Ramen till four",
    body: "Pork bones since noon, noodles to order. If the sign is on, there's a stool for you.",
    cta: "Order ahead",
    cards: [
      ["Shio", "Clear, bright, salt"],
      ["Miso", "For the cold"],
      ["Tantan", "Sesame and heat"],
    ],
    colors: ["#2b363c", "#e6eef0", "#3a2620", "#ffe9dc", "#34424a", "#ff6a3d", "#2b0f05"],
  },
  "after-hours": {
    title: "Bar Nove",
    body: "Closed at two. Back at six with the lemons cut and the good glasses out.",
    cta: "Book a stool",
    cards: [
      ["Negroni", "Stirred, one rock"],
      ["Bitter orange", "No alcohol, no less"],
      ["Olives", "Warm, from the oven"],
    ],
    colors: ["#1b2029", "#dfe5ee", "#222833", "#fff1e4", "#262d39", "#ffe2c4", "#2a1710"],
  },
  "door-ajar": {
    title: "They saved you a place",
    body: "The talking has started, the coats are on the bed. Come through whenever you like.",
    cta: "Come in",
    cards: [
      ["Tonight", "Doors at eight"],
      ["Bring", "Nothing, really"],
      ["Leave", "When the music does"],
    ],
    colors: ["#33373d", "#eceae4", "#454a52", "#f7f3ea", "#3c4148", "#e4c99a", "#2a1f0e"],
  },
  "picture-light": {
    title: "Still life with lemons",
    body: "Oil on oak, 1641. On loan until March, in the small room at the end.",
    cta: "Plan a visit",
    cards: [
      ["Room 9", "One painting"],
      ["Tuesday", "Late, until nine"],
      ["The talk", "Thursday at noon"],
    ],
    colors: ["#38352f", "#efe9dc", "#d8cbb0", "#2b2418", "#444038", "#b08d4c", "#1d1608"],
  },
  bookbinder: {
    title: "Fifty copies",
    body: "Sewn by hand, bound in calf, and never printed again.",
    cta: "Put my name down",
    cards: [
      ["Paper", "Cotton, 160 g"],
      ["Thread", "Waxed linen"],
      ["Ready", "In November"],
    ],
    colors: ["#40372f", "#f3eadc", "#6f3a20", "#fff3e2", "#57483b", "#d9b77a", "#2c1a0c"],
  },
  "instrument-panel": {
    title: "Four voices, one oscillator each",
    body: "A synthesiser with a knob for everything it does and no menu for what it doesn't.",
    cta: "Hear it",
    cards: [
      ["Range", "Five octaves"],
      ["Filter", "24 dB, ladder"],
      ["Weight", "3.1 kg"],
    ],
    colors: ["#cfcac0", "#24221e", "#efeae0", "#24221e", "#bdb7aa", "#b04220", "#fff"],
  },
  "northern-lights": {
    title: "Nothing to do until the sky starts",
    body: "Four cabins on the 69th parallel. We wake you when it is worth going outside.",
    cta: "Ask for a week",
    cards: [
      ["Season", "September to March"],
      ["The hut", "Stove, two beds, a roof of glass"],
      ["The alarm", "Any time after ten"],
    ],
    colors: ["#10151c", "#e6eef0", "#1a2129", "#f0f6f6", "#1d2630", "#bfe8d8", "#0d1b18"],
  },
  "raking-light": {
    title: "Set by hand",
    body: "Two hundred sheets of cotton paper, one colour, one pull each. You can feel every letter.",
    cta: "Order a proof",
    cards: [
      ["Paper", "600 gsm cotton"],
      ["Ink", "One warm black"],
      ["Press", "A 1954 Vandercook"],
    ],
    colors: ["#dcdcd8", "#232323", "#ecece8", "#232323", "#e6e6e2", "#232323", "#fff"],
  },
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const css = params.get("renderer") === "css";
const pinned = params.get("quality");
/** The page shows all but one: panes of a window say little over a page of text. */
const DIRECTIONS = ALL.filter((d) => d.id !== "morning-window");
const first = DIRECTIONS.find((d) => d.id === "candle-table") as Direction;
let current = DIRECTIONS.find((d) => d.id === params.get("d")) ?? first;
let moves = (params.get("moves") ?? "").split(",").filter((m) => MOVE_IDS.includes(m));
let scene: Scene | null = null;
// A colour of one's own, or none.
const given = /^[\da-f]{6}$/i.test(params.get("accent") ?? "") ? `#${params.get("accent")}` : null;
const useAccent = $<HTMLInputElement>("use-accent");
const accentInput = $<HTMLInputElement>("accent");
useAccent.checked = given !== null;
if (given) accentInput.value = given;
const accent = () => (useAccent.checked ? { accent: accentInput.value } : {});

const hero = $("hero");
const setAttributes = (el: Element, attrs: Record<string, string> = {}) => {
  for (const name of el.getAttributeNames())
    if (name.startsWith("data-") && !(name in attrs)) el.removeAttribute(name);
  // (The light keeps still under the pointer here.)
  for (const [k, v] of Object.entries(attrs)) if (k !== "data-depth-hover") el.setAttribute(k, v);
};

/** The direction around the hero as it is laid out now, then the moves. */
function compose() {
  const r = hero.getBoundingClientRect();
  return composeDirection(current.id, {
    width: document.documentElement.clientWidth,
    height: innerHeight,
    hero: { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height },
    ...accent(),
  });
}
const options = (): DesignOptions => applyMoves(compose()?.options ?? {}, moves);
/** The elements' attributes: a colour in them takes the accent too. */
function dress() {
  const elements = compose()?.direction.elements ?? {};
  setAttributes(hero, elements.hero);
  setAttributes($("title"), elements.word);
  setAttributes($("cta"), elements.button);
  // A button that glows is in the colour of its glow.
  const [, , , , , cta] = (LOOKS[current.id] as Look).colors;
  document.documentElement.style.setProperty("--cta", elements.button?.["data-emission"] ?? cta);
  for (const el of document.querySelectorAll(".card")) setAttributes(el, elements.card);
}

function describe(o: DesignOptions) {
  const json = JSON.stringify(o, null, 2).replace(/"(\w+)":/g, "$1:");
  $("code").textContent = `createScene(${json});`;
  $("trail").textContent = moves.length ? `${current.name}, ${moves.join(", ")}` : "As composed";
  $("reset").hidden = moves.length === 0;
  const q = new URLSearchParams(params);
  q.set("d", current.id);
  if (moves.length) q.set("moves", moves.join(","));
  else q.delete("moves");
  if (useAccent.checked) q.set("accent", accentInput.value.slice(1));
  else q.delete("accent");
  history.replaceState(null, "", `?${q}`);
}

// Someone's own page, pasted: shown in a frame (directions-page.ts), which
// composes the direction around that page's hero and answers with the scene.
let own: string | null = null;
const frame = $<HTMLIFrameElement>("own-page");
const send = (html?: string) => {
  $("status").dataset.state = "loading";
  frame.contentWindow?.postMessage(
    {
      direction: current.id,
      moves,
      ...accent(),
      ...(html === undefined ? {} : { html }),
      ...(css ? { renderer: "css" as const } : {}),
    } satisfies PageMessage,
    location.origin,
  );
};
addEventListener("message", (e: MessageEvent<PageReply | { penumbraPage: "waiting" }>) => {
  if (e.origin !== location.origin || e.source !== frame.contentWindow || own === null) return;
  if (e.data.penumbraPage === "waiting") return send(own);
  if (e.data.penumbraPage !== true) return;
  describe(e.data.options);
  const status = $("status");
  status.dataset.state = "ready";
  status.dataset.mode = e.data.mode;
  status.textContent = e.data.raised
    ? `${e.data.raised} element${e.data.raised === 1 ? "" : "s"} raised.`
    : 'Nothing here is raised yet: give a card data-depth="8".';
});
function lightOwn(html: string) {
  own = html;
  scene?.destroy(); // the example's; hidden under the frame
  scene = null;
  $("stage").hidden = true;
  $("back").hidden = false;
  frame.hidden = false;
  if (frame.src) send(html);
  else frame.src = "./directions-page.html"; // it asks for the page once loaded
}

function show(direction: Direction) {
  current = direction;
  const look = LOOKS[direction.id] as Look;
  const [ground, ink, heroBg, heroInk, card, cta, ctaInk] = look.colors;
  const root = document.documentElement;
  root.dataset.direction = direction.id;
  for (const [k, v] of Object.entries({
    ground,
    ink,
    hero: heroBg,
    "hero-ink": heroInk,
    card,
    cta,
    "cta-ink": ctaInk,
  }))
    root.style.setProperty(`--${k}`, v);
  $("title").textContent = look.title;
  $("body").textContent = look.body;
  $("cta").textContent = look.cta;
  $("motive").textContent = direction.motive;
  dress();
  document.querySelectorAll(".card").forEach((el, i) => {
    const [h, p] = look.cards[i] ?? ["", ""];
    (el.querySelector("h3") as HTMLElement).textContent = h;
    (el.querySelector("p") as HTMLElement).textContent = p;
  });
  for (const b of $("list").querySelectorAll("button")) {
    const on = b.value === direction.id;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on ? 0 : -1;
    // On a phone the list scrolls sideways: keep the choice in view.
    if (on) {
      const list = $("list");
      if (list.scrollWidth > list.clientWidth)
        list.scrollLeft = b.offsetLeft - list.offsetLeft - 16;
    }
  }
  if (own !== null) return send();
  const o = options();
  describe(o);
  const status = $("status");
  status.dataset.state = "loading";
  scene?.destroy();
  const next = createScene({
    ...o,
    zIndex: 10, // under the panel
    ...(css ? { renderer: "css" as const } : {}),
    ...(pinned ? { quality: pinned as "low" | "medium" | "high" | "auto" } : {}),
  });
  scene = next;
  Object.assign(window, { penumbra: next });
  void next.ready.then((mode) => {
    if (scene !== next) return;
    status.dataset.state = "ready";
    status.dataset.mode = mode;
    status.textContent = mode === "css" ? "No WebGPU here: this is the CSS version." : "";
  });
}

/** Lights and night ease to where the moves put them. */
function relight() {
  if (own !== null) return send();
  dress();
  const o = options();
  describe(o);
  const ease = { duration: 500 };
  scene?.setLights(o.lights ?? [], ease);
  scene?.setNight(o.night ?? 0, ease);
}

for (const d of DIRECTIONS) {
  const b = document.createElement("button");
  b.type = "button";
  b.value = d.id;
  b.setAttribute("role", "radio");
  const dot = document.createElement("i");
  const [ground, , heroBg] = (LOOKS[d.id] as Look).colors;
  dot.style.background = `linear-gradient(135deg, ${heroBg} 50%, ${ground} 50%), ${ground}`;
  b.append(dot, d.name);
  b.addEventListener("click", () => {
    moves = [];
    show(d);
  });
  $("list").append(b);
}
// A radio group is one tab stop; the arrow keys move through it.
$("list").addEventListener("keydown", (e) => {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const i = DIRECTIONS.indexOf(current) + step;
  const next = DIRECTIONS[(i + DIRECTIONS.length) % DIRECTIONS.length] as Direction;
  moves = [];
  show(next);
  $("list").querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
});
for (const m of MOVES) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = m.id;
  b.title = m.says;
  b.addEventListener("click", () => {
    moves.push(m.id);
    relight();
  });
  $("moves").append(b);
}
useAccent.addEventListener("input", relight);
accentInput.addEventListener("input", () => {
  useAccent.checked = true; // choosing a colour is asking for it
  relight();
});
$("reset").addEventListener("click", () => {
  moves = [];
  relight();
});
$("light-own").addEventListener("click", () => {
  const html = $<HTMLTextAreaElement>("html").value.trim();
  if (html) lightOwn(html);
  else $("html").focus();
});
$("back").addEventListener("click", () => {
  own = null;
  frame.hidden = true;
  $("back").hidden = true;
  $("stage").hidden = false;
  show(current);
});
$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("code").textContent ?? "");
    $("status").textContent = "Copied.";
  } catch {
    (document.querySelector("details") as HTMLDetailsElement).open = true;
    $("status").textContent = "Copying is blocked here: select the code above.";
  }
});

// The lights are aimed at the hero: aim again when the layout changes.
let timer: ReturnType<typeof setTimeout> | undefined;
addEventListener("resize", () => {
  clearTimeout(timer);
  timer = setTimeout(relight, 150);
});
show(current);
