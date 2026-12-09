import {
  createScene,
  DEFAULT_LIGHT,
  type LightInput,
  type Scene,
  THEME_LIGHTS,
  type Theme,
} from "penumbra-light";

/**
 * The site's one scene per page: the theme's sun and sky plus a cursor light,
 * following the header's theme switch, and the engine status in the footer.
 * Every lit element on a page is a [data-depth] element; nothing else is
 * needed (that's the point the site makes).
 */

export interface SiteEngine {
  /** The running scene, or null while the lights are off. */
  readonly scene: Scene | null;
  /** Turn the engine off (plain CSS shadows) or back on. */
  setLights(on: boolean): void;
}

const root = document.documentElement;

function currentTheme(): Theme {
  return root.dataset.theme === "dark" ? "dark" : "light";
}

/** Sun and sky from the theme, a softer sun so the cursor light reads. */
function rig(theme: Theme, cursor: boolean): LightInput[] {
  const { sun, sky } = THEME_LIGHTS[theme];
  const lights: LightInput[] = [
    { ...sun, type: "directional" },
    { ...sky, type: "ambient" },
  ];
  if (cursor) {
    lights[0] = {
      ...sun,
      type: "directional",
      strength: (sun.strength ?? DEFAULT_LIGHT.strength) * 0.75,
    };
    lights.push({
      type: "cursor",
      height: 260,
      size: 90,
      radius: 700,
      strength: 0.3,
      intensity: 1,
    });
  }
  return lights;
}

export function startEngine({ cursor = true }: { cursor?: boolean } = {}): SiteEngine {
  let scene: Scene | null = null;
  const status = document.getElementById("engine-status");

  function start() {
    const next = createScene({
      lights: rig(currentTheme(), cursor),
      theme: currentTheme(),
      // Glows a little softer than the default: the site's text sits near them.
      bounce: { strength: 0.6 },
    });
    scene = next;
    (window as unknown as { penumbra: Scene }).penumbra = next;
    void next.ready.then((mode) => {
      if (scene !== next || !status) return;
      status.dataset.state = "ready";
      status.dataset.mode = mode;
      root.dataset.engine = mode;
      status.textContent =
        mode === "webgpu"
          ? "Lit by Penumbra on WebGPU."
          : "No WebGPU in this browser: you're seeing the CSS fallback. Chrome and Edge show the full engine.";
    });
  }

  // The header's switch (Base.astro) changes the theme; relight to match.
  addEventListener("penumbra-theme", () => {
    const theme = currentTheme();
    scene?.setTheme(theme);
    scene?.setLights(rig(theme, cursor));
  });

  start();

  return {
    get scene() {
      return scene;
    },
    setLights(on) {
      root.dataset.lights = on ? "on" : "off";
      if (on && !scene) start();
      if (!on && scene) {
        scene.destroy();
        scene = null;
      }
    },
  };
}
