import { createScene, type Scene } from "penumbra-light";
import { applyMoves, composeDirection, type DesignOptions } from "penumbra-light/design";
import { heroInPage } from "../../../packages/core/src/design-look.ts";
import { annotate, depthRules } from "../../../packages/mcp/src/annotate.ts";

// The frame of /directions.html that shows a pasted page. It does what the
// MCP server's preview does: heights by role if the page has none, the
// direction aimed at the page's hero, then the moves.

export interface PageMessage {
  /** The page's HTML; absent when only the lighting changes. */
  html?: string;
  direction: string;
  moves: string[];
  accent?: string;
  renderer?: "css";
}
export interface PageReply {
  penumbraPage: true;
  options: DesignOptions;
  mode: string;
  /** How many elements cast shadows. */
  raised: number;
}

let scene: Scene | null = null;

function show(html: string) {
  scene?.destroy();
  scene = null;
  // Parsed, not written: scripts set through innerHTML never run, and the
  // policy in directions-page.html blocks inline event handlers.
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const el of document.head.querySelectorAll("[data-pasted]")) el.remove();
  for (const el of doc.querySelectorAll("head style, head link[rel~='stylesheet']")) {
    const copy = document.importNode(el, true) as HTMLElement;
    copy.dataset.pasted = "";
    document.head.append(copy);
  }
  for (const name of document.body.getAttributeNames()) document.body.removeAttribute(name);
  for (const { name, value } of doc.body.attributes)
    if (!name.startsWith("on")) document.body.setAttribute(name, value);
  document.body.innerHTML = doc.body.innerHTML;
  annotate({ rules: depthRules(undefined), onlyIfBare: true });
}

const isDark = () => {
  const c =
    getComputedStyle(document.body)
      .backgroundColor.match(/[\d.]+/g)
      ?.map(Number) ?? [];
  const [r = 255, g = 255, b = 255, a = 1] = c;
  return a > 0 && 0.2126 * r + 0.7152 * g + 0.0722 * b < 90;
};

addEventListener("message", async (e: MessageEvent<PageMessage>) => {
  if (e.origin !== location.origin || e.source !== parent) return;
  const { html, direction, moves, accent, renderer } = e.data;
  if (html !== undefined) {
    show(html);
    // Its stylesheets and pictures decide where its hero is.
    await Promise.all(
      [...document.querySelectorAll<HTMLLinkElement>("link[data-pasted]")].map(
        (l) =>
          l.sheet ??
          new Promise((done) => {
            l.onload = l.onerror = done;
            setTimeout(done, 3000);
          }),
      ),
    );
  }
  const hero = heroInPage();
  const composed = composeDirection(direction, {
    width: document.documentElement.clientWidth,
    height: innerHeight,
    ...(hero ? { hero } : {}),
    ...(accent ? { accent } : {}),
  });
  const options = {
    ...applyMoves(composed?.options ?? {}, moves),
    theme: isDark() ? ("dark" as const) : ("light" as const),
  };
  scene?.destroy();
  const next = createScene({ ...options, ...(renderer ? { renderer } : {}) });
  scene = next;
  Object.assign(window, { penumbra: next });
  const mode = await next.ready;
  if (scene !== next) return;
  parent.postMessage(
    {
      penumbraPage: true,
      options,
      mode,
      raised: document.querySelectorAll("[data-depth]").length,
    } satisfies PageReply,
    location.origin,
  );
});
parent.postMessage({ penumbraPage: "waiting" }, location.origin);
