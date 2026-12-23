import { createScene, type LightInput, type SceneOptions } from "penumbra-light";
// Pages with something to use on them, shown here as they are.
import tablesPage from "../component.html?raw";
import radioPage from "../desk.html?raw";
import notebookPage from "../notebook.html?raw";
import poolPage from "../swim.html?raw";
import barPage from "../switches.html?raw";
import recordsPage from "../tilt.html?raw";
import { alpineHTML } from "./gallery-alpine";
import { soundHTML } from "./gallery-sound";

// Live gallery: three art-directed HTML/CSS miniatures, each in an
// iframe srcdoc with its own Penumbra scene. Auto-mounts into #gallery.
// When this module loads inside a miniature frame, body[data-lg-shot] boots
// that shot instead.

type ShotId = "music" | "travel" | "pricing";
type Rect = { x: number; y: number; w: number; h: number };

const TINTS = { Iris: "#9994ff", Glacier: "#9cdbea", Honey: "#ffcb86" };
type Tint = keyof typeof TINTS;

interface Shot {
  id: ShotId;
  width: number;
  height: number;
  tint: Tint;
  html: string;
  options: Omit<SceneOptions, "lights">;
  lights: (r: Rect) => LightInput[];
}

const STAGE_CSS = `
  *{box-sizing:border-box;margin:0}
  html,body{width:100%;height:100%;overflow:hidden}
  body{font:500 11px/1.35 "Hanken Grotesk",system-ui,sans-serif}
  .stage{position:relative;width:100%;height:100%;overflow:hidden}
  h1{position:absolute;font:300 28px/1 "Newsreader",Georgia,serif;letter-spacing:-.02em}
`;

const SHOTS: Shot[] = [
  {
    id: "music",
    width: 760,
    height: 480,
    tint: "Iris",
    html: soundHTML,
    options: { theme: "light", night: 0.12, fadeIn: false },
    lights: () => [
      {
        type: "point",
        x: 205,
        y: 52,
        height: 300,
        size: 68,
        radius: 790,
        strength: 0.46,
        intensity: 1.4,
      },
      { type: "ambient", strength: 0.26 },
    ],
  },
  {
    id: "travel",
    width: 760,
    height: 480,
    tint: "Glacier",
    html: alpineHTML,
    options: { theme: "light", fadeIn: false },
    lights: () => [
      {
        type: "directional",
        angle: 145,
        elevation: 39,
        softness: 0.5,
        strength: 0.37,
        intensity: 0.83,
      },
      { type: "ambient", strength: 0.23 },
    ],
  },
  {
    id: "pricing",
    width: 520,
    height: 330,
    tint: "Honey",
    html: `
      <div class="stage pricing">
        <h1>Pick a plan</h1>
        <p class="sub">Unlimited projects. Cancel any time.</p>
        <section class="plan" style="left:5%" data-depth="10" data-material="matte">
          <h2>Starter</h2><b>$0</b>
          <ul><li>3 seats</li><li>1 GB</li></ul>
          <button type="button" data-depth="3">Start free</button>
        </section>
        <section class="plan pro" style="left:36%" data-depth="24" data-material="gloss">
          <span class="badge" data-depth="3">Popular</span>
          <h2>Studio</h2><b>$24</b>
          <ul><li>Unlimited seats</li><li>100 GB</li><li>Priority</li></ul>
          <button type="button" data-depth="5" data-material="gloss">Choose Studio</button>
        </section>
        <section class="plan" style="left:67%" data-depth="10" data-material="matte">
          <h2>Team</h2><b>$79</b>
          <ul><li>SSO</li><li>1 TB</li></ul>
          <button type="button" data-depth="3">Talk to us</button>
        </section>
      </div>
      <style>
        ${STAGE_CSS}
        .pricing{background:#121316;color:#eef0f4}
        .pricing h1{left:0;right:0;top:8%;text-align:center;font:600 25px/1 "Segoe UI",sans-serif;letter-spacing:-1px}
        .pricing .sub{position:absolute;left:0;right:0;top:22%;text-align:center;color:#dce1ec;font-size:11px}
        .plan{position:absolute;border-radius:12px;top:34%;width:28%;height:58%;border:1px solid #ffffff14;background:#1d1f24;padding:14px}
        .plan h2{font-size:12px;font-weight:600;color:#eceff4}
        .plan b{display:block;margin-top:6px;font:500 25px/1.1 "Segoe UI",sans-serif;letter-spacing:-1px}
        .plan ul{list-style:none;padding:0;margin-top:9px;color:#e4e7ee;font-size:11px}
        .plan li{padding:3px 0;border-top:1px solid #2b2e35}
        .plan button{position:absolute;left:12px;right:12px;bottom:12px;padding:8px;border:0;border-radius:8px;background:#2a2d34;color:#eef0f4;font-size:10px}
        .pro{background:#23252b;top:30%;height:62%;border:1px solid #f2c14e6b}
        .pro button{background:#f2c14e;color:#1a1712;font-weight:600}
        .badge{position:absolute;right:10px;top:10px;padding:2px 7px;border-radius:999px;background:#f2c14e;color:#1a1712;font-size:8px;font-weight:600}
      </style>`,
    options: { theme: "dark", night: 0.1, floor: { gloss: 0.3 }, quality: "low", fadeIn: false },
    lights: (r) => [
      {
        type: "spot",
        x: r.x + r.w * 0.5,
        y: r.y - r.h * 0.06,
        height: 320,
        target: { x: r.x + r.w * 0.5, y: r.y + r.h * 0.55 },
        cone: 21,
        feather: 0.45,
        strength: 0.33,
        haze: 0.15,

        intensity: 0.95,
      },
      { type: "ambient", strength: 0.32 },
    ],
  },
];

// Match the values used by the live renderer and the copyable example.
function optionsFor(shot: Shot, tint: Tint) {
  const lights = shot.lights({ x: 0, y: 0, w: shot.width, h: shot.height });
  return {
    ...shot.options,
    lights: lights.map((light, index) => (index === 0 ? { ...light, color: TINTS[tint] } : light)),
  };
}

function bootShot(id: ShotId) {
  const siteOrigin = new URL(import.meta.url).origin;
  const shot = SHOTS.find((s) => s.id === id);
  if (!shot) return;
  document.body.insertAdjacentHTML("beforeend", shot.html);
  const stage = document.querySelector<HTMLElement>(".stage");
  if (!stage) return;
  let scene: ReturnType<typeof createScene> | undefined;
  addEventListener("message", (event) => {
    if (event.source !== parent || event.origin !== siteOrigin) return;
    const { galleryRenderer, tint } = event.data ?? {};
    if (galleryRenderer !== "auto" && galleryRenderer !== "off") return;
    if (!Object.hasOwn(TINTS, tint)) return;
    if (galleryRenderer === "off") {
      scene?.destroy();
      scene = undefined;
      stage.dataset.renderer = "off";
      return;
    }
    const options = optionsFor(shot, tint);
    if (scene) {
      scene.setLights(options.lights, { duration: 280 });
      return;
    }
    const next = createScene(options);
    scene = next;
    void next.ready.then((mode) => {
      if (scene === next) stage.dataset.renderer = mode;
    });
  });
  parent.postMessage({ galleryReady: id }, siteOrigin);
}

function srcdocFor(shot: Shot): string {
  // Same module, iframe realm: createScene's overlay binds to this frame.
  const boot = JSON.stringify(new URL(import.meta.url).href);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/>
<style>html,body{margin:0;width:100%;height:100%;background:transparent}</style>
</head><body data-lg-shot="${shot.id}">
<script type="module" src=${boot}></script>
</body></html>`;
}

/** A frame starts well over a screen before it is looked at, and is lit by then. */
const AHEAD = { rootMargin: "1400px" };

function mountGallery(host: HTMLElement) {
  for (const shot of SHOTS) {
    const fig = host.querySelector<HTMLElement>("#" + shot.id)!;
    const viewport = fig.querySelector<HTMLElement>(".lg-viewport")!;
    const frame = fig.querySelector("iframe")!;
    frame.width = String(shot.width);
    frame.inert = true;
    frame.height = String(shot.height);
    const zoom = document.createElement("button");
    zoom.type = "button";
    zoom.className = "zoom";
    zoom.textContent = "Zoom in";
    zoom.setAttribute("aria-pressed", "false");
    zoom.addEventListener("click", () => {
      const expanded = viewport.classList.toggle("expanded");
      zoom.setAttribute("aria-pressed", String(expanded));
      zoom.textContent = expanded ? "Fit to screen" : "Zoom in";
      viewport.tabIndex = expanded ? 0 : -1;
      if (expanded) viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
      else viewport.scrollTo(0, 0);
    });
    viewport.after(zoom);
    viewport.style.aspectRatio = shot.width + "/" + shot.height;
    const controls = fig.querySelector<HTMLElement>(".controls")!;
    controls.innerHTML = `
      <fieldset><legend>Light colour</legend>${Object.entries(TINTS)
        .map(
          ([name, value]) =>
            `<button type="button" data-tint="${name}" style="--tint:${value}">${name}</button>`,
        )
        .join("")}</fieldset>
      <div class="actions">
        <button class="power" type="button" aria-pressed="true">Lighting on</button>
        <button type="button" class="snippet">Copy scene</button>
      </div>
      <output aria-live="polite"></output>`;
    const toggle = controls.querySelector<HTMLButtonElement>(".power")!;
    const buttons = controls.querySelectorAll<HTMLButtonElement>("[data-tint]");
    const result = controls.querySelector("output")!;
    let tint = shot.tint;
    let enabled = true;
    const sync = () => {
      const lit = enabled;
      for (const button of buttons)
        button.setAttribute("aria-pressed", String(button.dataset.tint === tint));
      toggle.setAttribute("aria-pressed", String(lit));
      toggle.textContent = lit ? "Lighting on" : "Lighting off";
      frame.contentWindow?.postMessage(
        { galleryRenderer: lit ? "auto" : "off", tint },
        location.origin,
      );
    };
    for (const button of buttons) {
      button.addEventListener("click", () => {
        tint = button.dataset.tint as Tint;
        enabled = true;
        result.textContent = "";
        sync();
      });
    }
    let timer = 0;
    controls.querySelector(".snippet")!.addEventListener("click", async () => {
      const code = `import { createScene } from "penumbra-light";\n\n// Reference layout: ${shot.width} x ${shot.height} CSS pixels.\nconst scene = createScene(${JSON.stringify(optionsFor(shot, tint), null, 2)});`;
      clearTimeout(timer);
      try {
        await navigator.clipboard.writeText(code);
        result.textContent = tint + " scene copied";
        timer = window.setTimeout(() => {
          result.textContent = "";
        }, 2200);
      } catch {
        const manual = document.createElement("textarea");
        manual.readOnly = true;
        manual.value = code;
        manual.setAttribute("aria-label", "Scene code");
        result.replaceChildren(manual);
        manual.select();
      }
    });
    sync();
    toggle.addEventListener("click", () => {
      enabled = !enabled;
      sync();
    });
    addEventListener("message", (event) => {
      if (
        event.origin === location.origin &&
        event.source === frame.contentWindow &&
        event.data?.galleryReady === shot.id
      )
        sync();
    });

    // Lazy-fill srcdoc when the frame nears the viewport (keeps GPU quiet).
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      frame.srcdoc = srcdocFor(shot);
      io.disconnect();
    }, AHEAD);
    io.observe(fig);

    new ResizeObserver(([entry]) => {
      if (entry) frame.style.transform = `scale(${entry.contentRect.width / shot.width})`;
    }).observe(viewport);
  }
}

/** Whole pages, whose frames are ones to use: their size here, and on a phone (their own layout for one). */
const ROOMS = {
  bar: { source: barPage, wide: [1000, 480], phone: [440, 790] },
  tables: { source: tablesPage, wide: [1000, 480], phone: [440, 1010] },
  records: { source: recordsPage, wide: [1060, 530], phone: [560, 830] },
  radio: { source: radioPage, wide: [850, 570], phone: [400, 720] },
  notebook: { source: notebookPage, wide: [900, 640], phone: [400, 940] },
  pool: { source: poolPage, wide: [1000, 570], phone: [400, 800] },
} as const;

function mountRoom(fig: HTMLElement, { source, wide, phone }: (typeof ROOMS)[keyof typeof ROOMS]) {
  const [width, height] = matchMedia("(max-width: 640px)").matches ? phone : wide;
  const page = new DOMParser().parseFromString(source, "text/html");
  // Its own script, if it has one (the module only starts Penumbra).
  const script = page.querySelector("script:not([type])")?.outerHTML ?? "";
  const css = page.querySelector("style")?.textContent ?? "";
  const scene = page.querySelector("penumbra-scene");
  const viewport = fig.querySelector<HTMLElement>(".lg-viewport");
  const frame = fig.querySelector("iframe");
  const controls = fig.querySelector<HTMLElement>(".controls");
  if (!scene || !viewport || !frame || !controls) return;
  frame.width = String(width);
  frame.height = String(height);
  viewport.style.aspectRatio = `${width}/${height}`;
  controls.innerHTML = `<div class="actions"><button type="button" class="snippet">Copy the page</button></div>
    <output aria-live="polite"></output>`;
  const result = controls.querySelector("output");
  controls.querySelector(".snippet")?.addEventListener("click", async () => {
    // From the first column, as it is in the file.
    const markup = `${scene.outerHTML}${script && `\n    ${script}`}`.replace(/\n {4}/g, "\n");
    const code = `<style>${css.replace(/\n {4}/g, "\n")}</style>\n${markup}\n<script type="module">\n  import "penumbra-light/element";\n</script>\n`;
    try {
      await navigator.clipboard.writeText(code);
      if (result) result.textContent = "Page copied";
    } catch {
      if (result) result.textContent = "Copying isn't allowed here";
    }
  });
  const boot = JSON.stringify(new URL(import.meta.url).href);
  const io = new IntersectionObserver(([e]) => {
    if (!e?.isIntersecting) return;
    frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><style>${css}</style></head><body data-lg-room>${scene.outerHTML}${script}<script type="module" src=${boot}></script></body></html>`;
    io.disconnect();
  }, AHEAD);
  io.observe(fig);
  new ResizeObserver(([entry]) => {
    if (entry) frame.style.transform = `scale(${entry.contentRect.width / width})`;
  }).observe(viewport);
}

const shotId = document.body.dataset.lgShot as ShotId | undefined;
if (shotId) bootShot(shotId);
else if (document.body.dataset.lgRoom !== undefined) void import("penumbra-light/element");
else {
  const host = document.querySelector<HTMLElement>("#gallery");
  if (host) mountGallery(host);
  for (const [id, room] of Object.entries(ROOMS)) {
    const fig = host?.querySelector<HTMLElement>(`#${id}`);
    if (fig) mountRoom(fig, room);
  }
}
