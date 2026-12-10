"use client";
import { useScene } from "penumbra-light/react";
import { useEffect, useState } from "react";

// Reports the scene's mode for the check script, and exposes the scene.
export function Status() {
  const scene = useScene();
  const [mode, setMode] = useState("starting");
  useEffect(() => {
    if (!scene) return;
    window.penumbra = scene;
    let live = true;
    void scene.ready.then((m) => live && setMode(m));
    return () => {
      live = false;
    };
  }, [scene]);
  return (
    <output id="status" data-state={mode === "starting" ? undefined : "ready"} data-mode={mode}>
      {mode}
    </output>
  );
}
