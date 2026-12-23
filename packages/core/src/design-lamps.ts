/**
 * Lamps to copy: small, finished pieces of markup, each a light with a
 * reason to be there. The one source for docs/lamps.md, `npx penumbra-light
 * lamp`, the MCP server and the page that shows them (apps/dev/lamps.html).
 */
export interface Lamp {
  id: string;
  title: string;
  /** What it is for. */
  says: string;
  html: string;
  css: string;
}

export const LAMPS: readonly Lamp[] = [
  {
    id: "sign",
    title: "Neon sign",
    says: "The one thing to press. It strikes when it comes on screen and runs from one colour to the other.",
    html: `<a class="sign" href="#visit" data-depth="8" data-depth-hover="14" data-depth-press="4"
   data-light="#ff4fa0 #4f8bff" data-glare="0.45 50" data-light-start="neon view">Open late</a>`,
    css: `.sign {
  display: inline-block;
  padding: 16px 36px;
  border-radius: 999px;
  background: linear-gradient(90deg, #c2185f, #2f5fd0);
  color: #fff;
  font: 700 22px/1.2 system-ui, sans-serif;
  text-decoration: none;
}`,
  },
  {
    id: "neon-word",
    title: "Neon word",
    says: "A short heading whose letters are the light. It strikes, then holds.",
    html: `<h2 class="neon" data-depth="8" data-depth-shape="text"
    data-light="#ff4fa0 #4f8bff" data-glare="0.8 60" data-light-start="neon view">Open late</h2>`,
    css: `.neon {
  width: fit-content;
  margin: 0;
  color: light-dark(#a01560, #ffe6f4);
  font: 700 72px/1.2 system-ui, sans-serif;
}`,
  },
  {
    id: "lit-mark",
    title: "Lit mark",
    says: "A logo or an icon that glows from its own outline. Put your SVG in its place.",
    html: `<svg class="mark-lit" viewBox="0 0 24 24" role="img" aria-label="Volt"
    data-depth="8" data-depth-shape="alpha" data-light="#ffb03a" data-glare="0.8 60"
    data-light-start="bulb view"><path d="M13 2L4 14h6l-2 8 10-13h-6z"/></svg>`,
    css: `.mark-lit {
  width: 120px;
  height: 120px;
  fill: light-dark(#a35c00, #fff0c8);
}`,
  },
  {
    id: "picture-light",
    title: "Picture light",
    says: "A slim bar over a picture or a quote, lighting it from above. It warms up like a bulb.",
    html: `<figure class="picture" data-depth="6">
  <div class="bar" data-depth="3">
    <penumbra-light type="beam" from="bottom" opening="150" spread="46" radius="420"
      temperature="2800" strength="0.12" haze="0.2" glare="0.4" glare-size="40"
      start-up="bulb" when="view"></penumbra-light>
  </div>
  <blockquote>Light is the first thing you notice and the last you can name.</blockquote>
</figure>`,
    css: `.picture {
  position: relative;
  margin: 0;
  padding: 72px 40px 48px;
  border-radius: 16px;
  background: light-dark(#fbfaf7, #1d1c22);
  color: light-dark(#2a2722, #eceaf2);
  font: 500 22px/1.45 Georgia, serif;
}
.picture blockquote {
  margin: 0;
}
.bar {
  position: absolute;
  top: 24px;
  left: calc(50% - 75px);
  width: 150px;
  height: 6px;
  border-radius: 3px;
  background: light-dark(#8b7a5c, #a08a62);
}`,
  },
  {
    id: "reading-line",
    title: "Reading line",
    says: "A small lamp that runs down a list and stays beside the step being read.",
    html: `<ol class="steps">
  <penumbra-light from="left" x="1" along="scroll" size="16" height="90" radius="420"
    color="#ffb46b" strength="0.25" glare="0.45"></penumbra-light>
  <li data-depth="8">Sketch it on paper</li>
  <li data-depth="8">Build the smallest one that works</li>
  <li data-depth="8">Show it to someone</li>
</ol>`,
    css: `.steps {
  display: grid;
  gap: 28px;
  margin: 0;
  padding: 0 0 0 44px;
  border-left: 2px solid light-dark(#d8d4cc, #3a3a44);
  list-style: none;
}
.steps li {
  padding: 26px 24px;
  border-radius: 14px;
  background: light-dark(#fff, #22222a);
  color: light-dark(#23232b, #e4e4ec);
  font: 600 17px/1.4 system-ui, sans-serif;
}`,
  },
  {
    id: "loading-bar",
    title: "Loading bar",
    says: "A light that runs along a line while something loads. Take it out of the page when it has.",
    html: `<div class="loading" role="progressbar" aria-label="Loading">
  <penumbra-light type="tube" x1="-150" x2="150" y1="0" y2="0" chase="1.8" size="6" height="60"
    radius="240" strength="0.2" color="#ffb04a" color-end="#ff4d55" glare="0.6"></penumbra-light>
</div>`,
    css: `.loading {
  width: 300px;
  height: 4px;
  border-radius: 2px;
  background: light-dark(#e2ddd3, #33333c);
}`,
  },
  {
    id: "desk-lamp",
    title: "Lamp with a switch",
    says: "A lamp its visitor turns on and dims, with a plain checkbox and a plain slider. No script.",
    html: `<div class="desk" data-depth="10">
  <penumbra-light from="top" y="-44" switch="#lamp-on, #lamp-dim" start-up="bulb"
    temperature="2700" height="110" size="22" radius="560" glare="0.6"></penumbra-light>
  <label><input type="checkbox" role="switch" id="lamp-on" checked> Lamp</label>
  <label>Dim <input type="range" id="lamp-dim" min="0" max="100" value="85"></label>
</div>`,
    css: `.desk {
  display: flex;
  gap: 32px;
  width: fit-content;
  height: fit-content;
  margin: 80px auto 0;
  padding: 18px 26px;
  border-radius: 16px;
  background: light-dark(#fff, #24242d);
  color: light-dark(#23232b, #ececf2);
  font: 600 16px/1.4 system-ui, sans-serif;
}
.desk label {
  display: flex;
  align-items: center;
  gap: 12px;
}
.desk input {
  accent-color: light-dark(#b8650f, #ffb46b);
}`,
  },
  {
    id: "lit-edge",
    title: "Card with a light round it",
    says: "The one card of several that matters. A light runs round its edge and over the page beside it.",
    html: `<section class="plan" data-depth="10" data-light="#8f6bff #4fd0ff"
  data-light-chase="6" data-glare="0.8 34">
  <h3>Team</h3>
  <p>Everything in Starter, for all of you.</p>
</section>`,
    css: `.plan {
  max-width: 340px;
  padding: 30px 32px;
  border-radius: 20px;
  background: light-dark(#fff, #1b1c25);
  color: light-dark(#23232b, #ececf2);
  font: 16px/1.5 system-ui, sans-serif;
}
.plan h3 {
  margin: 0 0 8px;
  font-size: 24px;
}
.plan p {
  margin: 0;
}`,
  },
  {
    id: "ask",
    title: "Box that is listening",
    says: "The place to type a question. Lamplight and leaf green go slowly round its edge and over the page beside it: it is awake, and waits.",
    html: `<form class="ask" data-depth="12" data-light="#ffb95e"
  data-light-colors="#ffb95e, #d9c56a, #7fb87a, #d9c56a 20" data-glare="0.5 30">
  <label for="ask">Ask about your garden</label>
  <input id="ask" name="q" placeholder="Why are the leaves yellow?" autocomplete="off">
  <button type="submit" data-depth="4" data-depth-hover="8" data-depth-press="1">Ask</button>
</form>`,
    css: `.ask {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px 14px;
  max-width: 460px;
  padding: 22px 24px;
  border-radius: 22px;
  background: light-dark(#fff, #1b1c25);
  color: light-dark(#23232b, #ececf2);
  font: 16px/1.5 system-ui, sans-serif;
}
.ask label {
  grid-column: 1 / -1;
  font-weight: 600;
}
.ask input {
  min-width: 0;
  padding: 10px 0;
  border: 0;
  border-bottom: 1px solid light-dark(#8a8a96, #80808e);
  background: none;
  color: inherit;
  font: inherit;
}
.ask button {
  padding: 10px 20px;
  border: 0;
  border-radius: 12px;
  background: light-dark(#23232b, #ececf2);
  color: light-dark(#fff, #1b1c25);
  font: inherit;
  font-weight: 600;
}`,
  },
  {
    id: "lit-cards",
    title: "Cards that light up",
    says: "A row of choices. The one you are on, with the pointer or the keyboard, lights its neighbours.",
    html: `<div class="choices">
  <button type="button" data-depth="8" data-depth-hover="16" data-depth-press="3"
    data-light-hover="#ffb46b">Morning</button>
  <button type="button" data-depth="8" data-depth-hover="16" data-depth-press="3"
    data-light-hover="#ff8f6b">Evening</button>
  <button type="button" data-depth="8" data-depth-hover="16" data-depth-press="3"
    data-light-hover="#8fa8ff">Night</button>
</div>`,
    css: `.choices {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 24px;
}
.choices button {
  padding: 44px 12px;
  border: 0;
  border-radius: 16px;
  background: light-dark(#fff, #24242d);
  color: light-dark(#23232b, #e8e8f0);
  font: 600 18px/1.2 system-ui, sans-serif;
}`,
  },
];

export const LAMP_IDS: readonly string[] = LAMPS.map((l) => l.id);

/** One lamp as someone would paste it: its markup, its style, and what else the page needs. */
export function lampCode(id: string): string {
  const lamp = LAMPS.find((l) => l.id === id);
  if (!lamp) throw new Error(`No lamp "${id}". Lamps: ${LAMP_IDS.join(", ")}.`);
  return pieceCode(lamp);
}

/** The same for any such piece (design-controls.ts has the others). */
export function pieceCode(lamp: Lamp): string {
  const element = lamp.html.includes("<penumbra-light");
  return `<!-- ${lamp.title}. ${lamp.says} -->
${lamp.html}

<style>
:root { color-scheme: light dark; }
${lamp.css}
</style>

<script type="module">
import { createScene } from "penumbra-light";${element ? '\nimport "penumbra-light/element"; // defines <penumbra-light>' : ""}
createScene({ theme: "auto" }); // once per page
</script>`;
}
