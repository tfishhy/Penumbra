import { createOverlay } from "penumbra";

const status = document.querySelector<HTMLOutputElement>("#status");
const button = document.querySelector<HTMLButtonElement>("#click-me");

// Proves pointer events pass through the overlay to the real HTML.
let clicks = 0;
button?.addEventListener("click", () => {
  clicks += 1;
  button.textContent = `Clicked ${clicks} times`;
});

const debug = new URLSearchParams(location.search).has("debug");

const overlay = await createOverlay({
  // Premultiplied alpha: a 25%-opaque magenta is (0.25, 0, 0.25, 0.25).
  ...(debug && { clearColor: { r: 0.25, g: 0, b: 0.25, a: 0.25 } }),
});

if (status) {
  status.textContent = overlay
    ? `WebGPU ready (${overlay.format})`
    : "WebGPU unavailable: overlay disabled";
  status.dataset.state = overlay ? "ready" : "unavailable";
}
