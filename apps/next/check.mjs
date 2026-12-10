// Next.js check for penumbra-light/react (roadmap 6.5). Builds the app,
// starts it, and drives it in Chromium with software WebGPU:
//   1. server rendering: the HTML has the lit markup (data-depth) and no
//      canvas, so nothing about the engine runs on the server;
//   2. after hydration the scene runs on WebGPU and the card casts a shadow;
//   3. client-side navigation to /about destroys the home page's scene and
//      starts a new one (one canvas, the new page's elements and preset);
//   4. no errors in the console, on either page.
// Exits non-zero on any failure. Not run in CI.
import { execFileSync, spawn } from "node:child_process";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 3101;
const base = `http://localhost:${PORT}`;
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

if (!process.argv.includes("--no-build")) {
  console.log("next build…");
  execFileSync("pnpm", ["exec", "next", "build"], { cwd: here, stdio: "inherit" });
}
const server = spawn("pnpm", ["exec", "next", "start", "-p", String(PORT)], {
  cwd: here,
  stdio: "ignore",
  detached: true,
});
const stop = () => {
  try {
    process.kill(-server.pid);
  } catch {
    // already gone
  }
};
process.on("exit", stop);

const deadline = Date.now() + 30_000;
for (;;) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    // not up yet
  }
  if (Date.now() > deadline) throw new Error("next start did not come up");
  await new Promise((r) => setTimeout(r, 300));
}

// 1. Server rendering.
const html = await (await fetch(base)).text();
check(
  /data-depth="12"/.test(html) && /data-material="gloss"/.test(html),
  "server HTML has the lit markup",
);
check(!/<canvas/.test(html), "server HTML has no canvas");

const browser = await chromium.launch({
  args: [
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan",
    "--use-angle=vulkan",
    "--use-vulkan=swiftshader",
    "--use-webgpu-adapter=swiftshader",
  ],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));

  // 2. Hydration and lighting.
  await page.goto(base);
  await page.locator("#status[data-state='ready']").waitFor({ timeout: 30_000 });
  const mode = await page.locator("#status").getAttribute("data-mode");
  check(mode === "webgpu", `home page scene runs on WebGPU (${mode})`);
  await page.waitForTimeout(1500);
  const card = await page.locator("#card").boundingBox();
  const lum = async (x, y) => {
    const png = (await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString("base64");
    return page.evaluate(async (png) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${png}`)).blob(),
      );
      const ctx = new OffscreenCanvas(1, 1).getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    }, png);
  };
  const shadow = await lum(card.x + card.width + 6, card.y + card.height - 10);
  const open = await lum(card.x + card.width + 200, card.y + card.height + 120);
  check(open - shadow > 20, `the card casts a shadow (beside it ${shadow}, open page ${open})`);
  await page.screenshot({ path: `${here}/check-home.png` });
  const homeSlabs = await page.evaluate(() => window.penumbra.stats().slabs);
  check(homeSlabs === 2, `home page lights its 2 elements (${homeSlabs})`);

  // 3. Client-side navigation: a new provider, a new scene.
  const homeScene = await page.evaluate(() => {
    window.__home = window.penumbra;
    return true;
  });
  await page.click("#to-about");
  await page.waitForURL(`${base}/about`);
  await page.locator("#about-card").waitFor();
  await page.waitForFunction(() => window.penumbra && window.penumbra !== window.__home, null, {
    timeout: 30_000,
  });
  await page.locator("#status[data-state='ready']").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  const about = await page.evaluate(() => ({
    oldMode: window.__home.mode,
    slabs: window.penumbra.stats().slabs,
    canvases: document.querySelectorAll("canvas").length,
  }));
  check(
    homeScene && about.oldMode === "none",
    `the home page's scene was destroyed (${about.oldMode})`,
  );
  check(about.slabs === 1, `/about lights its 1 element (${about.slabs})`);
  check(about.canvases === 1, `one overlay canvas after navigating (${about.canvases})`);

  // 4. Errors.
  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await page.screenshot({ path: `${here}/check-about.png` });
} finally {
  await browser.close();
  stop();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nAll Next.js checks passed.");
