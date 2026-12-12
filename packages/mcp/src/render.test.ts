import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { asDocument, bundleFile, distDir, launchOptions, renderPreview } from "./render.ts";

describe("bundleFile", () => {
  it("maps bundle requests into the dist folder", () => {
    expect(bundleFile("/d", "/__penumbra__/index.js")).toBe(join("/d", "index.js"));
    expect(bundleFile("/d", "/app/__penumbra__/scene-x.js")).toBe(join("/d", "scene-x.js"));
  });

  it("never leaves it", () => {
    expect(bundleFile("/d", "/__penumbra__/../secret")).toBeNull();
    expect(bundleFile("/d", "/__penumbra__/a/../../secret")).toBeNull();
    expect(bundleFile("/d", "/__penumbra__/")).toBeNull();
    expect(bundleFile("/d", "/elsewhere.js")).toBeNull();
  });
});

describe("asDocument", () => {
  it("wraps a fragment, keeps a document", () => {
    expect(asDocument("<p>hi</p>")).toMatch(/^<!doctype html>.*<body><p>hi<\/p><\/body>/);
    const doc = "<!doctype html><html><body>x</body></html>";
    expect(asDocument(doc)).toBe(doc);
  });
});

describe("launchOptions", () => {
  it("adds SwiftShader only for software", () => {
    expect(launchOptions(false).args).toEqual(["--enable-unsafe-webgpu"]);
    expect(launchOptions(true).args).toContain("--use-webgpu-adapter=swiftshader");
  });

  it("treats an http page's origin as secure, for WebGPU", () => {
    expect(launchOptions(false, "http://192.168.1.4:5173/app").args).toContain(
      "--unsafely-treat-insecure-origin-as-secure=http://192.168.1.4:5173",
    );
    expect(launchOptions(false, "https://example.com").args).toHaveLength(1);
  });
});

describe("renderPreview", () => {
  it("rejects a missing or doubled target and non-http urls", async () => {
    await expect(renderPreview({})).rejects.toThrow(/exactly one/);
    await expect(renderPreview({ url: "http://a", html: "x" })).rejects.toThrow(/exactly one/);
    await expect(renderPreview({ url: "file:///etc/passwd" })).rejects.toThrow(/http/);
  });

  // Needs penumbra-light built (pnpm --filter penumbra-light build) and a
  // browser: it lights a small page in software WebGPU.
  it.runIf(existsSync(join(distDir(), "index.js")))(
    "lights a page: heights by role, two different screenshots",
    async () => {
      const r = await renderPreview({
        html: `<style>body{margin:0;background:#f4f1ec;font:16px sans-serif}
          .card{position:absolute;left:80px;top:80px;width:240px;height:140px;background:#fff;border-radius:12px;padding:16px}
          button{position:absolute;left:400px;top:120px;padding:12px 20px;border:0;border-radius:8px;background:#fff}</style>
          <div class="card">A card</div><button type="button">A button</button>`,
        width: 640,
        height: 360,
        software: true,
      });
      expect(r.mode).toBe("webgpu");
      expect(r.marked).toBe(2);
      expect(r.slabs).toBe(2);
      expect(r.before.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a"); // PNG
      expect(r.after.equals(r.before)).toBe(false);
    },
    60_000,
  );

  // Roadmap 23.4: an animated light (dust in a spotlight, a flickering
  // lamp) asks for a frame every 33 ms, and a software frame takes about a
  // second, so a preview that let the clock run waited behind the GPU. The
  // held clock draws only the frames it needs. Measured at 1280 × 800 with
  // a 4 s settle: before, the animated page took 1.9× the still one's time
  // (8.3 s vs 4.4 s); held, 1.2×, and up to 1.37× on a slower host (Phase 24
  // checkpoint: the animated page's frames cost more to shade). Bound: 1.6×,
  // well under the old 1.9×, and it is still lit.
  it.runIf(existsSync(join(distDir(), "index.js")))(
    "previews an animated page as fast as a still one",
    async () => {
      const html = `<style>body{margin:0;background:#f4f1ec;font:16px sans-serif}
        .card{position:absolute;left:80px;top:80px;width:240px;height:140px;background:#fff;border-radius:12px;padding:16px}</style>
        <div class="card" data-depth="16">A card</div>`;
      const spot = { type: "spot", x: 320, y: 40, height: 260, cone: 40, haze: 0.6 };
      const time = async (lights: unknown[]) => {
        const t = performance.now();
        const r = await renderPreview({
          html,
          width: 1280,
          height: 800,
          software: true,
          settle: 4000,
          options: { lights },
        });
        return { ms: performance.now() - t, r };
      };
      const still = await time([spot]);
      const moving = await time([
        { ...spot, dust: 0.8 },
        { type: "point", x: 500, y: 300, height: 120, flicker: 1 },
      ]);
      expect(moving.r.mode).toBe("webgpu");
      expect(moving.r.after.equals(moving.r.before)).toBe(false);
      expect(moving.ms).toBeLessThan(1.6 * still.ms);
    },
    120_000,
  );
});
