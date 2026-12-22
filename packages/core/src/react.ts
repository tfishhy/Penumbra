"use client";
/**
 * React bindings: `import { DepthProvider, Depth } from "penumbra-light/react"`.
 *
 * The engine already keeps itself in sync with the DOM, so the bindings are
 * thin: the provider owns one scene for its lifetime and forwards prop
 * changes to it, and <Depth> is an element with the data attributes the
 * engine reads. Nothing here runs on the server: the scene is created in
 * an effect, so server rendering (Next.js and friends) just renders the
 * markup. Written without JSX, so the library needs no JSX build step.
 */
import {
  type ComponentPropsWithRef,
  createContext,
  createElement,
  type ElementType,
  type Key as ReactKey,
  type ReactNode,
  type Ref as ReactRef,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { PenumbraLightAttributes } from "./light-element.ts";
import type { MaterialName } from "./material.ts";
import { createScene, type Scene, type SceneOptions } from "./scene.ts";

const SceneContext = createContext<Scene | null>(null);

/** The scene of the nearest <DepthProvider>, or null outside one (or before mount). */
export function useScene(): Scene | null {
  return useContext(SceneContext);
}

export interface DepthProviderProps extends SceneOptions {
  children?: ReactNode;
  /**
   * Ease changes to `lights` and `night` over this many milliseconds
   * (Scene.setLights / setNight with a duration) instead of switching at
   * once. Default 0. Reduced motion and the CSS fallback switch at once.
   */
  transition?: number;
}

/**
 * Lights the `[data-depth]` elements in the page (or `root`) while mounted.
 * `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`, `grounded` and
 * `floor` can change at any time (`lights` and `night` eased over `transition` ms);
 * the other options are read once, when the scene is created.
 */
export function DepthProvider({
  children,
  transition = 0,
  ...options
}: DepthProviderProps): ReactNode {
  const [scene, setScene] = useState<Scene | null>(null);
  // The options as of mount; later changes go through the setters below.
  const initial = useRef(options);

  useEffect(() => {
    const s = createScene(initial.current);
    setScene(s);
    return () => {
      s.destroy();
      setScene(null);
    };
  }, []);

  // Forward changes. Inline arrays and objects are new on every render, so
  // compare by value: an unchanged light list must not trigger a redraw.
  const lightsKey = options.lights ? JSON.stringify(options.lights) : null;
  const lightKey = options.light ? JSON.stringify(options.light) : null;
  const bounceKey = JSON.stringify(options.bounce ?? null);
  const floorKey = JSON.stringify(options.floor ?? null);
  // Read when a change arrives, not a reason to re-send: changing only the
  // duration eases nothing.
  const ease = useRef(transition);
  ease.current = transition;
  // The first send (at mount, or a scene re-created by StrictMode) is never
  // eased: the page starts in the state it was given.
  const settled = useRef<Scene | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
  useEffect(() => {
    if (scene && options.lights) {
      scene.setLights(
        options.lights,
        settled.current === scene ? { duration: ease.current } : undefined,
      );
    }
  }, [scene, lightsKey]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
  useEffect(() => {
    if (scene && options.light) scene.setLight(options.light);
  }, [scene, lightKey]);
  // A preset applies on change only; at mount createScene has it already.
  const presetAtMount = useRef(options.preset);
  useEffect(() => {
    if (scene && options.preset && options.preset !== presetAtMount.current) {
      presetAtMount.current = options.preset;
      scene.setPreset(options.preset);
    }
  }, [scene, options.preset]);
  // So does a time of day.
  const timeKey = JSON.stringify(options.time ?? null);
  const timeAtMount = useRef(timeKey);
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
  useEffect(() => {
    if (scene && timeKey !== timeAtMount.current) {
      timeAtMount.current = timeKey;
      scene.setTime(options.time ?? null);
    }
  }, [scene, timeKey]);
  useEffect(() => {
    if (scene && options.theme) scene.setTheme(options.theme);
  }, [scene, options.theme]);
  useEffect(() => {
    if (scene && options.quality) scene.setQuality(options.quality);
  }, [scene, options.quality]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
  useEffect(() => {
    if (scene && options.bounce !== undefined) scene.setBounce(options.bounce);
  }, [scene, bounceKey]);
  useEffect(() => {
    if (scene && options.night !== undefined) {
      scene.setNight(
        options.night,
        settled.current === scene ? { duration: ease.current } : undefined,
      );
    }
  }, [scene, options.night]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
  useEffect(() => {
    if (scene && options.floor !== undefined) scene.setFloor(options.floor);
  }, [scene, floorKey]);
  // Declared last: runs after the effects above on the scene's first render.
  useEffect(() => {
    settled.current = scene;
  }, [scene]);
  useEffect(() => {
    if (scene && options.grounded !== undefined) scene.setGrounded(options.grounded);
  }, [scene, options.grounded]);

  return createElement(SceneContext.Provider, { value: scene }, children);
}

type DepthOwnProps<T extends ElementType> = {
  /** Height in CSS px above the nearest lit ancestor (data-depth). */
  z: number;
  /** Surface material (data-material). Default "matte". */
  material?: MaterialName;
  /** Glow colour for material "emissive" (data-emission). */
  emission?: string;
  /** Re-read every frame: set while a CSS animation moves it (data-depth-animated). */
  animated?: boolean;
  /** Height while hovered or keyboard-focused (data-depth-hover). */
  hover?: number;
  /** Height while pressed (data-depth-press). */
  press?: number;
  /**
   * What casts its shadow (data-depth-shape): its box (the default), its
   * alpha ("alpha", for an image or inline SVG) or its letters ("text").
   */
  shape?: "box" | "alpha" | "text";
  /**
   * The element is a light (data-light): true for its own colour (or, on a
   * video, image or canvas, what it shows), or a CSS colour.
   */
  light?: boolean | string;
  /** A light hidden under it, a halo round its edges (data-backlight): true or a CSS colour. */
  backlight?: boolean | string;
  /** Px of its edge that are round (data-bevel). */
  bevel?: number;
  /** The grain of its surface: "linen", "leather", "hammered", "ribbed" or "plaster", with "fine" or "coarse" (data-texture). */
  texture?: string;
  /** Its corners lift off what it lies on: how many px, and which, all by default ("12", "16 bottom right") (data-curl). */
  curl?: number | string;
  /** How many px they are up while it is hovered or focused (data-curl-hover). */
  curlHover?: number;
  /** It shines only while hovered, focused or pressed: true for its own colour, or a colour (data-light-hover). */
  lightHover?: boolean | string;
  /** How its light comes on: "fade", "bulb" or "neon", with a delay in ms and `view` to wait until it is on screen (data-light-start). */
  lightStart?: string;
  /** A selector for the control on the page that switches or dims it (data-light-switch). */
  lightSwitch?: string;
  /** Its light runs round it, once in so many seconds (data-light-chase). */
  lightChase?: number;
  /** The element to render. Default "div". */
  as?: T;
};

export type DepthProps<T extends ElementType = "div"> = DepthOwnProps<T> &
  Omit<ComponentPropsWithRef<T>, keyof DepthOwnProps<T>>;

/**
 * A lit element: renders `as` (default div) with the engine's data
 * attributes. Every other prop, ref included, goes to the element.
 */
export function Depth<T extends ElementType = "div">({
  z,
  material,
  emission,
  animated,
  hover,
  press,
  bevel,
  texture,
  curl,
  curlHover,
  shape,
  light,
  backlight,
  lightHover,
  lightStart,
  lightSwitch,
  lightChase,
  as,
  ...rest
}: DepthProps<T>): ReactNode {
  // true → the bare attribute; a colour → its value; false/undefined → none.
  const flag = (v: boolean | string | undefined) => (v === true ? "" : v || undefined);
  return createElement(as ?? "div", {
    ...rest,
    "data-depth": z,
    "data-material": material,
    "data-emission": emission,
    "data-depth-animated": animated ? "" : undefined,
    "data-depth-hover": hover,
    "data-depth-press": press,
    "data-bevel": bevel,
    "data-texture": texture,
    "data-curl": curl,
    "data-curl-hover": curlHover,
    "data-depth-shape": shape === "box" ? undefined : shape,
    "data-light": flag(light),
    "data-backlight": flag(backlight),
    "data-light-hover": flag(lightHover),
    "data-light-start": lightStart,
    "data-light-switch": lightSwitch,
    "data-light-chase": lightChase,
  });
}

// <penumbra-light> in JSX, its attributes checked (import
// "penumbra-light/element" to define it).
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "penumbra-light": PenumbraLightAttributes & {
        key?: ReactKey | null | undefined;
        id?: string | undefined;
        ref?: ReactRef<HTMLElementTagNameMap["penumbra-light"]> | undefined;
      };
    }
  }
}
