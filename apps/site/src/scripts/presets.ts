/**
 * Playground starting points. Each is a complete snippet: markup, a <style>
 * and a module script that imports "penumbra-light" like an app would.
 */

export interface Preset {
  id: string;
  label: string;
  html: string;
}

const cards = `<style>
  body { background: #f3efe7; font-family: system-ui, sans-serif; padding: 48px; }
  .card { width: 280px; padding: 24px; border-radius: 18px; background: white; }
  .card h2 { margin: 0 0 8px; }
  button { margin-top: 16px; padding: 10px 18px; border: 0; border-radius: 10px;
           background: #f6a93b; font: inherit; font-weight: 600; }
</style>

<!-- data-depth: a height in CSS px above whatever is below. -->
<div class="card" data-depth="12">
  <h2>A raised card</h2>
  <p>Its shadow softens with height. Try data-depth="40".</p>
  <button data-depth="4" data-material="gloss">A button, 4 px up</button>
</div>

<script type="module">
  import { createScene } from "penumbra-light";
  createScene();
</script>
`;

const materials = `<style>
  body { background: #f3efe7; font-family: system-ui, sans-serif; padding: 40px;
         display: grid; grid-template-columns: repeat(3, 160px); gap: 28px; }
  .tile { height: 90px; padding: 16px; border-radius: 16px; background: white; }
  .metal { background: linear-gradient(160deg, #d9dde3, #a9b0bb); }
  .glass { background: rgb(255 255 255 / 0.4); border: 1px solid rgb(0 0 0 / 0.08); }
  .frosted { background: rgb(255 255 255 / 0.7); }
  .emissive { background: #7c5cff; color: white; }
</style>

<div class="tile" data-depth="12">matte</div>
<div class="tile" data-depth="12" data-material="gloss">gloss</div>
<div class="tile metal" data-depth="12" data-material="metal">metal</div>
<div class="tile glass" data-depth="12" data-material="glass">glass</div>
<div class="tile frosted" data-depth="12" data-material="frosted">frosted</div>
<div class="tile emissive" data-depth="12" data-material="emissive">emissive</div>

<script type="module">
  import { createScene } from "penumbra-light";
  // A cursor light shows off the highlights: move the pointer.
  createScene({
    lights: [
      { type: "directional", angle: 135, strength: 0.3 },
      { type: "cursor", strength: 0.35 },
      { type: "ambient" },
    ],
  });
</script>
`;

const glow = `<style>
  body { background: #121117; color: #f2f0ea; font-family: system-ui, sans-serif;
         padding: 60px; display: flex; gap: 40px; align-items: center; }
  .card { width: 220px; padding: 24px; border-radius: 18px; background: #1e1d25; }
  .orb { width: 80px; height: 80px; border-radius: 50%; background: #ff8a1f; }
</style>

<div class="card" data-depth="10">A card near a light source picks up its colour.</div>
<div class="orb" data-depth="16" data-material="emissive"></div>
<div class="card" data-depth="10">Emitters cast glow, and taller elements block it.</div>

<script type="module">
  import { createScene } from "penumbra-light";
  createScene({ theme: "dark", bounce: { strength: 1.2, reach: 400 } });
</script>
`;

const lamp = `<style>
  body { background: #e9e4da; font-family: system-ui, sans-serif; margin: 0; height: 100vh; }
  .note { position: absolute; width: 150px; padding: 18px; border-radius: 12px; background: #fffaf0; }
</style>

<div class="note" data-depth="8" style="left: 60px; top: 60px">Shadows fall away</div>
<div class="note" data-depth="20" style="left: 320px; top: 80px">from the lamp,</div>
<div class="note" data-depth="14" style="left: 120px; top: 240px">in every direction.</div>
<div class="note" data-depth="30" style="left: 380px; top: 260px">Click to move it.</div>

<script type="module">
  import { createScene } from "penumbra-light";
  const lamp = (x, y) => [{ type: "point", x, y, height: 260, size: 120 }, { type: "ambient" }];
  const scene = createScene({ lights: lamp(280, 200) });
  addEventListener("click", (e) => scene.setLights(lamp(e.pageX, e.pageY)));
</script>
`;

export const PRESETS: Preset[] = [
  { id: "cards", label: "A card", html: cards },
  { id: "materials", label: "Materials + cursor light", html: materials },
  { id: "glow", label: "Bounce light", html: glow },
  { id: "lamp", label: "A lamp", html: lamp },
];
