import page from "../moving.html?raw";
import css from "./moving.css?inline";

// Light that changes (moving.html), written into a frame of the home page as
// the gallery does with its examples: the site publishes no page for it. This
// module is loaded with import(), so it has an address of its own; the frame
// runs it again, and there it starts the scene.
if (document.body.dataset.moving !== undefined) void import("./moving.ts");

/** Fill the frame, lit by `renderer`. It has this page's own stylesheets and fonts. */
export function fillMoving(frame: HTMLIFrameElement, renderer: string) {
  const main = new DOMParser().parseFromString(page, "text/html").querySelector("main");
  const sheets = [...document.querySelectorAll<HTMLLinkElement>('head link[rel="stylesheet"]')]
    .map(({ href }) => `<link rel="stylesheet" href="${href}">`)
    .join("");
  frame.srcdoc = `<!doctype html><html lang="en" class="embed"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${sheets}<style>${css}</style></head><body data-moving="${renderer}">${main?.outerHTML}<script type="module" src=${JSON.stringify(import.meta.url)}></script></body></html>`;
}
