/**
 * Vue bindings: `import { DepthProvider, Depth } from "penumbra-light/vue"`.
 *
 * The same thin layer as the React bindings (react.ts): the provider owns
 * one scene while mounted and forwards prop changes to it, and <Depth> is
 * an element with the data attributes the engine reads. The scene is
 * created in `onMounted`, which never runs during server rendering (Nuxt
 * and friends), so the server just renders the markup. Written with
 * `defineComponent` and `h`, so the library needs no SFC compiler.
 */
import {
  type Component,
  defineComponent,
  h,
  type InjectionKey,
  inject,
  onBeforeUnmount,
  onMounted,
  type PropType,
  provide,
  type ShallowRef,
  shallowReadonly,
  shallowRef,
  toRaw,
  watch,
} from "vue";
import type { PenumbraLightAttributes } from "./light-element.ts";
import type { MaterialName } from "./material.ts";
import { createScene, type Scene, type SceneOptions } from "./scene.ts";

/** What the provider shares: the scene once mounted, null before (and after unmount). */
type SceneRef = Readonly<ShallowRef<Scene | null>>;

const SceneKey: InjectionKey<SceneRef> = Symbol("penumbra-scene");

/**
 * The scene of the nearest <DepthProvider>, as a ref: `null` outside one,
 * during server rendering and before mount, then the Scene. (A ref rather
 * than the scene itself, as Vue's setup runs once: the scene arrives later.)
 */
export function useScene(): SceneRef {
  return inject(SceneKey, () => shallowRef(null), true);
}

export interface DepthProviderProps extends SceneOptions {
  /**
   * Ease changes to `lights` and `night` over this many milliseconds
   * (Scene.setLights / setNight with a duration) instead of switching at
   * once. Default 0. Reduced motion and the CSS fallback switch at once.
   */
  transition?: number;
}

/**
 * A prop that takes any value and stays `undefined` when absent. `type:
 * null` skips Vue's runtime type check (the engine validates its own
 * options) and, unlike `Boolean`, never turns a missing prop into `false`:
 * a missing `bounce` or `grounded` must mean "the default", not `false`.
 */
const option = <T>() => ({ type: null as unknown as PropType<T> });

/**
 * Every SceneOption as a prop. Typed as a record over `keyof SceneOptions`,
 * so an option added to the engine fails to compile here until it is added.
 */
const sceneProps: { [K in keyof SceneOptions]-?: ReturnType<typeof option<SceneOptions[K]>> } = {
  lights: option(),
  preset: option(),
  light: option(),
  theme: option(),
  root: option(),
  slabs: option(),
  quality: option(),
  bounce: option(),
  night: option(),
  time: option(),
  grounded: option(),
  floor: option(),
  renderer: option(),
  worker: option(),
  onFrameStats: option(),
  fadeIn: option<number | false>(),
  zIndex: option<number>(),
  parent: option(),
  maxDpr: option(),
  clearColor: option(),
};

/**
 * Lights the `[data-depth]` elements in the page (or `root`) while mounted.
 * `lights`, `light`, `preset`, `theme`, `quality`, `bounce`, `night`, `grounded` and
 * `floor` can change at any time (`lights` and `night` eased over `transition` ms);
 * the other options are read once, when the scene is created.
 */
export const DepthProvider = defineComponent({
  name: "DepthProvider",
  props: { ...sceneProps, transition: { type: Number, default: 0 } },
  setup(props, { slots }) {
    const scene = shallowRef<Scene | null>(null);
    provide(SceneKey, shallowReadonly(scene));

    onMounted(() => {
      // The options as of mount, minus the ones not given (exactOptional:
      // an absent option is a missing key, not `undefined`). toRaw: a
      // reactive array from the app reaches the engine as a plain one.
      const options: Record<string, unknown> = {};
      for (const key of Object.keys(sceneProps) as (keyof SceneOptions)[]) {
        const value = props[key];
        if (value !== undefined) options[key] = toRaw(value);
      }
      scene.value = createScene(options as SceneOptions);
    });
    onBeforeUnmount(() => {
      scene.value?.destroy();
      scene.value = null;
    });

    // Forward changes. createScene already had the values at mount, so
    // only later changes are sent, and the first render is never eased.
    // Inline arrays and objects are new on every parent render, so the
    // object-valued options are watched as JSON: an unchanged light list
    // must not trigger a redraw. (The duration is read when a change
    // arrives: changing only `transition` eases nothing.)
    const eased = () => ({ duration: props.transition });
    const json = (value: unknown) => JSON.stringify(value ?? null);
    watch(
      () => json(props.lights),
      () => {
        if (scene.value && props.lights) scene.value.setLights(toRaw(props.lights), eased());
      },
    );
    watch(
      () => json(props.light),
      () => {
        if (scene.value && props.light) scene.value.setLight(toRaw(props.light));
      },
    );
    watch(
      () => props.preset,
      (preset) => {
        if (scene.value && preset) scene.value.setPreset(preset);
      },
    );
    watch(
      () => props.theme,
      (theme) => {
        if (scene.value && theme) scene.value.setTheme(theme);
      },
    );
    watch(
      () => props.quality,
      (quality) => {
        if (scene.value && quality) scene.value.setQuality(quality);
      },
    );
    watch(
      () => json(props.bounce),
      () => {
        if (scene.value && props.bounce !== undefined) scene.value.setBounce(toRaw(props.bounce));
      },
    );
    watch(
      () => props.night,
      (night) => {
        if (scene.value && night !== undefined) scene.value.setNight(night, eased());
      },
    );
    watch(
      () => json(props.time),
      () => scene.value?.setTime(toRaw(props.time) ?? null),
    );
    watch(
      () => props.grounded,
      (grounded) => {
        if (scene.value && grounded !== undefined) scene.value.setGrounded(grounded);
      },
    );
    watch(
      () => json(props.floor),
      () => {
        if (scene.value && props.floor !== undefined) scene.value.setFloor(toRaw(props.floor));
      },
    );

    // No element of its own: the children render in place.
    return () => slots.default?.();
  },
});

/** A string-valued data attribute that may also be set bare (`<Depth light>`). */
const flag = { type: [Boolean, String], default: undefined };
/** `true` or `""` → the bare attribute; `false` or absent → no attribute. */
const bare = (value: boolean | string | undefined) =>
  value === true ? "" : value === false ? undefined : value;

export interface DepthProps {
  /** Height in CSS px above the nearest lit ancestor (data-depth). */
  z: number;
  /** Surface material (data-material). Default "matte". */
  material?: MaterialName;
  /** Glow colour for material "emissive" (data-emission). */
  emission?: string;
  /** Re-read every frame: set while a CSS animation moves it (data-depth-animated). */
  animated?: boolean;
  /** Depth while hovered or keyboard-focused (data-depth-hover). */
  hover?: number;
  /** Depth while pressed (data-depth-press). */
  press?: number;
  /** Cast the shadow of its shape or letters instead of its box (data-depth-shape). */
  shape?: "alpha" | "text";
  /** The element is a light, in this colour or bare for its own (data-light). */
  light?: boolean | string;
  /** A light hidden under the element, in this colour or bare for its own (data-backlight). */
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
  /** The element (or component) to render. Default "div". */
  as?: string | Component;
}

/**
 * A lit element: renders `as` (default div) with the engine's data
 * attributes and the default slot. Every other attribute and listener
 * (class, id, @click…) falls through to the element, as Vue does for any
 * single-root component.
 */
export const Depth = defineComponent({
  // biome-ignore lint/style/useVueMultiWordComponentNames: the public name, as in the React bindings
  name: "Depth",
  props: {
    z: { type: Number, required: true },
    material: String as PropType<MaterialName>,
    emission: String,
    animated: Boolean,
    hover: Number,
    press: Number,
    bevel: Number,
    texture: String,
    curl: [Number, String],
    curlHover: Number,
    shape: String as PropType<"alpha" | "text">,
    light: flag as { type: PropType<boolean | string>; default: undefined },
    backlight: flag as { type: PropType<boolean | string>; default: undefined },
    lightHover: flag as { type: PropType<boolean | string>; default: undefined },
    lightStart: String,
    lightSwitch: String,
    lightChase: Number,
    as: { type: [String, Object, Function] as PropType<string | Component>, default: "div" },
  },
  setup(props, { slots }) {
    return () =>
      h(
        props.as as string,
        {
          "data-depth": props.z,
          "data-material": props.material,
          "data-emission": props.emission,
          "data-depth-animated": props.animated ? "" : undefined,
          "data-depth-hover": props.hover,
          "data-depth-press": props.press,
          "data-bevel": props.bevel,
          "data-texture": props.texture,
          "data-curl": props.curl,
          "data-curl-hover": props.curlHover,
          "data-depth-shape": props.shape,
          "data-light": bare(props.light),
          "data-backlight": bare(props.backlight),
          "data-light-hover": bare(props.lightHover),
          "data-light-start": props.lightStart,
          "data-light-switch": props.lightSwitch,
          "data-light-chase": props.lightChase,
        },
        // A function slot, so a component passed as `as` gets it as its
        // default slot too (for a plain element Vue calls it at once).
        slots.default ? { default: slots.default } : undefined,
      );
  },
});

// <penumbra-light> in templates, its attributes checked (import
// "penumbra-light/element" to define it, and tell the compiler it is an
// element: `isCustomElement`).
declare module "vue" {
  interface GlobalComponents {
    "penumbra-light": new () => { $props: PenumbraLightAttributes };
  }
}
