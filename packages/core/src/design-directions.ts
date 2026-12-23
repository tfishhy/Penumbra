/**
 * Lighting directions: whole ideas for how a page is lit, for a person or an
 * AI agent choosing a look. A preset is a rig; a direction starts from a
 * *motive*, the thing in the world the light comes from (a window, a candle,
 * a pool), because light with a source reads as a place and light without
 * one reads as an effect. Each says what the page should be, what its
 * elements are made of, and what would spoil it, and composes scene options
 * around the page's own hero element, so the light lands on what matters.
 *
 * Plain data and arithmetic: no DOM and no GPU, so it runs in Node too.
 */
import { withAccent } from "./design-accent.ts";
import type { LightInput } from "./light.ts";
import type { SceneOptions } from "./scene.ts";

/** The scene options a direction or a move works on: all plain JSON. */
export type DesignOptions = Pick<
  SceneOptions,
  "theme" | "lights" | "night" | "floor" | "bounce" | "grounded"
>;

export interface DesignRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The page a direction is composed for, in document CSS px. */
export interface DesignFrame {
  width: number;
  height: number;
  /** The one element the page is about. Default: a block in the upper middle. */
  hero?: DesignRect;
  /**
   * A colour of your own, "#rrggbb" or rgb(). Light whose colour is a choice
   * takes its hue (a street sign, a spotlight's gel, the halo behind the
   * hero), as bright as it was; elsewhere it only tints the fill, since a
   * window stays daylight.
   */
  accent?: string;
}

export interface Direction {
  id: string;
  name: string;
  /** Where the light comes from. One sentence. */
  motive: string;
  /** The kind of page it suits. */
  suits: string;
  /** The page it needs: "dark" directions look wrong on a white page. */
  page: "light" | "dark";
  /** data-* attributes by role: what the lit elements are and how high. */
  elements: Record<string, Record<string, string>>;
  /** What would spoil it. */
  avoid: string;
  /**
   * The lights (by index) whose colour is somebody's choice, a sign's or a
   * stage lamp's: these take DesignFrame.accent, and so do the colours in
   * `elements`. Empty: only those.
   */
  chosen?: readonly number[];
  compose(frame: DesignFrame): DesignOptions;
}

const heroOf = (f: DesignFrame): DesignRect =>
  f.hero ?? { x: f.width * 0.25, y: f.height * 0.25, width: f.width * 0.5, height: f.height * 0.4 };

/** The hero's centre, and the page's diagonal (a reach that covers it). */
const measure = (f: DesignFrame) => {
  const h = heroOf(f);
  return {
    h,
    cx: Math.round(h.x + h.width / 2),
    cy: Math.round(h.y + h.height / 2),
    diagonal: Math.round(Math.hypot(f.width, f.height)),
  };
};

const sky = (strength: number, more: Omit<LightInput & { type: "ambient" }, "type"> = {}) =>
  ({ type: "ambient", strength, ...more }) satisfies LightInput;

export const DIRECTIONS: readonly Direction[] = [
  {
    id: "morning-window",
    name: "Morning window",
    motive: "Low sun through a paned window lays bright squares across the page.",
    suits: "Editorial, portfolios, bookings, anything calm that has room to breathe.",
    page: "light",
    elements: {
      hero: { "data-depth": "14", "data-material": "paper" },
      card: { "data-depth": "6", "data-material": "paper" },
      button: { "data-depth": "4", "data-depth-hover": "10", "data-depth-press": "1" },
    },
    avoid: "A second light. The panes are the picture; anything else competes with them.",
    compose: () => ({
      theme: "light",
      lights: [
        {
          type: "directional",
          angle: 122,
          elevation: 40,
          softness: 0.02,
          strength: 0.5,
          color: "#ffe2b8",
          pattern: { shape: "window", size: 210, distance: 460, angle: 8 },
        },
        sky(0.35, { gradient: 0.3 }),
      ],
    }),
  },
  {
    id: "blinds",
    name: "Late-night blinds",
    motive: "A street lamp outside throws the blinds' slats across a dark room.",
    suits: "Film, music, agencies, long-form stories, a login screen with nerve.",
    page: "dark",
    elements: {
      hero: { "data-depth": "20" },
      card: { "data-depth": "8" },
      button: { "data-depth": "4", "data-material": "metal", "data-depth-hover": "10" },
    },
    avoid: "Body text under the slats: keep reading columns on a raised, plain card.",
    compose: () => ({
      theme: "dark",
      night: 0.25,
      lights: [
        {
          type: "directional",
          angle: 145,
          elevation: 32,
          softness: 0.015,
          strength: 0.4,
          intensity: 1.3,
          color: "#ffcf8f",
          pattern: { shape: "blinds", size: 38, distance: 400, angle: -10 },
        },
        sky(0.34, { color: "#8fa6d8" }),
      ],
    }),
  },
  {
    id: "candle-table",
    name: "Candle on the table",
    motive: "One candle stands beside the hero, and the room ends where its light does.",
    suits: "Restaurants, invitations, perfume, winter sales, a quiet night mode.",
    page: "dark",
    elements: {
      hero: { "data-depth": "16", "data-material": "paper" },
      card: { "data-depth": "8" },
      button: { "data-depth": "4", "data-material": "plastic", "data-depth-hover": "10" },
    },
    avoid: "Cold accents and pure white panels: they switch the electric light back on.",
    compose: (f) => {
      const { h, diagonal } = measure(f);
      return {
        theme: "dark",
        night: 0.28,
        lights: [
          {
            type: "point",
            x: Math.round(h.x + h.width + Math.min(60, f.width * 0.05)),
            y: Math.round(h.y + h.height * 0.75),
            height: 150,
            size: 14,
            radius: Math.round(diagonal * 0.75),
            temperature: 1900,
            strength: 0.7,
            intensity: 1.2,
            warmth: 0.6,
            glare: 0.4,
            flicker: 0.25,
          },
          sky(0.34, { color: "#ffd2a6" }),
        ],
      };
    },
  },
  {
    id: "follow-spot",
    name: "Opening night",
    motive: "A single spotlight from the rig finds the hero; dust hangs in the beam.",
    suits: "Launches, countdowns, event pages, an award, one product and nothing else.",
    page: "dark",
    elements: {
      hero: { "data-depth": "26", "data-material": "plastic" },
      card: { "data-depth": "6" },
      button: { "data-depth": "5", "data-depth-hover": "12", "data-depth-press": "1" },
    },
    chosen: [0],
    avoid: "Lighting the supporting cast. Everything outside the pool should be content to wait.",
    compose: (f) => {
      const { h, cx, cy } = measure(f);
      const height = 620;
      const reach = Math.hypot(h.width, h.height) / 2;
      const cone = Math.round((Math.atan((reach * 1.15) / height) * 180) / Math.PI);
      return {
        theme: "dark",
        night: 0.36,
        lights: [
          {
            type: "spot",
            x: Math.round(cx - h.width * 0.5),
            y: Math.max(cy - h.height, 0),
            target: { x: cx, y: cy },
            height,
            cone: Math.min(Math.max(cone, 18), 60),
            feather: 0.35,
            size: 40,
            strength: 0.38,
            intensity: 0.7,
            color: "#fff4e0",
            haze: 0.07,
            dust: 0.5,
          },
          sky(0.36, { color: "#a9b8e8" }),
        ],
      };
    },
  },
  {
    id: "poolside",
    name: "Poolside",
    motive: "Sun bounces off moving water and ripples over everything.",
    suits: "Travel, wellness, drinks, summer campaigns, playful consumer apps.",
    page: "light",
    elements: {
      hero: { "data-depth": "22", "data-material": "glass" },
      card: { "data-depth": "10", "data-material": "frosted" },
      button: { "data-depth": "5", "data-material": "gloss", "data-depth-hover": "11" },
    },
    avoid: "Dense tables and forms. The ripples move, so give them open space, not text.",
    compose: () => ({
      theme: "light",
      lights: [
        {
          type: "directional",
          angle: 150,
          elevation: 56,
          softness: 0.01,
          strength: 0.45,
          intensity: 1.1,
          color: "#f4fff9",
          pattern: { shape: "water", size: 120, distance: 300, motion: 0.5 },
        },
        sky(0.4, { color: "#d8f3ff" }),
      ],
    }),
  },
  {
    id: "canopy",
    name: "Under the trees",
    motive: "Afternoon light falls through leaves that stir now and then.",
    suits: "Food, gardens, outdoor brands, slow reading, a gentle about page.",
    page: "light",
    elements: {
      hero: { "data-depth": "12", "data-material": "paper" },
      card: { "data-depth": "6" },
      button: { "data-depth": "4", "data-depth-hover": "9", "data-depth-press": "1" },
    },
    avoid: "Tiny scattered cards: the dapple needs a few large, calm surfaces to fall on.",
    compose: () => ({
      theme: "light",
      lights: [
        {
          type: "directional",
          angle: 142,
          elevation: 54,
          softness: 0.03,
          strength: 0.42,
          color: "#fff0c9",
          pattern: { shape: "leaves", size: 74, distance: 600, motion: 0.3 },
        },
        sky(0.36, { color: "#e6f2dc" }),
      ],
    }),
  },
  {
    id: "jeweller",
    name: "Jeweller's case",
    motive: "A small hard lamp over black velvet; polished things answer with a glint.",
    suits: "Watches, hardware, premium tiers, a single object worth staring at.",
    page: "dark",
    elements: {
      hero: { "data-depth": "24", "data-material": "chrome" },
      card: { "data-depth": "8", "data-material": "velvet" },
      button: { "data-depth": "4", "data-material": "metal", "data-depth-hover": "9" },
    },
    avoid:
      "Making everything shiny. One polished object on matte surroundings, or none of it glints.",
    compose: (f) => {
      const { h, cx, cy } = measure(f);
      return {
        theme: "dark",
        night: 0.28,
        floor: { gloss: 0.35 },
        lights: [
          {
            type: "spot",
            x: Math.round(cx - h.width * 0.35),
            y: Math.round(Math.max(h.y - 80, 0)),
            target: { x: cx, y: cy },
            height: 460,
            cone: 40,
            feather: 0.7,
            size: 12,
            strength: 0.38,
            intensity: 1.7,
            temperature: 5200,
          },
          sky(0.34),
        ],
      };
    },
  },
  {
    id: "eclipse",
    name: "Eclipse",
    motive: "The light is behind the hero, so all you see is the edge it can't hide.",
    suits: "Teasers, AI and space without the usual glow soup, a dramatic 404.",
    page: "dark",
    elements: {
      hero: { "data-depth": "34", "data-backlight": "#ffb45c" },
      card: { "data-depth": "6" },
      button: { "data-depth": "4", "data-depth-hover": "9" },
    },
    chosen: [0],
    avoid: "A second backlight. There is one sun, and one thing in front of it.",
    compose: (f) => {
      const { h, cx, cy } = measure(f);
      const across = Math.max(h.width, h.height);
      return {
        theme: "dark",
        night: 0.3,
        lights: [
          {
            type: "point",
            x: cx,
            y: cy,
            // Below the hero's top (34), so its face stays dark; as wide as
            // the hero, so the glare's bright core ends just past its edge.
            height: 16,
            size: Math.round(across * 0.7),
            radius: Math.round(across * 1.8),
            color: "#ffb45c",
            strength: 0.3,
            intensity: 0.8,
            glare: 0.15,
          },
          sky(0.28, { color: "#9fb0dc", gradient: 0.4 }),
        ],
      };
    },
  },
  {
    id: "wet-street",
    name: "Wet street",
    motive: "A shop sign across the road, seen in the rain on the tarmac.",
    suits: "Nightlife, ramen, records, games, delivery apps after midnight.",
    page: "dark",
    elements: {
      hero: { "data-depth": "18", "data-material": "plastic" },
      card: { "data-depth": "10", "data-material": "plastic" },
      button: { "data-depth": "5", "data-material": "emissive", "data-emission": "#ff6a3d" },
    },
    chosen: [0],
    avoid: "Magenta with cyan. Take the sign's colour from the brand and let the sky be the other.",
    compose: (f) => {
      const { h } = measure(f);
      return {
        theme: "dark",
        night: 0.3,
        floor: { gloss: 0.8 },
        lights: [
          {
            type: "tube",
            x1: Math.round(h.x),
            y1: Math.round(Math.max(h.y - 56, 8)),
            x2: Math.round(h.x + h.width),
            y2: Math.round(Math.max(h.y - 56, 8)),
            height: 120,
            size: 18,
            radius: Math.round(f.width * 0.7),
            color: "#ff6a3d",
            strength: 0.6,
            intensity: 0.4,
            glare: 0.05,
            pulse: 0.08,
            pulsePeriod: 5,
          },
          sky(0.32, { color: "#8fb3c9" }),
        ],
      };
    },
  },
  {
    id: "after-hours",
    name: "After hours",
    motive: "The bar has closed and the street is blue, but the word over the door is still lit.",
    suits:
      "Bars, venues, bakeries before dawn, a launch with a short name, a page with one word to say.",
    page: "dark",
    elements: {
      hero: { "data-depth": "14" },
      // Its headline: two or three words, set large, in a pale tint of the light.
      word: {
        "data-depth": "6",
        "data-depth-shape": "text",
        "data-light": "#ffb04a #ff4d55",
        "data-glare": "0.75 70",
        "data-light-start": "neon view",
      },
      card: { "data-depth": "7" },
      button: { "data-depth": "4", "data-depth-hover": "10", "data-depth-press": "1" },
    },
    chosen: [],
    avoid: "A second sign. Everything else on the page is only there because the word lights it.",
    compose: () => ({
      theme: "dark",
      night: 0.3,
      lights: [
        // The street, through the window: cool, low and weak, so that things
        // have a shadow away from the sign too.
        {
          type: "edge",
          side: "left",
          height: 220,
          color: "#a9bfdc",
          strength: 0.35,
          intensity: 0.45,
        },
        sky(0.36, { color: "#93a7c8" }),
      ],
    }),
  },
  {
    id: "door-ajar",
    name: "A door ajar",
    motive:
      "The hall is dark, and a door left open lets the light of the next room fall across the floor.",
    suits: "Invitations, stories, private views, sign-in pages, anything about what comes next.",
    page: "dark",
    elements: {
      hero: { "data-depth": "16" },
      card: { "data-depth": "8" },
      button: { "data-depth": "4", "data-depth-hover": "10", "data-depth-press": "1" },
    },
    avoid:
      "A second lamp in the dark room. The edge of the light is the picture: let it cross the page.",
    compose: (f) => {
      const { h, cy } = measure(f);
      // From the left edge, a little above the hero, down across it. As wide
      // at the hero as the hero is high.
      const opening = Math.round(h.height * 0.5);
      return {
        theme: "dark",
        night: 0.45,
        lights: [
          {
            type: "beam",
            x: 0,
            y: Math.round(Math.max(cy - h.height * 0.35, opening / 2)),
            angle: 97,
            opening,
            spread: 28,
            radius: Math.round(f.width * 1.5),
            feather: 0.2,
            height: 150,
            size: 10,
            temperature: 2900,
            strength: 0.5,
            intensity: 1.2,
            haze: 0.12,
          },
          sky(0.45, { color: "#b9c6dc" }),
        ],
      };
    },
  },
  {
    id: "picture-light",
    name: "Picture light",
    motive: "A brass lamp over a painting, its light falling down the canvas in a dim gallery.",
    suits: "Galleries, portfolios, one product, a quotation, a book.",
    page: "dark",
    elements: {
      hero: { "data-depth": "10", "data-material": "paper" },
      card: { "data-depth": "6" },
      button: { "data-depth": "4", "data-material": "metal", "data-depth-hover": "9" },
    },
    avoid: "Lighting the cards as well. In a gallery only the work has a lamp.",
    compose: (f) => {
      const { h, cx } = measure(f);
      return {
        theme: "dark",
        night: 0.35,
        lights: [
          {
            type: "beam",
            x: cx,
            y: Math.round(Math.max(h.y - 36, 10)),
            angle: 180,
            opening: Math.round(Math.min(h.width * 0.45, 320)),
            spread: 64,
            radius: Math.round(h.height * 2.4),
            feather: 0.35,
            height: 160,
            size: 12,
            temperature: 3000,
            strength: 0.45,
            intensity: 1.2,
            haze: 0.12,
            glare: 0.35,
            glareSize: 50,
          },
          sky(0.45),
        ],
      };
    },
  },
  {
    id: "raking-light",
    name: "Raking light",
    motive: "A lamp laid almost flat on the paper, the way a printer checks an impression.",
    suits: "Type, letterpress, stationery, documentation that wants to feel made.",
    page: "light",
    elements: {
      hero: { "data-depth": "5", "data-material": "paper" },
      card: { "data-depth": "3", "data-material": "paper" },
      button: { "data-depth": "3", "data-depth-hover": "6", "data-depth-press": "1" },
    },
    avoid: "Tall elements. At this angle 5 px is plenty; 20 would throw a shadow over the page.",
    compose: () => ({
      theme: "light",
      lights: [
        {
          type: "directional",
          angle: 98,
          elevation: 13,
          softness: 0.18,
          strength: 0.38,
          intensity: 1.3,
          color: "#fff3df",
        },
        sky(0.3),
      ],
    }),
  },
  {
    id: "bookbinder",
    name: "Bookbinder's bench",
    motive: "One low lamp at the end of the bench, close enough to show the grain of the leather.",
    suits: "Journals, archives, craft, whisky, a members' page, one thing with a cover.",
    page: "dark",
    elements: {
      hero: {
        "data-depth": "16",
        "data-material": "plastic",
        "data-texture": "fine leather",
        "data-bevel": "6",
      },
      card: { "data-depth": "5" },
      button: {
        "data-depth": "5",
        "data-depth-hover": "9",
        "data-depth-press": "-1",
        "data-bevel": "5",
      },
    },
    avoid: "A second texture, or a paragraph on the leather. What is read goes on the cards.",
    compose: (f) => {
      const { h, diagonal } = measure(f);
      return {
        theme: "dark",
        night: 0.25,
        lights: [
          {
            type: "point",
            // Beyond the hero's upper left corner, so its light comes along it.
            x: Math.round(Math.max(h.x - 40, 0)),
            y: Math.round(Math.max(h.y - 70, 0)),
            height: 190,
            size: 24,
            radius: Math.round(diagonal * 0.95),
            temperature: 2800,
            strength: 0.55,
            intensity: 1.15,
            warmth: 0.3,
          },
          sky(0.34, { color: "#ffe0bd" }),
        ],
      };
    },
  },
  {
    id: "instrument-panel",
    name: "Instrument panel",
    motive: "Daylight from the side, across a machine's front with everything let into it.",
    suits: "Audio, tools, dashboards with few numbers, settings, anything with switches.",
    page: "light",
    elements: {
      hero: { "data-depth": "14", "data-material": "plastic", "data-bevel": "12" },
      card: { "data-depth": "-7" },
      field: { "data-depth": "-5" },
      button: {
        "data-depth": "8",
        "data-depth-hover": "10",
        "data-depth-press": "-2",
        "data-bevel": "8",
      },
    },
    avoid:
      "Cutting whole sections in. Holes are for readouts and controls; a page of them is a sieve.",
    compose: () => ({
      theme: "light",
      lights: [
        {
          type: "directional",
          angle: 120,
          elevation: 34,
          softness: 0.3,
          strength: 0.42,
          intensity: 1.1,
          temperature: 5000,
        },
        sky(0.32),
      ],
    }),
  },
  {
    id: "northern-lights",
    name: "Northern lights",
    motive: "The sky is the light: slow curtains of green, teal and violet over a dark page.",
    suits: "Launches, music, a product with nothing to photograph, a page people stay on.",
    page: "dark",
    elements: {
      hero: { "data-depth": "18" },
      card: { "data-depth": "8", "data-material": "glass" },
      button: { "data-depth": "5", "data-depth-hover": "11", "data-depth-press": "1" },
    },
    chosen: [0],
    avoid: "Anything else that moves, or glows in a colour. The sky is the show.",
    compose: (f) => {
      const { diagonal } = measure(f);
      const curtain = (x: number, y: number, color: string, to: string, strength: number) =>
        ({
          type: "point",
          x: Math.round(f.width * x),
          y: Math.round(f.height * y),
          height: 460,
          size: 220,
          radius: Math.round(diagonal * 0.62),
          color,
          colors: `${color}, ${to}`,
          colorsPeriod: 30,
          drift: Math.round(f.width * 0.07),
          strength,
        }) satisfies LightInput;
      return {
        theme: "dark",
        lights: [
          curtain(0.3, 0.02, "#3fe0a0", "#38c6c0", 0.34),
          curtain(0.92, 0.2, "#38a0d8", "#3fe0a0", 0.18),
          curtain(0.05, 0.9, "#8068e8", "#38a0d8", 0.18),
          sky(0.3, { color: "#c8d6ff" }),
        ],
      };
    },
  },
];

export const DIRECTION_IDS: readonly string[] = DIRECTIONS.map((d) => d.id);

/** A direction composed for a page; null if there is none of that name. */
export function composeDirection(
  id: string,
  frame: DesignFrame,
): { direction: Direction; options: DesignOptions } | null {
  const direction = DIRECTIONS.find((d) => d.id === id);
  if (!direction) return null;
  const options = direction.compose(frame);
  return frame.accent ? withAccent(direction, options, frame.accent) : { direction, options };
}
