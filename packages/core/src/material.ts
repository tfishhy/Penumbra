/**
 * Materials: how an element's surface responds to light. Chosen per element
 * with `data-material`. Every value here is a knob of the shader's lighting
 * model (shaders/shadows.wgsl, "Highlights"):
 *
 *  - rim:          strength of the edge highlight, where the rounded bevel
 *                  along the element's outline turns toward a light (and of
 *                  the shade where it turns away);
 *  - bevel:        width of that bevel, CSS px;
 *  - sheen:        strength of the specular highlight (Blinn–Phong): a
 *                  glint on lit rims, and a hotspot under a lamp or the
 *                  cursor light. The overlay draws over text too, so the
 *                  hotspot's peak is kept near 0.15: lightening muted grey
 *                  text on white by more than that drops it below WCAG AA
 *                  contrast (4.5:1) at the hotspot's centre;
 *  - shininess:    its exponent: high = small, sharp glint;
 *  - metal:        0..1, tints highlights with the element's own colour
 *                  (metals reflect in their colour; plastics reflect white);
 *  - transmission: 0..1, how much light passes through the element, which
 *                  lightens the shadows it casts (glass);
 *  - fresnel:      a bright rim all around, whatever the lights: glass
 *                  reflects its surroundings at grazing angles;
 *  - emission:     0..1, how much of its own colour the element emits as
 *                  light onto its surroundings (bounce light, see bounce.ts);
 *  - anisotropy:   0..1, brushed finish: highlights stretch along the
 *                  brushing (horizontal) and the sheen picks up fine
 *                  brushing lines;
 *  - reflect:      0..1+, how much more of nearby glowing elements' light a
 *                  shiny surface reflects (metals mirror their surroundings);
 *  - subsurface:   0..1, light scattered inside a thin, porous material
 *                  (paper) comes back out near its edges: a soft brightening
 *                  inward from the outline, in the element's colour;
 *  - edgeGlow:     0..1, light travelling inside a clear sheet (acrylic)
 *                  leaks out at its cut edges: a bright, narrow band of the
 *                  element's colour along the outline;
 *  - velvet:       0..1, a fabric's fibres catch light at grazing angles: a
 *                  sheen that grows toward the silhouette (the bevel);
 *  - iridescence:  0..1, thin-film colour: highlights change hue with the
 *                  angle the light comes from;
 *  - translucency: 0..1, light passing through the element shows on its
 *                  own top (a lampshade), in its colour.
 *
 * The last five are "extended" materials: their shading is compiled in only
 * while some slab uses one (the MATX override in shaders/shadows.wgsl).
 */
export interface Material {
  rim: number;
  bevel: number;
  sheen: number;
  shininess: number;
  metal: number;
  transmission: number;
  fresnel: number;
  emission: number;
  anisotropy?: number;
  reflect?: number;
  subsurface?: number;
  edgeGlow?: number;
  velvet?: number;
  iridescence?: number;
  translucency?: number;
}

export const MATERIAL_NAMES = [
  "matte",
  "gloss",
  "metal",
  "glass",
  "frosted",
  "emissive",
  "brushed",
  "paper",
  "plastic",
  "chrome",
  "acrylic",
  "velvet",
  "iridescent",
  "translucent",
] as const;
export type MaterialName = (typeof MATERIAL_NAMES)[number];

export const MATERIALS: Record<MaterialName, Material> = {
  // Paper, plastic with a rough finish: a faint rim, no glint.
  matte: {
    rim: 0.35,
    bevel: 1.5,
    sheen: 0,
    shininess: 1,
    metal: 0,
    transmission: 0,
    fresnel: 0,
    emission: 0,
  },
  // Polished plastic or lacquer: a crisp white rim and a sharp glint (a
  // lamp's soft reflection), and it mirrors nearby glowing elements, less
  // than metal does (reflect).
  gloss: {
    rim: 0.6,
    bevel: 1.5,
    sheen: 0.15,
    shininess: 48,
    metal: 0,
    transmission: 0,
    fresnel: 0.04,
    emission: 0,
    reflect: 0.5,
  },
  // Polished metal: strong highlights in the element's own colour, and it
  // mirrors nearby glowing elements (reflect).
  metal: {
    rim: 0.8,
    bevel: 2,
    sheen: 0.25,
    shininess: 24,
    metal: 1,
    transmission: 0,
    fresnel: 0,
    emission: 0,
    reflect: 0.8,
  },
  // Clear glass: lets most light through (light shadows), bright all-round rim.
  glass: {
    rim: 0.5,
    bevel: 2,
    sheen: 0.2,
    shininess: 64,
    metal: 0,
    transmission: 0.65,
    fresnel: 0.5, // 1.15: brighter grazing edges (was 0.35)
    emission: 0,
  },
  // Frosted glass: like glass, but scatters: softer rim and glint.
  frosted: {
    rim: 0.4,
    bevel: 3,
    sheen: 0.1,
    shininess: 10,
    metal: 0,
    transmission: 0.45,
    fresnel: 0.18,
    emission: 0,
  },
  // A glowing surface: emits its colour onto its neighbours (bounce light).
  // No highlights of its own: a light source outshines what it reflects, and
  // a white rim or sheen on it read as a washed-out outline (roadmap 0.1).
  emissive: {
    rim: 0,
    bevel: 1.5,
    sheen: 0,
    shininess: 48,
    metal: 0,
    transmission: 0,
    fresnel: 0,
    emission: 1,
  },
  // Brushed metal: like metal, but its glints are streaks along the
  // brushing, over fine brushing lines.
  brushed: {
    rim: 0.7,
    bevel: 2,
    sheen: 0.3,
    shininess: 32,
    metal: 1,
    transmission: 0,
    fresnel: 0,
    emission: 0,
    anisotropy: 0.85,
    reflect: 0.8,
  },
  // Paper: matte, with light scattered inside the sheet coming back out
  // near its edges (a soft, warm-white brightening just inside the outline).
  paper: {
    rim: 0.25,
    bevel: 1,
    sheen: 0,
    shininess: 1,
    metal: 0,
    transmission: 0,
    fresnel: 0,
    emission: 0,
    subsurface: 0.5,
  },
  // Satin plastic (a phone case, a toy): a broad, soft highlight that spreads
  // over much of the top under a lamp, a softer rim than gloss, and only a
  // faint Fresnel edge. The low exponent is what makes it read as plastic
  // rather than lacquer: the reflection is blurred by the microscopic
  // roughness of a moulded surface.
  plastic: {
    rim: 0.45,
    bevel: 2,
    sheen: 0.22,
    shininess: 6,
    metal: 0,
    transmission: 0,
    fresnel: 0.03,
    emission: 0,
  },
  // Chrome, a mirror: each light shows as a small, sharp, near-white
  // reflection right under it. The very high exponent narrows the lobe to a
  // few degrees (its width ≈ 1/√shininess rad in the half-vector, so ~3° of
  // reflection, about the disc of a lamp a few hundred px up). Low `metal`
  // keeps the reflection neutral (chrome mirrors colours rather than tinting
  // them), and it mirrors nearby glowing elements fully.
  chrome: {
    rim: 0.9,
    bevel: 2,
    sheen: 1,
    shininess: 1500,
    metal: 0.15,
    transmission: 0,
    fresnel: 0.1,
    emission: 0,
    reflect: 1,
  },
  // Acrylic: thick, dyed glass. Lets light through like glass, and the light
  // trapped inside the sheet glows out of its cut edges, all around, in the
  // sheet's colour (edgeGlow).
  acrylic: {
    rim: 0.5,
    bevel: 2,
    sheen: 0.25,
    shininess: 64,
    metal: 0,
    transmission: 0.5,
    fresnel: 0.3,
    emission: 0,
    edgeGlow: 1.2,
  },
  // Velvet or fabric: no glint at all, a weak directional rim, and a wide
  // bevel whose sheen brightens toward the silhouette on every side (the
  // pile seen along its fibres).
  velvet: {
    rim: 0.15,
    bevel: 8,
    sheen: 0,
    shininess: 1,
    metal: 0,
    transmission: 0,
    fresnel: 0,
    emission: 0,
    velvet: 1.6,
  },
  // Iridescent or holographic: a broad highlight whose hue cycles with the
  // light's angle (a thin film's interference colours).
  iridescent: {
    rim: 0.5,
    bevel: 2,
    sheen: 0.3,
    shininess: 6,
    metal: 0,
    transmission: 0,
    fresnel: 0.05,
    emission: 0,
    iridescence: 1,
  },
  // Translucent (wax, jade, a paper lantern): lets light through diffusely,
  // so its shadow is lighter and takes its colour, and it glows in its own
  // colour when a light comes from low behind it (translucency). Unlike
  // glass it has no refraction: the light inside is scattered, not bent.
  translucent: {
    rim: 0.3,
    bevel: 2,
    sheen: 0.05,
    shininess: 8,
    metal: 0,
    transmission: 0,
    fresnel: 0,
    emission: 0,
    translucency: 0.5,
  },
};

/**
 * Per-element fine control over a material (data-roughness, data-metalness,
 * data-transmission), each 0..1. An unset knob keeps the material's own value.
 *  - roughness:    0 = mirror-sharp highlight, 1 = no visible highlight;
 *                  sets the sheen's exponent and strength together (a rough
 *                  surface spreads its reflection, so its peak is lower).
 *  - metalness:    how far highlights take the element's colour (metal),
 *                  and how strongly it mirrors nearby glows.
 *  - transmission: how much light passes through (glass), so how light its
 *                  shadow is.
 */
export interface MaterialKnobs {
  roughness?: number;
  metalness?: number;
  transmission?: number;
}

/** Levels per knob on the GPU: 6 bits each, 0 meaning "unset". */
const KNOB_LEVELS = 62;
const knobCode = (v: number | undefined) =>
  v === undefined || !Number.isFinite(v) ? 0 : 1 + Math.round(clamp01(v) * KNOB_LEVELS);

/**
 * The slab record's material float: the table index (0..15) plus 16 × the
 * knobs, 6 bits each (roughness, metalness, transmission). At most
 * 16 × 2^18 ≈ 4.2 M, an exact integer in a float32. withKnobs in
 * shadows.wgsl decodes it; a slab without knobs is its plain index.
 */
export function packMaterialSlot(material: number, knobs?: MaterialKnobs): number {
  if (!knobs) return material;
  const code =
    knobCode(knobs.roughness) +
    64 * knobCode(knobs.metalness) +
    4096 * knobCode(knobs.transmission);
  return material + 16 * code;
}

/** Whether any knob is set (the KNOBS feature). */
export function hasKnobs(knobs: MaterialKnobs | undefined): boolean {
  return (
    knobs !== undefined &&
    (knobs.roughness !== undefined ||
      knobs.metalness !== undefined ||
      knobs.transmission !== undefined)
  );
}

/**
 * How strongly a material's highlight blooms (roadmap 4.3): its sheen ×
 * how concentrated the highlight is, log2(shininess / 16) over six octaves,
 * clamped to 0..1. Gloss 0.04, metal 0.03, chrome 1. Mirrors bloomOf() in
 * shadows.wgsl.
 */
export function bloomOf(m: Material): number {
  return m.sheen * clamp01(Math.log2(Math.max(m.shininess, 1) / 16) / 6);
}

/** Bloom below this is invisible: pages with only such materials skip it. */
export const BLOOM_MIN = 0.02;

/**
 * Share of the light a material lets through its body: glass's
 * transmission, or a translucent material's diffuse translucency.
 */
export function lightThrough(m: Material): number {
  return Math.max(m.transmission, m.translucency ?? 0);
}

/**
 * Share of the light an element's shadow blocks: its material's, or with
 * `data-transmission` (`transmission`, 0..1) its own, never below the
 * material's translucency's light-through. Emitters block none: they are
 * lights themselves. The GPU's slabs (opacityOf) and the CSS fallback
 * (roadmap 25.2) both use it.
 */
export function shadowOpacity(m: Material, transmission?: number): number {
  if (m.emission > 0) return 0;
  if (transmission === undefined) return 1 - lightThrough(m);
  return 1 - Math.max(clamp01(transmission), m.translucency ?? 0);
}

/**
 * A 0..1 knob as written in an attribute (`0.4` or `40%`), clamped;
 * undefined when it isn't a number.
 */
export function parseUnit(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const t = raw.trim();
  const v = Number.parseFloat(t);
  if (!Number.isFinite(v)) return undefined;
  return clamp01(t.endsWith("%") ? v / 100 : v);
}

/** Whether a material needs the extended shading terms (MATX). */
export function isExtended(m: Material): boolean {
  return (
    (m.subsurface ?? 0) > 0 ||
    (m.edgeGlow ?? 0) > 0 ||
    (m.velvet ?? 0) > 0 ||
    (m.iridescence ?? 0) > 0 ||
    (m.translucency ?? 0) > 0 ||
    (m.anisotropy ?? 0) > 0
  );
}

/** Table index of the emissive material (CPU checks for emitters use it). */
export const EMISSIVE = MATERIAL_NAMES.indexOf("emissive");

/** Index of a material name in the GPU table; unknown names fall back to matte. */
export function materialId(name: string | undefined): number {
  const i = MATERIAL_NAMES.indexOf((name ?? "").trim().toLowerCase() as MaterialName);
  return Math.max(i, 0); // indexOf gives -1 for unknown names
}

/** Floats per material in the GPU table (four vec4f). Must match `struct Material`. */
export const MATERIAL_FLOATS = 16;
/** Entries in the GPU table (fixed-size uniform array). */
export const MAX_MATERIALS = 16;

/** Pack the material table in MATERIAL_NAMES order. */
export function packMaterials(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(MAX_MATERIALS * MATERIAL_FLOATS);
  MATERIAL_NAMES.forEach((name, i) => {
    const m = MATERIALS[name];
    out.set(
      [
        m.rim,
        m.bevel,
        m.sheen,
        m.shininess,
        m.metal,
        m.transmission,
        m.fresnel,
        m.emission,
        m.anisotropy ?? 0,
        m.reflect ?? 0,
        m.translucency ?? 0,
        0,
        m.subsurface ?? 0,
        m.edgeGlow ?? 0,
        m.velvet ?? 0,
        m.iridescence ?? 0,
      ],
      i * MATERIAL_FLOATS,
    );
  });
  return out;
}

export const clamp01 = (v: number): number => Math.min(Math.max(v, 0), 1);

/** A colour of three numbers from 0 to 1 as "#rrggbb"; what is over or under is cut off. */
export const hexColor = (rgb: readonly number[]): string =>
  `#${rgb.map((v) => `0${Math.round(clamp01(v) * 255).toString(16)}`.slice(-2)).join("")}`;

/** One colour or two in an attribute (`data-light`), each a word with or without brackets. */
export const colorsIn = (value: string): string[] =>
  (value.match(/[^\s(]+(\((\([^)]*\)|[^()])*\))?/g) ?? []).slice(0, 2);

/** An attribute with the page's own `var(--…)` and `currentColor` filled in from `style`. */
export const inStyle = (value: string, style: CSSStyleDeclaration): string =>
  value
    .replace(
      /var\(\s*(--[\w-]+)\s*,?([^()]*)\)/g,
      (_, name, other) => style.getPropertyValue(name) || other,
    )
    .replace(/currentcolor/gi, style.color);

// Colours in any other notation, as the browser itself reads them: one pixel
// painted in each. (A page's computed styles say oklch() where its stylesheet
// does.) Kept, for lights that change at every frame.
const painted = new Map<string, number[]>();
let pixel: OffscreenCanvasRenderingContext2D | null | undefined;
function paint(css: string): number[] {
  let c = painted.get(css);
  if (c) return c;
  pixel ??=
    typeof OffscreenCanvas === "undefined"
      ? null
      : new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  if (!pixel) return [];
  // What isn't a colour leaves the last one in place.
  pixel.fillStyle = "#0000";
  pixel.fillStyle = css;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = pixel.getImageData(0, 0, 1, 1).data;
  c = [r, g, b, a / 255];
  if (painted.size > 999) painted.clear();
  painted.set(css, c);
  return c;
}

/**
 * A CSS colour as [red, green, blue, opacity], 0..1, or null if it isn't one.
 * The forms computed styles mostly report ("rgb(…)", "rgba(…)") and hex are
 * read here; all others (a name, hsl(), oklch(), color-mix()…) by the
 * browser, so only in one.
 */
export function rgbaOf(css: string): [number, number, number, number] | null {
  const s = css.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
    const n = Number.parseInt(full, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  }
  // Both "r, g, b, a" and the modern "r g b / a" syntax.
  const fn = /^rgba?\(([\d.\s,/]+%?)\)$/.exec(s)?.[1];
  const parts = fn
    ? fn
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map((v) => Number.parseFloat(v) / (v.endsWith("%") ? 100 : 1))
    : paint(s);
  const [r, g, b, a = 1] = parts;
  if (r === undefined || g === undefined || b === undefined) return null;
  return [r / 255, g / 255, b / 255, a];
}

/**
 * A CSS colour as 0..1 RGB, or null if it isn't one or is no more opaque than
 * `least`. (Linear-ish: exact colour-space handling isn't worth a dependency
 * here, since highlights only need the hue.)
 */
export function parseColor(
  css: string | null | undefined,
  least = 0,
): [number, number, number] | null {
  const c = css ? rgbaOf(css) : null;
  return c && c[3] > least ? [c[0], c[1], c[2]] : null;
}
