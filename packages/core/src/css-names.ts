// The `--lit-` properties, for what reads them in a page (css.ts) and what
// checks them in a file (design-css.ts).

/** A property's name (after `--lit-`) and the attribute it is written as. */
export const PROPERTIES: Readonly<Record<string, string>> = {
  depth: "data-depth",
  hover: "data-depth-hover",
  press: "data-depth-press",
  shape: "data-depth-shape",
  text: "data-depth-text",
  material: "data-material",
  emission: "data-emission",
  roughness: "data-roughness",
  metalness: "data-metalness",
  transmission: "data-transmission",
  bevel: "data-bevel",
  texture: "data-texture",
  light: "data-light",
  "light-hover": "data-light-hover",
  "light-start": "data-light-start",
  "light-switch": "data-light-switch",
  "light-chase": "data-light-chase",
  "light-colors": "data-light-colors",
  backlight: "data-backlight",
  glare: "data-glare",
  warmth: "data-warmth",
};

/** What `:root` can say of the whole scene. (Its `texture` is the page's own.) */
export const SCENE = ["night", "time", "preset", "theme", "gloss", "transition"];
