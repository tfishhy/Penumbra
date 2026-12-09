import {
  defaultKeymap,
  historyKeymap,
  indentWithTab,
  history as undoHistory,
} from "@codemirror/commands";
import { html } from "@codemirror/lang-html";
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { EditorView, highlightActiveLine, keymap, lineNumbers } from "@codemirror/view";
import { PRESETS } from "./presets.ts";
import { decode, encode } from "./share.ts";

/**
 * The playground: HTML on the left, a live preview on the right.
 *
 * The preview is an iframe built from the editor's text (srcdoc), sandboxed
 * with "allow-scripts" only: code from a share link runs in an opaque origin,
 * so it can't read this site's storage. An import map points "penumbra-light"
 * at the built package under /lib/, so examples import it like an app does.
 */

const LONG_LINK = 8000; // characters: past this, warn that the link is long

function element<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`playground markup: #${id} missing`);
  return el as T;
}
const editorHost = element("editor");
const frame = element<HTMLIFrameElement>("preview");
const presetSelect = element<HTMLSelectElement>("preset");
const shareButton = element("share");
const status = element("share-status");

const libUrl = new URL(`${import.meta.env.BASE_URL}lib/index.js`, location.href).href;

/** The preview document: the import map, then the user's HTML. */
function documentFor(source: string): string {
  const importMap = JSON.stringify({ imports: { "penumbra-light": libUrl } });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script type="importmap">${importMap}</script>
</head>
<body>
${source}
</body>
</html>`;
}

let timer = 0;
function render(source: string) {
  frame.srcdoc = documentFor(source);
}

function schedule(source: string) {
  clearTimeout(timer);
  timer = window.setTimeout(() => render(source), 400);
}

const view = new EditorView({
  parent: editorHost,
  state: EditorState.create({
    doc: "",
    extensions: [
      lineNumbers(),
      undoHistory(),
      highlightActiveLine(),
      bracketMatching(),
      syntaxHighlighting(defaultHighlightStyle),
      html(),
      // Tab indents; Escape then Tab leaves the editor (keyboard users).
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return;
        schedule(update.state.doc.toString());
        status.textContent = "";
      }),
      EditorView.contentAttributes.of({ "aria-label": "HTML source" }),
    ],
  }),
});

function load(source: string) {
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: source } });
  clearTimeout(timer);
  render(source);
}

for (const preset of PRESETS) presetSelect.add(new Option(preset.label, preset.id));
presetSelect.addEventListener("change", () => {
  const preset = PRESETS.find((p) => p.id === presetSelect.value);
  if (!preset) return;
  load(preset.html);
  history.replaceState(null, "", location.pathname);
});

shareButton.addEventListener("click", async () => {
  const code = await encode(view.state.doc.toString());
  const url = `${location.origin}${location.pathname}#code=${code}`;
  history.replaceState(null, "", url);
  const copied = await navigator.clipboard?.writeText(url).then(
    () => true,
    () => false,
  );
  status.textContent = `${copied ? "Link copied" : "Link in the address bar"}${
    url.length > LONG_LINK ? ` (long: ${url.length} characters)` : ""
  }.`;
});

/** Start from a share link, else the first preset. */
async function initial(): Promise<string> {
  const code = new URLSearchParams(location.hash.slice(1)).get("code");
  if (code) {
    try {
      presetSelect.value = "";
      return await decode(code);
    } catch {
      status.textContent = "That share link is damaged; showing an example instead.";
    }
  }
  return PRESETS[0]?.html ?? "";
}

load(await initial());
(window as unknown as { playground: EditorView }).playground = view;
