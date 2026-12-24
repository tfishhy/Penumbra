/**
 * Consumer smoke test: the M5 exit criterion ("npm i into a fresh Vite app
 * works in < 5 lines"), automated.
 *
 * 1. Build penumbra-light and `pnpm pack` it: the exact tarball npm would get
 *    (publishConfig applied, only the "files" list).
 * 2. Write a fresh Vite app in a temp folder, outside this workspace, so no
 *    workspace link or hoisted dependency can hide a packaging bug.
 * 3. `npm install` the tarball, as a user would, and type-check the app
 *    against the published .d.ts files.
 * 4. `vite build` + `vite preview`, open it in Chromium with software WebGPU
 *    and check that the card casts a shadow.
 *
 *   pnpm --filter @penumbra/dev smoke [--keep]
 */
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const here = dirname(fileURLToPath(import.meta.url));
const core = resolve(here, "../../../packages/core");
const keep = process.argv.includes("--keep");
const PORT = 4190;
/** Terminal colour codes (ESC [ … m). */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

function run(cmd: string, args: string[], cwd: string) {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}

const dir = mkdtempSync(join(tmpdir(), "penumbra-smoke-"));
console.log(`smoke app: ${dir}`);

run("pnpm", ["build"], core);
run("pnpm", ["pack", "--pack-destination", dir], core);
const tarball = readdirSync(dir).find((f) => f.endsWith(".tgz"));
if (!tarball) throw new Error("pnpm pack wrote no tarball");

// The app. What a user writes is index.html's card and the two lines of main.ts.
const files: Record<string, string> = {
  "package.json": JSON.stringify(
    {
      name: "penumbra-smoke",
      private: true,
      type: "module",
      dependencies: { "penumbra-light": `file:./${tarball}` },
      devDependencies: { vite: "^8.4.2", typescript: "^7.0.2" },
    },
    null,
    2,
  ),
  "tsconfig.json": JSON.stringify({
    compilerOptions: {
      target: "es2022",
      module: "esnext",
      moduleResolution: "bundler",
      strict: true,
      noEmit: true,
      lib: ["es2022", "dom"], // TypeScript's DOM lib includes WebGPU
    },
    include: ["main.ts"],
  }),
  "index.html": `<!doctype html>
<html>
  <body style="margin: 0; background: #f4f1ea">
    <div data-depth="12" style="position: absolute; left: 100px; top: 100px; width: 200px; height: 120px; border-radius: 16px; background: white">
      A card
    </div>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
`,
  "main.ts": `import { createScene } from "penumbra-light";
const scene = createScene();
Object.assign(window, { scene }); // for the test below, not needed by users
`,
};
for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);

run("npm", ["install", "--no-audit", "--no-fund", "--loglevel=error"], dir);
run("npx", ["tsc", "-p", "."], dir);
run("npx", ["vite", "build"], dir);

const server = spawn(
  "npx",
  ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  {
    cwd: dir,
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, NO_COLOR: "1" },
    detached: true,
  },
);
// Ready once vite prints its URL. (Polling with fetch() would go through
// HTTP_PROXY where one is set, and never reach a local server.)
const listening = new Promise<void>((ok, fail) => {
  let out = "";
  server.stdout?.on("data", (chunk: Buffer) => {
    // Strip colour codes: vite colours its output on CI runners.
    out += chunk.toString().replace(ANSI, "");
    if (out.includes(`127.0.0.1:${PORT}`)) ok();
  });
  server.on("exit", (code) => fail(new Error(`vite preview exited (${code})`)));
  setTimeout(() => fail(new Error("vite preview never started")), 30_000);
});
let failed = false;
try {
  await listening;
  // Same flags as playwright.config.ts: software WebGPU (SwiftShader).
  const browser = await chromium.launch({
    args: [
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan",
      `--use-angle=${process.env.PW_ANGLE || "vulkan"}`,
      "--use-vulkan=swiftshader",
      "--use-webgpu-adapter=swiftshader",
    ],
  });
  const page = await browser.newPage({ viewport: { width: 600, height: 400 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/`);
  const mode = await page.evaluate(
    () => (window as unknown as { scene: { ready: Promise<string> } }).scene.ready,
  );
  await page.waitForTimeout(500); // a few frames
  // The sun shines from the upper left by default: compare a point just below
  // the card's bottom edge with the open page far from it.
  const [under, open] = await luminance(page, [
    [200, 228],
    [500, 350],
  ]);
  await page.screenshot({ path: join(dir, "smoke.png") });
  await browser.close();

  console.log(`mode ${mode}; luminance under the card ${under}, open page ${open}`);
  if (errors.length) throw new Error(`page errors: ${errors.join("; ")}`);
  if (mode !== "webgpu") throw new Error(`expected mode "webgpu", got "${mode}"`);
  if (!(under !== undefined && open !== undefined && under < open - 10))
    throw new Error("no shadow under the card");
  console.log("smoke test passed");
} catch (e) {
  failed = true;
  console.error(e);
  console.error(`screenshot and app kept in ${dir}`);
} finally {
  if (server.pid) process.kill(-server.pid); // the whole npx → vite group
}
if (!failed && !keep) rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);

/** Mean of R, G, B at CSS-pixel points (viewport scale 1). */
async function luminance(
  page: import("@playwright/test").Page,
  points: [number, number][],
): Promise<(number | undefined)[]> {
  const png = (await page.screenshot()).toString("base64");
  return page.evaluate(
    async ({ png, points }) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${png}`)).blob(),
      );
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => {
        const [r = 0, g = 0, b = 0] = ctx.getImageData(x, y, 1, 1).data;
        return (r + g + b) / 3;
      });
    },
    { png, points },
  );
}
