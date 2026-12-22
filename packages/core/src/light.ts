/**
 * Lights, and the CPU reference for the shadow geometry each one produces
 * (the GPU versions are in shaders/common.wgsl; unit tests in light.test.ts).
 *
 * Four kinds of light cast shadows:
 *  - directional: a distant sun. Every shadow shifts by the same amount per
 *    px of height gap.
 *  - point: a lamp at (x, y) in the document, `height` px above the page.
 *    Shadows grow and point away from it.
 *  - cursor: a point light that follows the pointer.
 *  - overhead: a long bar of light above the top edge of the viewport (a
 *    ceiling light over a desk). Each point is lit from the part of the bar
 *    straight above it, so shadows fall straight down the page and the
 *    light fades with distance from the bar. See lightPoint().
 *  - edge: the same kind of bar along any edge of the viewport, usually low
 *    (a window beside the desk): light grazes the page, so shadows are long
 *    and soft.
 *  - area: a rectangular panel (a softbox, a skylight) at a position in the
 *    document. Soft light with a broad, flat highlight; shadows sharpen for
 *    elements close to the surface below them and soften for high ones.
 *  - beam: light that leaves an opening and spreads along the page, a wedge
 *    (a lamp shade's mouth, a door left ajar). Shadows run away from the
 *    opening, along the beam. See beam.ts.
 *  - ambient: light from the whole sky. Anything above a surface hides part
 *    of the sky, so the surface just around and under an element darkens:
 *    ambient occlusion, or "contact shadows".
 *
 * Angle convention (directional): `angle` is the direction shadows are cast
 * *toward*, in CSS degrees: 0° = up, 90° = right, clockwise, as in
 * `linear-gradient(135deg, …)`. The default 135° casts shadows toward the
 * bottom-right, i.e. the light comes from the top-left, which is what UIs
 * conventionally assume.
 */

import { parseColor } from "./material.ts";
import type { Slab } from "./slab.ts";

/** Fields every light has. */
interface LightBase {
  /** Darkness of a surface fully shadowed from this light, 0..1. */
  strength: number;
  /**
   * Brightness of the highlights this light puts on element rims and glossy
   * tops, 0..1+ (ambient light makes none).
   */
  intensity: number;
  /** Colour of those highlights, as a CSS hex or rgb() string. Default white. */
  color: string;
  /**
   * Colour temperature in kelvin, as lighting people give it: 1800 a candle,
   * 2700 a household bulb, 4000 a cool-white tube, 5500 midday sun, 6500
   * overcast daylight (white), 10000 blue sky. Sets `color` (it wins over
   * one given too). See kelvinColor.
   */
  temperature?: number;
  /**
   * Haze, 0..1 (default 0): light scattered by the air above the page, so the
   * light itself becomes visible, and elements cut shadow shafts ("god
   * rays") through it. In the light's colour; best on dark pages. See
   * `airLight` in shaders/shadows.wgsl.
   */
  haze?: number;
  /**
   * Dust, 0..1 (default 0), on a hazy light: motes drifting slowly through
   * its beam, lit only where the beam reaches them (they are the haze's own
   * light, gathered into specks). Under reduced motion they stay put. One
   * dust field serves the page: the most of any hazy light's `dust`.
   */
  dust?: number;
  /**
   * Where the dust has drifted to, seconds: set by the animation (and held
   * at 0 under reduced motion). Leave it unset.
   */
  dustPhase?: number;
  /**
   * Glare, 0..1 (default 0): the light itself glows where it hangs, a soft
   * halo brightest at its core, as a lamp or bulb does in a photo or to the
   * eye: nearly white at the core, deeper in colour further out. Positioned lights only (point, cursor, spot, area, tube). See
   * `glareAt` in shaders/shadows.wgsl.
   */
  glare?: number;
  /**
   * How far the glare's halo spreads, CSS px: at this distance it is down to
   * a third (with the default falloff). Default: 40 plus five times its
   * core, whose radius is half the light's `size` (at least 6 px).
   */
  glareSize?: number;
  /**
   * How fast the halo fades past that, 0.5..8 (default 3): it falls with
   * this power of the distance. 1 lingers across the page, 6 stays close.
   */
  glareFalloff?: number;
  /**
   * Warmth, 0..1 (default 0): as this light fades with distance, its colour
   * goes deeper amber, as dim incandescent light does (and as a photo of a
   * lamp-lit room shows it): near-white at the lamp, orange, then red-brown
   * at the pool's edge. Night rooms and glare only. See `warmFade` in
   * shaders/shadows.wgsl.
   */
  warmth?: number;
  /**
   * The colour this light's shadows go toward, as a CSS colour: a full
   * shadow multiplies the page by it (×strength). Black gives plain grey
   * shadows. Default: the theme's (a faint cool navy on light pages, since
   * shade is lit by the blue sky; black on dark ones).
   */
  shadowColor?: string;
  /**
   * Candle-like flicker, 0..1 (default 0): the light's brightness and
   * shadows waver irregularly by up to this share, a few times a second,
   * and a flickering lamp's position trembles by up to 3 px, so its shadows
   * dance. Still under prefers-reduced-motion. See animateLight.
   */
  flicker?: number;
  /**
   * A slow pulse, 0..1 (default 0): the light breathes down by up to this
   * share and back, once per `pulsePeriod`, like a neon sign. Still under
   * prefers-reduced-motion.
   */
  pulse?: number;
  /** The pulse's period, seconds (default 2). */
  pulsePeriod?: number;
  /**
   * A pattern the light casts through (a gobo): window panes, blinds,
   * leaves or water. Not for sky (ambient) lights. WebGPU only. See
   * LightPattern.
   */
  pattern?: LightPattern;
}

/**
 * What a light shines through on its way to the page (roadmap 9.8). The
 * pattern hangs `distance` px above the page, between the light and the
 * page, so it lands where its rays do: a sun throws it along the shadows, a
 * lamp magnifies it, and like any shadow it blurs with distance (by the
 * sun's softness or the lamp's size). Its dark parts are the light's shadow.
 */
export interface LightPattern {
  /**
   * window: panes crossed by the frame's bars. blinds: slats of light.
   * leaves: dappled light through a canopy. water: the moving net of light
   * reflected off water.
   */
  shape: "window" | "blinds" | "leaves" | "water";
  /** One cell, in px on the pattern's sheet: a pane, a slat, a leaf gap, a ripple. Default: window 160, blinds 28, leaves 70, water 90. */
  size?: number;
  /** How far above the page the pattern hangs, px (default 300). Farther: larger offset, softer edges. */
  distance?: number;
  /** Turns the pattern, degrees (default 0). */
  angle?: number;
  /** 0..1 (default 0): leaves sway, water ripples. Still under prefers-reduced-motion. */
  motion?: number;
  /** Where the motion is, seconds × motion; set by animateLight. */
  phase?: number;
}

/** Pattern shapes on the GPU (gobo.x). Must match GOBO_* in shadows.wgsl. */
export const PATTERN_SHAPE = { window: 1, blinds: 2, leaves: 3, water: 4 } as const;
/** Default cell size per pattern, px. */
export const PATTERN_SIZE = { window: 160, blinds: 28, leaves: 70, water: 90 } as const;

/** A light's pattern as the shader's gobo vec4 (see LightShape in common.wgsl). */
export function packPattern(pattern: LightPattern, by = 0): [number, number, number, number] {
  const turn = (((((pattern.angle ?? 0) + by) / 360) % 1) + 1) % 1;
  return [
    PATTERN_SHAPE[pattern.shape] + Math.min(turn, 0.999),
    Math.max(pattern.size ?? PATTERN_SIZE[pattern.shape], 2),
    Math.max(pattern.distance ?? 300, 0),
    pattern.phase ?? 0,
  ];
}

export interface DirectionalLight extends LightBase {
  type: "directional";
  /**
   * Perspective (roadmap 4.7), 0..1, default 0. Above 0 the sun is treated
   * as a light at a finite height over the viewport (viewport height ÷
   * parallax), fixed to the screen: at the viewport's centre its shadows are
   * exactly the sun's, and away from it they fan out. As the page scrolls,
   * an element's shadow turns with its place on screen, a sense of depth.
   * WebGPU only; the CSS fallback keeps the plain sun.
   */
  parallax?: number;
  /** Direction shadows fall toward, CSS degrees (0 = up, clockwise). */
  angle: number;
  /** Height of the sun above the horizon in degrees: 90 = straight overhead (no offset). */
  elevation: number;
  /**
   * Apparent size of the light. The penumbra's Gaussian sigma is
   * `heightGap × softness`, so 0 gives razor-sharp shadows (clamped to a
   * minimum for anti-aliasing) and 1 gives a blur as wide as the gap.
   */
  softness: number;
}

/** Shared by point and cursor lights. */
interface PositionedLight extends LightBase {
  /** Height above the page, CSS px. Must be above the elements it lights. */
  height: number;
  /**
   * The lamp's radius, CSS px: bigger lamps cast softer shadows. Penumbra
   * sigma = size × gap / (height − occluder height), by similar triangles.
   */
  size: number;
  /** Reach, CSS px: the light fades to nothing at this distance. 0 = unlimited. */
  radius: number;
}

/** A light that can hang from an element, and move with it. */
interface HungLight extends PositionedLight {
  /**
   * The element it hangs from: a CSS selector (its first match) or the
   * element. `x` and `y` are then px from the element's middle (default 0),
   * and the light moves with it: a reflow, a resize, a scroll. While the
   * element isn't on the page, the light is out.
   */
  at?: string | Element;
  /** With `at`: measured from the middle of this edge of it instead. */
  from?: Side;
}

export interface PointLight extends HungLight {
  type: "point";
  /** Position in document CSS px (scrolls with the page). */
  x: number;
  y: number;
}

export interface CursorLight extends PositionedLight {
  type: "cursor";
}

/**
 * A long light bar above the top edge of the viewport, as wide as the
 * screen and fixed to it (it doesn't scroll away). Shadows fall straight
 * down and lengthen further down the page; `radius` is how far down the
 * page its light reaches.
 */
export interface OverheadLight extends PositionedLight {
  type: "overhead";
  /** How far above the viewport's top edge the bar is, CSS px (default 0). */
  offset: number;
}

/**
 * Sky light. Geometrically it behaves like a sun straight overhead with a
 * huge apparent size: the shadow sits right under the element (no offset)
 * and its blur grows with the height gap, σ = gap × spread. So low elements
 * get a tight, dark contact line and high ones a wide, faint pool.
 *
 * Why that is a good model: for a large flat element at height h, the
 * fraction of the sky hidden from a point d px outside its edge is
 * ½(1 − d/√(d² + h²)). That is ½ at the edge whatever the height, about
 * 0.15 at d = h, and fades with distance in proportion to h. A blurred
 * rectangle with σ = h gives ½ at the edge and 0.16 at d = σ: a close
 * match, and small elements come out fainter on their own (a small shape
 * blurred wide never reaches ½).
 */
export interface AmbientLight extends LightBase {
  type: "ambient";
  /** Blur per px of height gap (1 ≈ physical sky occlusion). */
  spread: number;
  /**
   * How much the sky brightens raised surfaces, 0..1: higher elements see
   * more of it, so they come out lighter (the way dark UIs show depth, where
   * a shadow on a near-black page has nothing left to darken). Default: the
   * theme's (1 on dark, 0 on light).
   */
  lift?: number;
  /**
   * How much brighter the sky is toward the top of the screen than the
   * bottom, 0..1 (default 0: even), as in a room lit from above. Shadows
   * slide down the screen (SKY_SHIFT px per px of height at 1) and the
   * bottom bevels of raised elements, which face away from the bright part,
   * are shaded.
   */
  gradient?: number;
}

/** A viewport edge. */
export type Side = "top" | "right" | "bottom" | "left";

/**
 * A bar of light along one edge of the viewport, fixed to it: light coming
 * in from the side, like a window beside a desk. A low bar (the default)
 * grazes the page, so shadows stretch far away from that edge and soften as
 * they go; `radius` is how far across the page its light reaches.
 */
export interface EdgeLight extends PositionedLight {
  type: "edge";
  /** Which edge the light comes from. Default "left". */
  side: Side;
  /** How far outside that edge the bar is, CSS px (default 0). */
  offset: number;
}

/**
 * A rectangular panel of light (a softbox or a skylight) facing down onto
 * the page, centred at (x, y) in the document, `height` px up. Each point is
 * lit from the nearest point of the panel, and the panel's size softens the
 * shadows: an element's penumbra is `size × gap / (height − its height)`,
 * so low elements keep crisp shadows and high ones get soft pools.
 */
export interface AreaLight extends HungLight {
  type: "area";
  /** Panel centre, document CSS px. */
  x: number;
  y: number;
  /** Panel size, CSS px: `width` along its angle, `depth` across. */
  width: number;
  depth: number;
  /** Rotation, CSS degrees clockwise (0: width runs left to right). */
  angle: number;
}

/**
 * A spotlight: a lamp at (x, y), `height` px up, aimed at a point on the
 * page, lighting only a cone around that aim. Outside the cone the page is
 * in its shadow, so it throws a pool of light; the pool's edge softens over
 * the outer `feather` share of the cone's angle. A small `size` (the
 * default) keeps shadows inside the pool hard.
 */
export interface SpotLight extends HungLight {
  type: "spot";
  /** Lamp position, document CSS px. */
  x: number;
  y: number;
  /**
   * Where on the page it points, document CSS px, or `"cursor"` to follow
   * the pointer (a follow-spot; until the pointer first moves it points
   * straight down, and it stays where the pointer left). Default: straight
   * below the lamp. Or the middle of an element: a CSS selector, or the
   * element; the light turns with it when it moves.
   */
  target?: { x: number; y: number } | "cursor" | (string & {}) | Element;
  /** The cone's half-angle, degrees (1–89). */
  cone: number;
  /** Share of the cone's angle over which its edge fades, 0..1. */
  feather: number;
}

/**
 * A tube of light along a segment of the document, from (x1, y1) to
 * (x2, y2), `height` px up: a neon sign or an LED strip. Each point is lit
 * from the nearest point of the tube (shadows fall straight away from it),
 * and its light fades over `radius` from there. Coloured by default.
 */
export interface TubeLight extends HungLight {
  type: "tube";
  /** Ends of the tube, document CSS px. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** What a beam's light is cut to; see BeamLight. */
export type BeamShape = "cone" | "straight" | "fan" | "ray" | "half" | "ring" | "rect";

/**
 * Light that leaves an opening and spreads along the page: bright at the
 * opening, fading with distance, its edges sharp near it and softer further
 * away. Unlike a `spot`, which shines down onto the page from a point and
 * draws an oval pool, a beam runs across it, so elements in it cast their
 * shadows away from the opening. Nothing behind the opening is lit.
 * `radius` is how far it reaches; the maths is in beam.ts.
 *
 * `shape` cuts the light to something else, with the same settings. The
 * first four differ only in their defaults: `cone`, `straight` (no spread),
 * `fan` (wide) and `ray` (narrow). `half` is a half circle with its flat
 * side on the opening. `ring` and `rect` (rounded) are lit from above their
 * middle, at (x, y), and so is an `outline` of your own; elements in them
 * cast shadows away from there, and they are evenly bright unless given a
 * `radius`.
 */
export interface BeamLight extends HungLight {
  type: "beam";
  /** Default "cone". */
  shape?: BeamShape;
  /**
   * A shape of your own (it wins over `shape`): an SVG path, of which the
   * first closed shape is used, or a list of points. Drawn as if the light
   * went down (angle 180), centred on (x, y), and scaled to `opening` px
   * wide if that is set.
   */
  outline?: string | readonly (readonly [number, number])[];
  /** Size along the light, CSS px, of a half circle (default half its opening), ring or rectangle (default its opening). */
  length?: number;
  /** A ring's thickness, CSS px (default an eighth of its opening). */
  thickness?: number;
  /** A rectangle's corner radius, CSS px (default 16). */
  corner?: number;
  /** The middle of the opening, or of the shape, document CSS px. */
  x: number;
  y: number;
  /** Where the light goes, CSS degrees (0 = up, 90 = right, 180 = down). */
  angle: number;
  /**
   * An element to point at, instead of an `angle`: a CSS selector, or the
   * element. The light turns with it when it moves.
   */
  target?: string | Element;
  /** The opening's width, or the shape's, CSS px. */
  opening: number;
  /** How far the light spreads: the angle between its two edges, degrees (0–170; 0 = a straight beam). */
  spread: number;
  /** How soft its edges get with distance, 0..1. */
  feather: number;
}

export type Light =
  | BeamLight
  | AreaLight
  | TubeLight
  | SpotLight
  | DirectionalLight
  | PointLight
  | CursorLight
  | OverheadLight
  | EdgeLight
  | AmbientLight;

/** A light as accepted by the API: `type` plus any fields to override. */
export type LightInput =
  | (Partial<DirectionalLight> & { type?: "directional" })
  | (Partial<PointLight> & { type: "point" })
  | (Partial<CursorLight> & { type: "cursor" })
  | (Partial<OverheadLight> & { type: "overhead" })
  | (Partial<EdgeLight> & { type: "edge" })
  | (Partial<AreaLight> & { type: "area" })
  | (Partial<SpotLight> & { type: "spot" })
  | (Partial<TubeLight> & { type: "tube" })
  | (Partial<BeamLight> & { type: "beam" })
  | (Partial<AmbientLight> & { type: "ambient" });

export const DEFAULT_LIGHT: DirectionalLight = {
  type: "directional",
  angle: 135,
  elevation: 40,
  softness: 0.6,
  strength: 0.4,
  intensity: 0.8,
  color: "#ffffff",
};

export const DEFAULT_POINT_LIGHT: PointLight = {
  type: "point",
  x: 0,
  y: 0,
  height: 400,
  size: 160,
  radius: 0,
  strength: 0.4,
  intensity: 1,
  color: "#ffffff",
};

export const DEFAULT_CURSOR_LIGHT: CursorLight = {
  type: "cursor",
  height: 300,
  size: 100,
  radius: 500,
  strength: 0.25,
  intensity: 0.9,
  color: "#ffffff",
};

export const DEFAULT_OVERHEAD_LIGHT: OverheadLight = {
  type: "overhead",
  offset: 0,
  height: 500,
  size: 120,
  radius: 1400,
  strength: 0.45,
  intensity: 0.8,
  color: "#ffffff",
};

export const DEFAULT_EDGE_LIGHT: EdgeLight = {
  type: "edge",
  side: "left",
  offset: 0,
  height: 160,
  size: 120,
  radius: 1600,
  strength: 0.5,
  intensity: 0.9,
  color: "#ffffff",
};

export const DEFAULT_AREA_LIGHT: AreaLight = {
  type: "area",
  x: 0,
  y: 0,
  width: 320,
  depth: 160,
  angle: 0,
  height: 300,
  size: 0, // 0: from the panel, (width + depth) / 4
  radius: 0,
  strength: 0.45,
  intensity: 0.9,
  color: "#ffffff",
};

export const DEFAULT_SPOT_LIGHT: SpotLight = {
  type: "spot",
  x: 0,
  y: 0,
  height: 400,
  size: 6,
  radius: 0,
  cone: 25,
  feather: 0.3,
  strength: 0.5,
  intensity: 1,
  color: "#ffffff",
};

export const DEFAULT_TUBE_LIGHT: TubeLight = {
  type: "tube",
  x1: 0,
  y1: 0,
  x2: 200,
  y2: 0,
  height: 120,
  size: 8,
  radius: 600,
  strength: 0.5,
  intensity: 1,
  color: "#ff4fd8",
};

export const DEFAULT_BEAM_LIGHT: BeamLight = {
  type: "beam",
  x: 0,
  y: 0,
  angle: 180,
  opening: 120,
  spread: 50,
  feather: 0.3,
  height: 120,
  size: 12,
  radius: 700,
  strength: 0.35,
  intensity: 1,
  color: "#ffffff",
};

// Shapes lit from above: from higher up, and even up to their outline.
const FROM_ABOVE = { opening: 320, spread: 0, radius: 0, height: 400, size: 6 };
/** What a beam's shape changes in its defaults. */
const BEAM_SHAPES: Record<string, Partial<BeamLight>> = {
  straight: { spread: 0 },
  fan: { opening: 40, spread: 130 },
  ray: { opening: 14, spread: 3 },
  half: { opening: 320, spread: 0, radius: 0 },
  ring: FROM_ABOVE,
  rect: { ...FROM_ABOVE, length: 200 },
  outline: { ...FROM_ABOVE, opening: 0 },
};

export const DEFAULT_AMBIENT_LIGHT: AmbientLight = {
  type: "ambient",
  spread: 1,
  strength: 0.25,
  intensity: 0,
  color: "#ffffff",
};

/** Fill in a light's missing fields from its type's defaults. */
export function resolveLight(input: LightInput): Light {
  const light = resolveFields(input);
  if (light.temperature !== undefined) light.color = kelvinColor(light.temperature);
  return light;
}

/**
 * The colour of a black body at `kelvin` (1000–40 000 K), as sRGB hex with
 * its brightest channel full: Tanner Helland's fit to the CIE 1964 colour
 * matching data, which is within a few levels per channel of the exact
 * Planckian locus over the range lights use. 6600 K and above have blue
 * full and red falling; below, red is full and blue falls to none at
 * 1900 K.
 */
export function kelvinColor(kelvin: number): string {
  const t = Math.min(Math.max(kelvin, 1000), 40000) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(Math.max(v, 0), 255))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const DEFAULTS: Record<Light["type"], Light> = {
  directional: DEFAULT_LIGHT,
  point: DEFAULT_POINT_LIGHT,
  cursor: DEFAULT_CURSOR_LIGHT,
  overhead: DEFAULT_OVERHEAD_LIGHT,
  edge: DEFAULT_EDGE_LIGHT,
  area: DEFAULT_AREA_LIGHT,
  spot: DEFAULT_SPOT_LIGHT,
  tube: DEFAULT_TUBE_LIGHT,
  beam: DEFAULT_BEAM_LIGHT,
  ambient: DEFAULT_AMBIENT_LIGHT,
};

function resolveFields(input: LightInput): Light {
  // An unknown (or missing) type is a sun.
  const base = DEFAULTS[input.type ?? "directional"] ?? DEFAULT_LIGHT;
  const beam = input as Partial<BeamLight>;
  const shape = base.type === "beam" && BEAM_SHAPES[beam.outline ? "outline" : (beam.shape ?? "")];
  return { ...base, ...shape, ...input, type: base.type } as Light;
}

/**
 * Half the length of a bar light that spans the viewport (overhead and edge
 * lights): far longer than any screen, so its ends are never seen.
 */
export const BAR_HALF_LENGTH = 1e5;

/**
 * A positioned light's shape: centred at `c`, `along` = its direction × half
 * length, `halfWidth` across that. A point is along = (0, 0); a bar has
 * halfWidth 0; a panel has both.
 */
export interface LightShape {
  c: readonly [number, number];
  along: readonly [number, number];
  halfWidth: number;
}

/** The most lights a scene can have (the GPU light array's size). */
export const MAX_LIGHTS = 8;

/**
 * How far a shadow moves sideways per unit of height gap, as a screen-space
 * vector (CSS px per px of height; screen y points down).
 *
 * Light arriving at elevation e drops by Δz while travelling Δz / tan(e)
 * sideways, so a slab Δz above a surface lands Δz · cot(e) away, along the
 * light's direction.
 */
export function shadowStep(light: DirectionalLight): [number, number] {
  const angle = (light.angle * Math.PI) / 180;
  // Clamp: at 0° elevation the shadow would be infinitely long.
  const elevation = (Math.min(Math.max(light.elevation, 1), 90) * Math.PI) / 180;
  const cot = Math.cos(elevation) / Math.sin(elevation);
  // CSS angle → screen vector: 0° = (0, -1) up, 90° = (1, 0) right.
  return [Math.sin(angle) * cot, -Math.cos(angle) * cot];
}

/**
 * A point light can't make a shadow more than this many times larger than
 * its occluder. Without a cap, a lamp barely above an element would throw a
 * near-infinite shadow (and put that element in every tile's list).
 */
export const MAX_SHADOW_SCALE = 8;

/**
 * How much of a positioned light reaches a point `distance` px from its
 * footprint: 1 at the light, fading smoothly to 0 at `radius` (0 = never
 * fades). The (1 − d²/r²)² window is the usual game-engine choice: it has a
 * soft shoulder and reaches exactly 0, so there's no visible cut-off ring.
 */
export function falloff(distance: number, radius: number): number {
  if (radius <= 0) return 1;
  const t = Math.min(Math.max(1 - (distance * distance) / (radius * radius), 0), 1);
  return t * t;
}

/**
 * Night (roadmap 9.2): how brightly a small lamp `height` px above a surface
 * lights a point `distance` px away along it, relative to the point right
 * under it. Irradiance is cos θ / r² = h / (h² + d²)^{3/2}, so relative to
 * d = 0 it is (1 + d²/h²)^{−3/2}: half at d ≈ 0.77 h, then fading as 1/d³.
 * Mirrors nightPool() in shadows.wgsl.
 */
export function nightPool(distance: number, height: number): number {
  const h = Math.max(height, 1);
  const q = 1 + (distance * distance) / (h * h);
  return 1 / (q * Math.sqrt(q));
}

/**
 * Warm falloff (roadmap 9.5): a light's colour where `e` (0..1) of its full
 * light arrives, for warmth `warmth`: each channel × (1, 0.6, 0.25)^(w·(1−e)),
 * so it deepens toward amber as it fades. Mirrors warmFade() in
 * shadows.wgsl.
 */
export function warmFade(
  color: readonly [number, number, number],
  warmth: number,
  e: number,
): [number, number, number] {
  const t = warmth * (1 - Math.min(Math.max(e, 0), 1));
  return [color[0], color[1] * 0.6 ** t, color[2] * 0.25 ** t];
}

/**
 * GPU layout of one light, mirroring `struct Light` in common.wgsl:
 *
 *   geom    directional: xy = shadowStep, z = sin(elevation) (the shader
 *           rebuilds the unit vector toward the sun from these two).
 *           point/cursor: xy = position, z = height, w = 1 if xy is in
 *           viewport px (cursor; the shader adds scroll) else 0, plus
 *           2 × (glare + 1001 × warmth), each in thousandths
 *           (lightViewport, lightGlare and lightWarmth decode it).
 *   params  x = kind (LIGHT_KIND), y = strength,
 *           z = softness (directional), spread (ambient) or size
 *           (positioned), w = radius (0 = unlimited).
 *   color   rgb + intensity, for highlights.
 *   extra   x = haze (0..1), yzw = shadow colour (0..1 RGB; black if unset).
 *
 * Positioned lights' shapes go in a second array (`lightShapes` in
 * common.wgsl), LIGHT_SHAPE_FLOATS per light, four vec4s:
 *   bar     xy = direction × half length, z = half width (all 0 for a
 *           point light; see lightPoint), w = a spotlight's cos(inner), or
 *           for an element light −(its slab index + 1).
 *   spot    xyz = a spotlight's unit axis, w = cos(outer half-angle); all
 *           0 for other lights (no cone).
 *           A beam (BeamLight) uses both, see packBeam in beam.ts; its
 *           spot.z is above 0 (a spotlight's isn't: it points down), and
 *           its params.w stays 0, since it has its own way of fading.
 *   gobo    the light's pattern (packPattern); all 0 for none.
 *   glow    x = its glare's core radius, y = its halo's size, z = half the
 *           power it falls off with; all 0 without glare.
 */
export const LIGHT_FLOATS = 16;
export const LIGHT_SHAPE_FLOATS = 16;

/** Light kinds on the GPU (params.x). Must match KIND_* in common.wgsl. */
export const LIGHT_KIND = { directional: 0, positioned: 1, ambient: 2 } as const;

/**
 * An area light's panel as a light shape: `along` = its width direction ×
 * half its width, half its depth across. A zero width is nudged to 0.01 px,
 * so the shape still has a direction for its depth.
 */
export function areaShape(light: AreaLight): LightShape {
  const a = (light.angle * Math.PI) / 180;
  const half = Math.max(light.width, 0.02) / 2;
  return {
    c: [light.x, light.y],
    along: [Math.cos(a) * half, Math.sin(a) * half],
    halfWidth: Math.max(light.depth, 0) / 2,
  };
}

/**
 * A tube light as a light shape: centred between its ends, `along` = half
 * the segment. A zero-length tube is nudged to 0.01 px, so it stays a bar
 * (and the pass still treats it as shaped).
 */
export function tubeShape(light: TubeLight): LightShape {
  const dx = (light.x2 - light.x1) / 2;
  const dy = (light.y2 - light.y1) / 2;
  return {
    c: [(light.x1 + light.x2) / 2, (light.y1 + light.y2) / 2],
    along: dx === 0 && dy === 0 ? [0.01, 0] : [dx, dy],
    halfWidth: 0,
  };
}

/**
 * An area light's penumbra size (the `size` of a lamp): its own `size` if
 * set, else the panel's mean half-extent, (width + depth) / 4.
 */
export function areaSize(light: AreaLight): number {
  return light.size > 0 ? light.size : (Math.max(light.width, 0) + Math.max(light.depth, 0)) / 4;
}

/**
 * A spotlight's cone on the GPU: `axis`, the unit vector from the lamp to
 * its target (z is height, so it points down), and the cosines of the
 * cone's outer half-angle and of where its feather starts.
 */
export function spotCone(light: SpotLight): {
  axis: [number, number, number];
  cosOuter: number;
  cosInner: number;
} {
  const t = aimOf(light);
  const h = Math.max(light.height, 1);
  const d = [t.x - light.x, t.y - light.y, -h];
  const len = Math.hypot(d[0] ?? 0, d[1] ?? 0, h);
  const cone = (Math.min(Math.max(light.cone, 1), 89) * Math.PI) / 180;
  const feather = Math.min(Math.max(light.feather, 0), 1);
  return {
    axis: [(d[0] ?? 0) / len, (d[1] ?? 0) / len, -h / len],
    cosOuter: Math.cos(cone),
    // A tiny feather even at 0, so the pool's edge is anti-aliased.
    cosInner: Math.cos(cone * Math.max(1 - feather, 0) * 0.999),
  };
}

const isPoint = (t: unknown): t is { x: number; y: number } =>
  typeof (t as { x?: unknown } | undefined)?.x === "number"; // (an SVG element has an x, not a number)
/** The point on the page a spotlight aims at: its target, or straight below it. */
export const aimOf = (l: SpotLight): { x: number; y: number } =>
  isPoint(l.target) ? l.target : { x: l.x, y: l.y };

/** Whether a light hangs from an element or points at one (hang.ts places it). */
export function isHung(light: Light): boolean {
  const { at, target } = light as SpotLight;
  return at !== undefined || (!!target && target !== "cursor" && !isPoint(target));
}

/** Whether a light is a follow-spot (a spotlight aimed at the cursor). */
export function followsCursor(light: Light): light is SpotLight {
  return light.type === "spot" && light.target === "cursor";
}

/**
 * Follow-spots aimed at `at` (document CSS px): each one's `"cursor"`
 * target becomes that point. With no point yet they point straight down.
 * Other lights pass through unchanged.
 */
export function aimAtCursor(lights: Light[], at: { x: number; y: number } | null): Light[] {
  if (!lights.some(followsCursor)) return lights;
  return lights.map((l) =>
    followsCursor(l) ? { ...l, target: at ? { ...at } : { x: l.x, y: l.y } } : l,
  );
}

/**
 * How much of a spotlight reaches point (x, y) at height z: 1 inside the
 * cone, 0 outside, smoothstep across the feather. CPU reference for
 * spotCone() in shaders/shadows.wgsl.
 */
export function spotReach(light: SpotLight, x: number, y: number, z = 0): number {
  const { axis, cosOuter, cosInner } = spotCone(light);
  const d = [x - light.x, y - light.y, z - Math.max(light.height, 1)];
  const len = Math.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0) || 1;
  const c = ((d[0] ?? 0) * axis[0] + (d[1] ?? 0) * axis[1] + (d[2] ?? 0) * axis[2]) / len;
  const t = Math.min(Math.max((c - cosOuter) / (cosInner - cosOuter), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * An element that is a light (`data-light`, Slab.light): a panel of light
 * over its own box, at its own height. Each neighbour is lit from the
 * nearest point of the element, ELEMENT_LIGHT_LIFT above its top, so
 * neighbours as high as it (or up to the lift higher) cast shadows away from
 * it; the element itself is left out of its own light's shadows (see
 * packLights' `elements`). Its light reaches ELEMENT_LIGHT_REACH past its
 * size.
 */
export function elementLight(s: Slab): AreaLight {
  const [r, g, b] = s.light ?? [1, 1, 1];
  const hex = (v: number) =>
    Math.round(Math.min(Math.max(v, 0), 1) * 255)
      .toString(16)
      .padStart(2, "0");
  // A backlight hangs halfway under the element: the page around its edges
  // is lit from just inside them, at a grazing angle, and falls off within
  // its reach; its top faces away and gets none. Its panel is the element's
  // box shrunk by the corner radius, with the radius added to the reach:
  // distance to that inner box, less the radius, is distance to the
  // rounded outline, so a round element gets a round halo.
  const corner = s.lightBehind ? Math.min(Math.max(s.radius, 0), s.width / 2, s.height / 2) : 0;
  return {
    ...DEFAULT_AREA_LIGHT,
    x: s.x + s.width / 2,
    y: s.y + s.height / 2,
    width: Math.max(s.width - 2 * corner, 1),
    depth: Math.max(s.height - 2 * corner, 1),
    angle: ((s.rotation ?? 0) * 180) / Math.PI,
    height: s.lightBehind ? Math.max(s.z * BACKLIGHT_HEIGHT, 1) : s.z + ELEMENT_LIGHT_LIFT,
    radius: s.lightBehind
      ? BACKLIGHT_REACH + (s.width + s.height) / 4 + corner
      : ELEMENT_LIGHT_REACH + s.width + s.height,
    strength: 0.5,
    // Hidden, a backlight shows only as its halo, so it is brighter.
    intensity: s.lightBehind ? BACKLIGHT_INTENSITY : 1.2,
    color: `#${hex(r)}${hex(g)}${hex(b)}`,
    ...glareOf(s.lightGlare),
    ...(s.lightWarmth ? { warmth: s.lightWarmth } : {}),
  };
}

/** An element light's glare: its strength, or that with its halo's size and falloff. */
function glareOf(glare: Slab["lightGlare"]): Partial<AreaLight> {
  const [strength, size, falloff] = typeof glare === "object" ? glare : [glare];
  return {
    ...(strength && { glare: strength }),
    ...(size && { glareSize: size }),
    ...(falloff && { glareFalloff: falloff }),
  };
}

/** How far past its own size an element light reaches, CSS px. */
export const ELEMENT_LIGHT_REACH = 200;
/** A backlight's brightness (an element light's is 1.2). */
export const BACKLIGHT_INTENSITY = 2;
/** A backlight's height, as a share of its element's (data-backlight). */
export const BACKLIGHT_HEIGHT = 0.5;
/**
 * How far past its edge a backlight reaches, CSS px, plus a quarter of its
 * element's width + height: a halo hugging the edge (falloff is measured
 * from the light's nearest point, its edge), wider for larger elements.
 */
export const BACKLIGHT_REACH = 60;
/** How far above an element's top its light is, CSS px. */
export const ELEMENT_LIGHT_LIFT = 40;

/** Px a sky shadow slides down per px of height, at gradient 1. */
export const SKY_SHIFT = 0.3;

/** How far down the screen a sky's shadows slide per px of height. */
export function skyShift(light: AmbientLight): number {
  return SKY_SHIFT * Math.min(Math.max(light.gradient ?? 0, 0), 1);
}

/** How strongly a coloured sky tints the shadows it fills (see skyShadow). */
export const SKY_SHADE = 0.8;

/**
 * The colour shadows take from a coloured sky, or null when the sky is
 * white (or there is none). Outdoors a shadow is lit by the sky alone, so
 * it takes the sky's colour while the sunlit ground takes the sun's: warm
 * light, cool shade. The sky lights' colours are averaged by strength; the
 * shadow colour is that average's chroma above its weakest channel
 * (×SKY_SHADE), so a pale sky tints faintly and a deep one strongly, and
 * the shadow darkens least in the sky's own hue. A light's own
 * `shadowColor` still wins.
 */
export function skyShadow(lights: readonly Light[]): string | null {
  const sum = [0, 0, 0];
  let total = 0;
  for (const l of lights) {
    if (l.type !== "ambient" || l.strength <= 0) continue;
    const c = parseColor(l.color) ?? [1, 1, 1];
    const peak = Math.max(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0, 1e-4);
    for (let i = 0; i < 3; i++) sum[i] = (sum[i] ?? 0) + ((c[i] ?? 0) / peak) * l.strength;
    total += l.strength;
  }
  if (total <= 0) return null;
  const avg = sum.map((v) => v / total);
  const low = Math.min(...avg);
  if (1 - low < 0.02) return null;
  const hex = avg
    .map((v) =>
      Math.round(SKY_SHADE * (v - low) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("");
  return `#${hex}`;
}

/** Whether a light flickers or pulses (then the scene animates it). */
export function isAnimated(light: Light): boolean {
  return (
    (light.flicker ?? 0) > 0 ||
    (light.pulse ?? 0) > 0 ||
    (light.pattern?.motion ?? 0) > 0 ||
    (hasDust(light) && light.dustPhase === undefined)
  );
}

/** Whether a light has dust in its beam (dust needs haze to be seen). */
export function hasDust(light: Light): boolean {
  return (light.dust ?? 0) > 0 && (light.haze ?? 0) > 0 && light.type !== "ambient";
}

/**
 * The page's dust field: the most `dust` of any hazy light (0..1), and how
 * far it has drifted (that light's `dustPhase`, seconds).
 */
export function beamDust(lights: readonly Light[]): { dust: number; time: number } {
  let dust = 0;
  let time = 0;
  for (const l of lights) {
    const d = Math.min(l.dust ?? 0, 1);
    if (hasDust(l) && d > dust) {
      dust = d;
      time = l.dustPhase ?? 0;
    }
  }
  return { dust, time };
}

/** Whether packing this light needs the viewport's size (right or bottom edge). */
export function needsViewport(light: Light): boolean {
  return light.type === "edge" && (light.side === "right" || light.side === "bottom");
}

/**
 * A bar along a viewport edge, `offset` outside it: its centre (viewport
 * px) and its half-length vector. Right and bottom edges need the
 * viewport's size; null without it.
 */
export function edgeBar(
  side: Side,
  offset: number,
  viewport: { width: number; height: number } | null,
): { c: [number, number]; along: [number, number] } | null {
  const o = Math.max(offset, 0);
  const out = o > 0 ? -o : 0; // (not −0)
  switch (side) {
    case "top":
      return { c: [0, out], along: [BAR_HALF_LENGTH, 0] };
    case "left":
      return { c: [out, 0], along: [0, BAR_HALF_LENGTH] };
    case "right":
      return viewport ? { c: [viewport.width + o, 0], along: [0, BAR_HALF_LENGTH] } : null;
    default:
      return viewport ? { c: [0, viewport.height + o], along: [BAR_HALF_LENGTH, 0] } : null;
  }
}

/** beam.ts's packBeam, loaded with the beams' shader. */
export type PackBeam = (
  light: BeamLight,
  index: number,
  shapes: Float32Array,
  used: number,
) => number;

/**
 * Pack lights into `out` (resized as needed). Cursor lights use `pointer`
 * (viewport CSS px); with no pointer position yet, they're left out. Edge
 * lights on the right or bottom need `viewport` (CSS px) and are left out
 * without it. `elements` marks element lights (data-light): the index of
 * the slab each comes from, and whether it is position: fixed (then it is
 * placed in viewport px). Returns the arrays and the number of
 * lights packed.
 */
export function packLights(
  lights: readonly Light[],
  pointer: { x: number; y: number } | null,
  out: Float32Array<ArrayBuffer> = new Float32Array(MAX_LIGHTS * LIGHT_FLOATS),
  shapes: Float32Array<ArrayBuffer> = new Float32Array(MAX_LIGHTS * LIGHT_SHAPE_FLOATS),
  viewport: { width: number; height: number } | null = null,
  elements: ReadonlyMap<Light, { slab: number; fixed: boolean }> | null = null,
  packBeam: PackBeam | null = null,
): {
  data: Float32Array<ArrayBuffer>;
  shapes: Float32Array<ArrayBuffer>;
  count: number;
  /** Lights left out because MAX_LIGHTS were already packed. */
  dropped: number;
} {
  out.fill(0);
  shapes.fill(0);
  let n = 0;
  let points = 0; // of beams' outlines, so far
  // Lights looked at: when the array fills, the rest are dropped.
  let seen = 0;
  for (const light of lights) {
    if (n >= MAX_LIGHTS) break;
    seen++;
    const o = n * LIGHT_FLOATS;
    const strength = Math.min(Math.max(light.strength, 0), 1);
    if (light.type === "directional" && (light.parallax ?? 0) > 0 && viewport) {
      // A sun with perspective: a lamp fixed to the viewport (viewport px,
      // geom.w = 1) at height H, placed so that at the viewport's centre
      // its shadows match the sun's (offset ≈ (c − lamp)·dz/H = step·dz) and
      // its penumbra too (σ ≈ size·dz/H = softness·dz).
      const h = viewport.height / Math.min(Math.max(light.parallax ?? 0, 0.01), 1);
      const [sx, sy] = shadowStep(light);
      out.set(
        [
          viewport.width / 2 - sx * h,
          viewport.height / 2 - sy * h,
          h,
          1,
          // + 0.25: a sun, though packed as a lamp: no day pool (shadows.wgsl).
          LIGHT_KIND.positioned + 0.25,
          strength,
          Math.max(light.softness, 0) * h,
          0,
        ],
        o,
      );
    } else if (light.type === "directional") {
      const [sx, sy] = shadowStep(light);
      const sinE = Math.sin((Math.min(Math.max(light.elevation, 1), 90) * Math.PI) / 180);
      out.set(
        [sx, sy, sinE, 0, LIGHT_KIND.directional, strength, Math.max(light.softness, 0), 0],
        o,
      );
    } else if (light.type === "ambient") {
      const lift = Math.min(Math.max(light.lift ?? 0, 0), 1);
      // geom.y: the gradient's slide down the screen (castShadow treats it
      // like a sun's shadowStep).
      out.set(
        [0, skyShift(light), 0, lift, LIGHT_KIND.ambient, strength, Math.max(light.spread, 0), 0],
        o,
      );
    } else if (light.type === "overhead" || light.type === "edge") {
      // A bar along a viewport edge (overhead: the top), fixed to the
      // viewport, `offset` outside it.
      const bar = edgeBar(light.type === "overhead" ? "top" : light.side, light.offset, viewport);
      if (!bar) continue;
      out.set(
        [
          bar.c[0],
          bar.c[1],
          Math.max(light.height, 1),
          1,
          LIGHT_KIND.positioned,
          strength,
          Math.max(light.size, 0),
          Math.max(light.radius, 0),
        ],
        o,
      );
      shapes.set([bar.along[0], bar.along[1], 0, 0], n * LIGHT_SHAPE_FLOATS);
    } else if (light.type === "area" || light.type === "tube") {
      const shape = light.type === "area" ? areaShape(light) : tubeShape(light);
      out.set(
        [
          shape.c[0],
          shape.c[1],
          Math.max(light.height, 1),
          0,
          LIGHT_KIND.positioned,
          strength,
          light.type === "area" ? areaSize(light) : Math.max(light.size, 0),
          Math.max(light.radius, 0),
        ],
        o,
      );
      shapes.set([shape.along[0], shape.along[1], shape.halfWidth, 0], n * LIGHT_SHAPE_FLOATS);
    } else if (light.type === "beam") {
      // (Not loaded yet, or an outline without an area: not drawn.)
      const next = packBeam ? packBeam(light, n, shapes, points) : -1;
      if (next < 0) continue;
      points = next;
      out.set(
        [
          light.x,
          light.y,
          Math.max(light.height, 1),
          0,
          LIGHT_KIND.positioned,
          strength,
          Math.max(light.size, 0),
          0,
        ],
        o,
      );
    } else if (light.type === "spot") {
      const { axis, cosOuter, cosInner } = spotCone(light);
      out.set(
        [
          light.x,
          light.y,
          Math.max(light.height, 1),
          0,
          LIGHT_KIND.positioned,
          strength,
          Math.max(light.size, 0),
          Math.max(light.radius, 0),
        ],
        o,
      );
      const so = n * LIGHT_SHAPE_FLOATS;
      shapes[so + 3] = cosInner;
      shapes.set([...axis, cosOuter], so + 4);
    } else {
      const pos = light.type === "point" ? { x: light.x, y: light.y } : pointer;
      if (!pos) continue;
      const viewport = light.type === "cursor" ? 1 : 0;
      out.set(
        [
          pos.x,
          pos.y,
          Math.max(light.height, 1),
          viewport,
          LIGHT_KIND.positioned,
          strength,
          Math.max(light.size, 0),
          Math.max(light.radius, 0),
        ],
        o,
      );
    }
    const element = elements?.get(light);
    if (element) {
      // A position: fixed element's light is in viewport px (the shader adds
      // the scroll, as for a cursor light). Its slab is stored negated in the
      // bar's spare w, so that slab doesn't shadow its own light.
      if (element.fixed) out[o + 3] = 1;
      shapes[n * LIGHT_SHAPE_FLOATS + 3] = -(element.slab + 1);
    }
    if (light.type !== "directional" && light.type !== "ambient") {
      const glare = Math.round(Math.min(Math.max(light.glare ?? 0, 0), 1) * 1000);
      const warmth = Math.round(Math.min(Math.max(light.warmth ?? 0, 0), 1) * 1000);
      out[o + 3] = (out[o + 3] ?? 0) + 2 * (glare + 1001 * warmth);
      if (glare) {
        // An element glows from its outline, so its core is a thin rim.
        const core = element ? 8 : Math.max((out[o + 6] ?? 0) / 2, 6);
        const falloff = Math.min(Math.max(light.glareFalloff ?? 3, 0.5), 8);
        shapes.set(
          [core, Math.max(light.glareSize ?? 40 + 5 * core, 1), falloff / 2],
          n * LIGHT_SHAPE_FLOATS + 12,
        );
      }
    }
    out.set([...(parseColor(light.color) ?? [1, 1, 1]), Math.max(light.intensity, 0)], o + 8);
    out[o + 12] = Math.min(Math.max(light.haze ?? 0, 0), 1);
    if (light.pattern && light.type !== "ambient") {
      // Across a beam, a pattern turns with it (as drawn, the light goes down).
      const by = light.type === "beam" ? light.angle - 180 : 0;
      shapes.set(packPattern(light.pattern, by), n * LIGHT_SHAPE_FLOATS + 8);
    }
    out.set(parseColor(light.shadowColor) ?? [0, 0, 0], o + 13);
    n++;
  }
  return { data: out, shapes, count: n, dropped: lights.length - seen };
}
