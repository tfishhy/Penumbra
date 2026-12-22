import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DIRECTIONS } from "../../core/src/design.ts";
import {
  asDocument,
  bundleFile,
  distDir,
  launchOptions,
  renderPreview,
  sceneFor,
} from "./render.ts";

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

describe("sceneFor", () => {
  it("lets the caller's options win over the direction, then applies moves", () => {
    const o = sceneFor({ direction: "blinds", options: { night: 0.5 }, moves: ["darker"] }, null);
    expect(o.night).toBe(0.7);
    expect(o.theme).toBe("dark");
    expect(sceneFor({ options: { preset: "studio" } }, null)).toEqual({ preset: "studio" });
    expect(() => sceneFor({ direction: "disco" }, null)).toThrow(/disco/);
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

  // Roadmap 28.6: a direction aimed at the page's own hero, and
  // text the light leaves unreadable reported with where it is.
  it.runIf(existsSync(join(distDir(), "index.js")))(
    "aims a direction at the page's hero and reports text lost in the dark",
    async () => {
      const page = {
        html: `<style>body{margin:0;background:#39434a;color:#aab4ba;font:16px sans-serif}
          div,p{position:absolute;margin:0}
          #big{left:60px;top:60px;width:220px;height:120px;background:#8e2419;color:#fff;padding:12px}
          #small{left:460px;top:80px;width:90px;height:60px;background:#46525a}
          p{left:470px;top:320px}</style>
          <div id="big" data-depth="20">Opening night</div>
          <div id="small" data-depth="6"></div><p>Small print in the corner</p>`,
        width: 640,
        height: 360,
        software: true,
      };
      const lit = await renderPreview({ ...page, direction: "follow-spot" });
      expect(lit.hero).toMatchObject({ x: 60, y: 60 });
      expect((lit.options.lights as { target: unknown }[])[0]?.target).toEqual({ x: 182, y: 132 });
      expect(lit.dim.map((d) => d.text)).toEqual(["Small print in the corner"]);
      expect(lit.dim[0]?.after).toBeLessThan(4.5);
      expect(lit.dim[0]?.before).toBeGreaterThanOrEqual(4.5);
      const day = await renderPreview({ ...page, options: { theme: "light" } });
      expect(day.dim).toEqual([]);
    },
    60_000,
  );

  // Every dark direction keeps a page's text readable, away from its light
  // too: when first written, the eclipse took a card's label from 9.9:1 to
  // 1.8:1 and the spotlight left the cards outside it at 2.1:1.
  it.runIf(existsSync(join(distDir(), "index.js"))).each(
    // Also in a colour of one's own (30.2), the hardest there is: deep blue
    // gives the least light of any, and a sign or a spotlight in teal lit
    // the surface under white text to 3.8:1 before it was dimmed.
    DIRECTIONS.filter((d) => d.page === "dark").flatMap((d) => [
      [d.id, "its own colours"],
      [d.id, d.chosen ? "#0ea5b7" : "#1f3fff"],
    ]),
  )(
    "%s in %s leaves no text in the dark",
    async (id, accent) => {
      const attrs = (role: string) =>
        Object.entries(DIRECTIONS.find((d) => d.id === id)?.elements[role] ?? {})
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ");
      const card = (name: string) => `<div class="c" ${attrs("card")}><b>${name}</b></div>`;
      const r = await renderPreview({
        html: `<style>*{box-sizing:border-box}body{margin:0;background:#30363b;color:#fff;font:16px sans-serif}
          .hero{margin:50px auto 40px;width:420px;height:200px;padding:30px;border-radius:16px;background:#22282d}
          .r{display:flex;gap:24px;width:640px;margin:auto}.c{flex:1;padding:16px;border-radius:12px;background:#22282d}</style>
          <section class="hero" ${attrs("hero")}>The one thing</section>
          <div class="r">${card("One")}${card("Two")}${card("Three")}</div>`,
        width: 760,
        height: 480,
        software: true,
        direction: id,
        ...(accent?.startsWith("#") ? { accent } : {}),
      });
      expect(r.mode).toBe("webgpu");
      expect(r.dim).toEqual([]);
    },
    60_000,
  );

  // Roadmap 42.1: a preview is of the page once its lights are on.
  it.runIf(existsSync(join(distDir(), "index.js")))(
    "shows lights on that would still be coming on, or waiting to be seen",
    async () => {
      const page = (start: string, more: string) => `<style>body{margin:0;background:#15151a}
        b{position:absolute;left:60px;top:60px;width:160px;height:60px;background:#ff4fa0}</style>
        <b data-depth="8" data-light="#ff4fa0" ${start}></b>
        <div style="position:absolute;left:300px;top:40px;width:40px;height:20px"><penumbra-light radius="200" color="#40a0ff" ${more}></penumbra-light></div>`;
      const view = (html: string, startUp?: string) =>
        renderPreview({
          html,
          width: 420,
          height: 200,
          software: true,
          options: {
            theme: "dark",
            lights: [
              { type: "ambient", strength: 0.3 },
              { type: "point", x: 380, y: 160, radius: 120, startUp, delay: 9000 },
            ],
          },
        });
      const [on, starting] = [
        await view(page("", "")),
        await view(
          page('data-light-start="neon 4000 view"', 'start-up="bulb" delay="5000" when="view"'),
          "fade",
        ),
      ];
      expect(starting.after.equals(on.after)).toBe(true);
      // And <penumbra-light> is there at all: without it the page differs.
      const without = await view(page("", 'off=""'));
      expect(without.after.equals(on.after)).toBe(false);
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
