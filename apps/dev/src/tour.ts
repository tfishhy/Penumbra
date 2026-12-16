// The tour (owner request, 2026-12-12): every feature on one page, each
// with the demo to open, what to look for, and a notes box. Notes live in
// this browser (localStorage); "Copy my notes" puts them, with the device
// and browser, on the clipboard as Markdown to paste back.

interface Item {
  id: string;
  title: string;
  /** Path of the demo, relative to this page. */
  path: string;
  look: string;
  /** The page takes ?renderer=css: offer the fallback too. */
  css?: boolean;
  /** Extra links: [label, path]. */
  more?: [string, string][];
}

interface Section {
  title: string;
  intro: string;
  items: Item[];
}

const lab = (q: string) => `lab.html?${q}`;

const SECTIONS: Section[] = [
  {
    title: "Start here",
    intro: "The basics: shadows from heights, the light following the pointer, scrolling.",
    items: [
      {
        id: "home",
        title: "The product page",
        path: "index.html",
        look: "Penumbra's own landing page, lit by Penumbra. The bar at the bottom switches WebGPU / CSS / Off and Day / Lamp / Night: does each look right, and would you ship it?",
      },
      {
        id: "showcase",
        title: "Showcase",
        path: "showcase.html",
        look: "Every material on one page. Do shadows sit under their cards, and does each material read as itself?",
        more: [["Dark", "showcase.html?theme=dark"]],
      },
      {
        id: "tutorial",
        title: "Tutorial, step by step",
        path: "tutorial.html?step=7",
        look: "The page built up in 7 steps (step=1…7). Each step should add one visible thing.",
        css: true,
        more: [
          ["Step 1", "tutorial.html?step=1"],
          ["Step 5 with sun", "tutorial.html?step=5&sun=1"],
        ],
      },
      {
        id: "scroll",
        title: "Scrolling (your iPhone report)",
        path: "scenarios.html?s=lamp",
        look: "Scroll slowly, then flick. The lighting must stay on its elements: no sliding, no snapping back. Try the other links too.",
        css: true,
        more: [
          ["Robust page", "robust.html"],
          ["Product page", "index.html"],
        ],
      },
      {
        id: "cursor",
        title: "Cursor light",
        path: lab("light=cursor&theme=light&haze=0"),
        look: "A light that follows the pointer (a finger on a phone). Shadows swing away from it.",
        css: true,
      },
    ],
  },
  {
    title: "Lights",
    intro: "Each kind of light in the lab. Click (tap) the page to move a lamp or aim a spot.",
    items: [
      {
        id: "sun",
        title: "Sun",
        path: lab("light=sun&haze=0"),
        look: "Parallel shadows, all leaning the same way.",
        css: true,
      },
      {
        id: "lamp",
        title: "Lamp",
        path: lab("light=lamp&haze=0"),
        look: "A pool of light, shadows pointing away from it, softer further out. Click to move it.",
        css: true,
        more: [["Dark", lab("light=lamp&haze=0&theme=dark")]],
      },
      {
        id: "spot",
        title: "Spotlight",
        path: lab("light=spot&haze=0"),
        look: "A cone with a soft edge; click to aim it.",
        css: true,
        more: [["With dust", lab("light=spot&dust=0.7")]],
      },
      {
        id: "area",
        title: "Softbox",
        path: lab("light=area&haze=0"),
        look: "A big soft panel: wide, soft shadows.",
        css: true,
      },
      {
        id: "tube",
        title: "Neon tube",
        path: lab("light=tube&haze=0&theme=light"),
        look: "Long shadows stretching away from the tube, even and smooth (no bands).",
        css: true,
        more: [["Dark", lab("light=tube&haze=0&theme=dark")]],
      },
      {
        id: "candle",
        title: "Candle",
        path: lab("light=candle"),
        look: "Warm, flickering like a flame, not a strobe.",
        css: true,
      },
      {
        id: "rgb",
        title: "Red, green and blue lamps",
        path: lab("light=rgb&haze=0"),
        look: "Coloured shadows where one lamp is blocked and the others aren't.",
        css: true,
      },
      {
        id: "time",
        title: "Time of day",
        path: lab("light=time&time=17.5"),
        look: "Late sun: warm, long shadows. Change time=… (6 to 20).",
        css: true,
        more: [["Noon", lab("light=time&time=12.5")]],
      },
      {
        id: "sky",
        title: "Sky only",
        path: lab("light=sky"),
        look: "Soft contact shadows, brighter above.",
        css: true,
      },
      {
        id: "overhead",
        title: "Overhead bar and window",
        path: lab("light=overhead"),
        look: "Light from a bar at the top / a window at the left edge, fixed to the screen while you scroll.",
        css: true,
        more: [["Window", lab("light=edge")]],
      },
      {
        id: "element-light",
        title: "An element as a light",
        path: lab("light=element"),
        look: "The orb lights its surroundings.",
        css: true,
        more: [["Light behind it", lab("light=backlight&theme=dark")]],
      },
      {
        id: "screen",
        title: "A screen as the light",
        path: lab("light=screen"),
        look: "A canvas lights the page in the colours it shows.",
        css: true,
      },
      {
        id: "haze",
        title: "Haze (light shafts)",
        path: lab("light=lamp&haze=0.6&theme=dark"),
        look: "Soft shafts through the air, no grain, no grey wash.",
        more: [["Sun shafts", lab("light=sun&haze=1&theme=dark")]],
      },
    ],
  },
  {
    title: "Materials and surfaces",
    intro: "What things are made of, and the page they sit on.",
    items: [
      {
        id: "materials",
        title: "Materials",
        path: lab("materials=1&light=lamp"),
        look: "Paper, plastic, chrome, acrylic, velvet, iridescent, translucent: does each read as itself? Click the lamp over each.",
        more: [["Dark", lab("materials=1&light=lamp&theme=dark")]],
      },
      {
        id: "glass",
        title: "Stained glass",
        path: "recipes.html?r=stained-glass",
        look: "Coloured panels cast coloured light, not grey shadows.",
        css: true,
      },
      {
        id: "gloss",
        title: "A glossy page",
        path: lab("light=lamp&haze=0&theme=dark&gloss=1"),
        look: "Reflections under the cards like a polished surface, not smudges.",
        css: true,
      },
      {
        id: "lift",
        title: "Hover and press",
        path: lab("materials=1&lift=1&light=lamp"),
        look: "Hover a tile: it rises and its shadow grows; press: it sinks.",
        css: true,
      },
      {
        id: "glow",
        title: "Glow and bounce light",
        path: "glow.html",
        look: "A glowing button tints the card next to it.",
        css: true,
        more: [["Dark", "glow.html?theme=dark"]],
      },
      {
        id: "letters",
        title: "Letter shadows",
        path: "letters.html",
        look: "The heading casts its letters, not a box.",
      },
      {
        id: "contrast",
        title: "Text stays readable",
        path: "contrast.html",
        look: "Labels keep their contrast under glows and on tinted glass.",
        more: [["Dark", "contrast.html?theme=dark"]],
      },
    ],
  },
  {
    title: "Moods",
    intro: "Whole scenes composed from the tools. Use the picker on each page to step through.",
    items: [
      {
        id: "scenarios",
        title: "17 scenarios",
        path: "scenarios.html",
        look: "Lamp, candle, golden hour, moonlight, neon, gallery, follow-spot, flashlight, fireplace… which feel right, which don't? Is any text too hard to read?",
        css: true,
        more: [
          ["Flashlight (phone)", "scenarios.html?s=flashlight"],
          ["Follow-spot", "scenarios.html?s=stage"],
        ],
      },
      {
        id: "recipes",
        title: "Recipes",
        path: "recipes.html",
        look: "Seven moods on one small page (the code is in docs/recipes.md).",
        css: true,
      },
      {
        id: "presets",
        title: "Presets",
        path: "presets.html?gallery=1",
        look: "The six built-in rigs side by side: does each read as its name?",
      },
      {
        id: "night",
        title: "Night",
        path: lab("light=lamp&haze=0&night=0.9"),
        look: "The room falls dark except the lamp's pool.",
        css: true,
      },
    ],
  },
  {
    title: "Real pages and frameworks",
    intro: "The engine on real-looking pages and in each framework.",
    items: [
      {
        id: "robust",
        title: "Hard cases",
        path: "robust.html",
        look: "A fixed header, a scroll box, clipping, sticky: shadows follow and clip as you'd expect.",
      },
      {
        id: "skill",
        title: "AI-written depth",
        path: "skill.html?example=dashboard",
        look: "Heights chosen by the skill: do they feel right?",
        more: [
          ["Modal", "skill.html?example=modal"],
          ["Landing", "skill.html?example=landing"],
        ],
      },
      {
        id: "react",
        title: "React",
        path: "react.html",
        look: "The React binding, with a day/night toggle that fades.",
      },
      { id: "vue", title: "Vue", path: "vue.html", look: "The Vue binding." },
      { id: "svelte", title: "Svelte", path: "svelte.html", look: "The Svelte binding." },
      {
        id: "element",
        title: "<penumbra-scene>",
        path: "element.html",
        look: "The custom element (Angular, Solid, Lit, plain HTML).",
      },
      {
        id: "bench",
        title: "Benchmark",
        path: "bench/",
        look: "Run it on a real GPU and paste the numbers in this note.",
      },
    ],
  },
];

const KEY = "penumbra-tour-notes";
const load = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};
const notes = load();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(notes));
  } catch {
    // Private mode: notes last until the page closes.
  }
};

const $ = <T extends Element>(s: string) => document.querySelector(s) as T;
// A tiny element builder (props are plain DOM properties: textContent, href…).
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
}

const count = $<HTMLSpanElement>("#count");
const update = () => {
  const n = Object.values(notes).filter((v) => v.trim()).length;
  count.textContent = n ? `${n} note${n > 1 ? "s" : ""}` : "No notes yet";
};

const root = $<HTMLDivElement>("#sections");
for (const section of SECTIONS) {
  root.append(
    el("h2", { textContent: section.title }),
    el("p", { className: "sec", textContent: section.intro }),
  );
  for (const item of section.items) {
    const links = el(
      "div",
      { className: "links" },
      el("a", { href: item.path, textContent: "Open" }),
    );
    if (item.css) {
      const sep = item.path.includes("?") ? "&" : "?";
      links.append(
        el("a", {
          href: `${item.path}${sep}renderer=css`,
          className: "alt",
          textContent: "Without WebGPU",
        }),
      );
    }
    for (const [label, path] of item.more ?? [])
      links.append(el("a", { href: path, className: "alt", textContent: label }));
    const area = el("textarea", {
      placeholder: "What's wrong, or right? (device, what you did, what you saw)",
      value: notes[item.id] ?? "",
    });
    const card = el(
      "article",
      { className: "item" },
      el("h3", { textContent: item.title }),
      el("p", { textContent: item.look }),
      links,
    );
    const details = el(
      "details",
      {},
      el("summary", { textContent: notes[item.id]?.trim() ? "Your note" : "Add a note" }),
      area,
    );
    if (notes[item.id]?.trim()) {
      details.open = true;
      card.classList.add("noted");
    }
    area.addEventListener("input", () => {
      notes[item.id] = area.value;
      card.classList.toggle("noted", !!area.value.trim());
      save();
      update();
    });
    card.append(details);
    root.append(card);
  }
}
update();

// The device and browser: what the notes are about.
const webgpu = "gpu" in navigator;
const env = $<HTMLDivElement>("#env");
env.append(
  el("span", {
    className: `pill ${webgpu ? "ok" : "warn"}`,
    textContent: webgpu ? "WebGPU available" : "No WebGPU: you'll see the CSS fallback",
  }),
  el("span", {
    className: "pill",
    textContent: `${window.screen.width}×${window.screen.height} @${window.devicePixelRatio}x`,
  }),
  el("span", {
    className: "pill",
    textContent: matchMedia("(pointer: coarse)").matches ? "Touch screen" : "Mouse",
  }),
);

$<HTMLButtonElement>("#copy").addEventListener("click", async () => {
  const lines = [
    `# Penumbra tour notes`,
    ``,
    `Device: ${navigator.userAgent}`,
    `WebGPU: ${webgpu ? "yes" : "no"}; screen ${window.screen.width}×${window.screen.height} @${window.devicePixelRatio}x`,
    ``,
  ];
  for (const section of SECTIONS)
    for (const item of section.items) {
      const note = notes[item.id]?.trim();
      if (note) lines.push(`## ${item.title} (${item.path})`, note, ``);
    }
  const text = lines.join("\n");
  const button = $<HTMLButtonElement>("#copy");
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    // No clipboard permission: show the text to copy by hand.
    const box = el("textarea", { value: text });
    box.style.minHeight = "240px";
    root.prepend(box);
    box.select();
    button.textContent = "Select and copy";
  }
  setTimeout(() => {
    button.textContent = "Copy my notes";
  }, 2000);
});

$<HTMLButtonElement>("#clear").addEventListener("click", () => {
  if (!confirm("Clear all your notes?")) return;
  for (const k of Object.keys(notes)) delete notes[k];
  save();
  location.reload();
});
