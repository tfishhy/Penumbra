import "penumbra-light/element";

// What the example sites (sites/*.html) and the gallery's two objects share: the light,
// and a way for the gallery to switch it off for a comparison.

type Scene = HTMLElement & { scene: { ready: Promise<unknown> } | null };
const scene = document.querySelector("penumbra-scene") as Scene;
const status = document.querySelector<HTMLElement>("#status");
/** What the scene is taken out for: the same page, unlit. */
const plain = document.createElement("div");

function setLit(lit: boolean) {
  if (lit === scene.isConnected) return;
  const [from, to] = lit ? [plain, scene] : [scene, plain];
  to.append(...from.childNodes);
  from.replaceWith(to);
}

// In the gallery the page is as high as its frame: a link to a place on it, or a button
// that takes the focus, would only push its top out of sight.
if (parent !== window) {
  addEventListener("scroll", () => scrollTo(0, 0));
  addEventListener("click", (e) => {
    if ((e.target as Element).closest('a[href^="#"]')) e.preventDefault();
  });
}

addEventListener("message", (e) => {
  if (e.source !== parent || e.origin !== location.origin) return;
  if (typeof e.data?.penumbraLit === "boolean") setLit(e.data.penumbraLit);
});
const { penumbra } = Object.assign(window, { penumbra: scene.scene });
await penumbra?.ready;
if (status) status.dataset.state = "ready";
