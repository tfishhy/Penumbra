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
});
