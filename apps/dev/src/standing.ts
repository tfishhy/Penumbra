import { createScene } from "penumbra-light";

// What stands on a light (standing.html): buttons, fields, badges and icons on
// every kind of glowing card, each with a square in its text's colour for a
// test to read. ?theme=dark, ?night=0.7, ?renderer=css|off, and ?from=4&count=4
// for some of the cards; ?hidden: not to be seen yet, as what fades in on scroll.
const q = new URLSearchParams(location.search);
const dark = q.get("theme") === "dark";
document.body.classList.toggle("dark", dark);
document.body.classList.toggle("hidden", q.has("hidden"));
const kinds: [string, string, string][] = [
  ["plain", "", ""],
  ["emissive", 'data-material="emissive"', "v"],
  ["emissive-o", 'data-material="emissive"', "o"],
  ["light", 'data-light="#7c5cff"', "v"],
  ["light-glare", 'data-light="#7c5cff" data-glare="0.8"', "v"],
  ["light-o", 'data-light="#ff8a1f" data-glare', "o"],
  ["backlight", 'data-backlight="#ff3ea5"', ""],
  ["backlight-glare", 'data-backlight="#ff3ea5" data-glare', ""],
  ["edge", 'data-light="#7a5cff" data-glare="0.8"', ""],
  ["colors", 'data-light="#7a5cff" data-glare="0.8" data-light-colors="rainbow 12"', ""],
  ["chase", 'data-light="#7a5cff" data-glare="0.8" data-light-chase="6"', ""],
  ["two", 'data-light="#ff4fa0 #4f8bff" data-glare="0.6"', ""],
  ["gloss", 'data-material="gloss"', ""],
  ["glass", 'data-material="glass"', ""],
  ["frosted", 'data-material="frosted"', ""],
  ["translucent", 'data-material="translucent"', "o"],
];
const from = Number(q.get("from") ?? 0);
const shown = kinds.slice(from, from + Number(q.get("count") ?? 16));
const ink = '<i class="i"></i>';
document.body.insertAdjacentHTML(
  "beforeend",
  shown
    .map(
      ([n, a, c]) => `<div class="c ${c}" data-depth="10" ${a} data-name="${n}">
<span data-k="label">${ink} ${n}</span> <span class="m" data-k="muted">${ink} muted</span>
<div class="r"><span class="b" data-depth="6" data-k="button">${ink} Buy</span><span class="w" data-depth="6" data-k="white">${ink} More</span><span class="g" data-k="ghost">${ink} Out</span></div>
<div class="r"><span class="f" data-depth="-4" data-k="field">${ink} Your name</span><span class="b" data-depth="6" data-material="gloss" data-k="gloss">${ink} Go</span></div>
<span class="n" data-depth="14" data-k="badge">${ink} 3</span></div>`,
    )
    .join(""),
);
const s = document.querySelector("#status") as HTMLElement;
const r = q.get("renderer") ?? "webgpu";
if (r === "off") s.dataset.state = s.textContent = "ready";
else {
  const scene = createScene({
    renderer: r as "css",
    theme: dark ? "dark" : "light",
    night: Number(q.get("night") ?? 0),
    quality: (q.get("quality") ?? "medium") as "medium",
    fadeIn: false,
  });
  Object.assign(window, { penumbra: scene });
  void scene.ready.then(() => {
    s.dataset.state = s.textContent = "ready";
  });
}
