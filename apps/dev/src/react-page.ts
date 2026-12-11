import { Depth, DepthProvider, useScene } from "penumbra-light/react";
import { createElement as h, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

// The React bindings in a real browser (e2e: react.spec.ts). Under
// StrictMode, so effects mount, unmount and mount again, as in development.

function Status() {
  const scene = useScene();
  const [mode, setMode] = useState("starting");
  useEffect(() => {
    if (!scene) return;
    (window as unknown as { penumbra: typeof scene }).penumbra = scene;
    void scene.ready.then(setMode);
  }, [scene]);
  return h(
    "output",
    { id: "status", "data-state": mode === "starting" ? undefined : "ready" },
    mode,
  );
}

// ?transition=ms: <DepthProvider transition> eases night (roadmap 13.3).
const transition = Number(new URLSearchParams(location.search).get("transition") ?? 0);

function App() {
  const [lit, setLit] = useState(true);
  const [z, setZ] = useState(8);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [night, setNight] = useState(0);
  const page = h(
    "main",
    { className: "grid" },
    h(
      Depth,
      { z, className: "card", id: "card" },
      h("h2", null, "React card"),
      h("p", null, `z = ${z}`),
    ),
    h(
      Depth<"button">,
      {
        as: "button",
        z: 4,
        material: "gloss",
        type: "button",
        id: "raise",
        onClick: () => setZ(z === 8 ? 24 : 8),
      },
      "Toggle height",
    ),
  );
  return h(
    "div",
    null,
    h(
      "p",
      null,
      h(
        "button",
        { type: "button", id: "toggle", onClick: () => setLit(!lit) },
        lit ? "Unmount provider" : "Mount provider",
      ),
      " ",
      h(
        "button",
        {
          type: "button",
          id: "theme",
          onClick: () => setTheme(theme === "light" ? "dark" : "light"),
        },
        `Theme: ${theme}`,
      ),
      " ",
      h(
        "button",
        { type: "button", id: "night", onClick: () => setNight(night === 0 ? 1 : 0) },
        night ? "Day" : "Night",
      ),
    ),
    lit ? h(DepthProvider, { theme, night, transition }, h(Status), page) : page,
  );
}

const root = document.querySelector("#app");
if (root) createRoot(root).render(h(StrictMode, null, h(App)));
