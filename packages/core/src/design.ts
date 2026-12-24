/**
 * penumbra-light/design: tools for deciding how a page is lit, for people
 * and AI agents. Directions are whole ideas with a source of light, moves
 * are words for changing one ("bolder", "softer"), critiqueScene and
 * lintHtml say what is weak and how to fix it. No DOM and no GPU: it runs in
 * Node, in the `penumbra-light` CLI and in the MCP server. A page that only
 * lights itself never loads it.
 */
export { type Brief, checkBrief, parseBrief, writeBrief } from "./design-brief.ts";
export { CONTROL_IDS, CONTROLS, controlCode } from "./design-controls.ts";
export { critiqueScene, type SceneFinding } from "./design-critique.ts";
export { importedStyles, linkedStyles, lintCss, stylesAsMarkup, stylesIn } from "./design-css.ts";
export {
  composeDirection,
  type DesignFrame,
  type DesignOptions,
  type DesignRect,
  DIRECTION_IDS,
  DIRECTIONS,
  type Direction,
} from "./design-directions.ts";
export { LAMP_IDS, LAMPS, type Lamp, lampCode } from "./design-lamps.ts";
export {
  type Finding,
  formatFindings,
  type LintOptions,
  lintHtml,
  RULES,
  readableMarkup,
  type Severity,
} from "./design-lint.ts";
export {
  type DimLabel,
  dimLabelsInPage,
  type Label,
  labelsInPage,
  type OwnShadow,
  ownShadowsInPage,
} from "./design-look.ts";
export { applyMoves, MOVE_IDS, MOVES, type Move } from "./design-moves.ts";
