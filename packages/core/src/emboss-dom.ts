// Embossed text on the page (data-depth-text): the root's emboss properties
// kept in step with the lights. Loaded by the scene the first time a page
// has embossed text; the pure parts (embossShadows, keyShadowDirection) are
// in emboss.ts, passed in by the scene: the core exports them anyway, and
// imported here they became a chunk of their own that both shared, which
// gzipped 0.2 KB larger than the same code inside the core's (roadmap 26.2).
import type * as EmbossMath from "./emboss.ts";
import type { Light } from "./light.ts";

const STYLE_ID = "penumbra-emboss";
const CSS =
  "[data-depth-text]{text-shadow:var(--penumbra-emboss,none)}" +
  '[data-depth-text="engraved"]{text-shadow:var(--penumbra-engrave,none)}';

/**
 * Keeps the root's emboss properties in step with the lights. `update` is
 * cheap when nothing changed (it compares the strings it last wrote), and
 * does nothing on a page without `[data-depth-text]`, checked again when
 * `rescan` is called (on light and theme changes, not every pointer move).
 */
export function createEmboss(
  {
    embossShadows,
    keyShadowDirection,
  }: Pick<typeof EmbossMath, "embossShadows" | "keyShadowDirection">,
  doc: Document = document,
) {
  let present = false;
  let written = "";
  const rescan = () => {
    present = doc.querySelector("[data-depth-text]") !== null;
    if (present && !doc.getElementById(STYLE_ID)) {
      const style = doc.createElement("style");
      style.id = STYLE_ID;
      style.textContent = CSS;
      doc.head.append(style);
    }
  };
  return {
    rescan,
    update(lights: readonly Light[], pointer: { x: number; y: number } | null, dark: boolean) {
      if (!present) return;
      const win = doc.defaultView;
      const view = {
        x: win?.scrollX ?? 0,
        y: win?.scrollY ?? 0,
        width: win?.innerWidth ?? 0,
        height: win?.innerHeight ?? 0,
      };
      const dir = keyShadowDirection(lights, pointer, view);
      const [emboss, engrave] = dir ? embossShadows(dir, dark) : ["none", "none"];
      const next = `${emboss}|${engrave}`;
      if (next === written) return;
      written = next;
      const root = doc.documentElement.style;
      root.setProperty("--penumbra-emboss", emboss);
      root.setProperty("--penumbra-engrave", engrave);
    },
    destroy() {
      doc.getElementById(STYLE_ID)?.remove();
      doc.documentElement.style.removeProperty("--penumbra-emboss");
      doc.documentElement.style.removeProperty("--penumbra-engrave");
    },
  };
}
