import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

// `npx penumbra-light check <url>` (roadmap 29.4): opens a page that runs
// Penumbra with the project's own Playwright and compares its text with the
// lighting on and off.
const bin = join(import.meta.dirname, "../../../packages/core/bin/penumbra-light.js");
// Not spawnSync: that would stop this process, and a preview server it owns.
const check = (...args: string[]) =>
  new Promise<{ status: number | null; out: string; err: string }>((done) => {
    const child = spawn(process.execPath, [bin, "check", ...args], {
      cwd: join(import.meta.dirname, ".."),
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => {
      out += d;
    });
    child.stderr.on("data", (d) => {
      err += d;
    });
    child.on("close", (status) => done({ status, out, err }));
  });

test("the checker finds text a page's lighting leaves in the dark", async ({ baseURL }) => {
  // A dark room lit only by a flashlight resting in the middle.
  const r = await check(`${baseURL}/scenarios.html?s=flashlight&renderer=css`, "--json");
  expect(r.err).toBe("");
  expect(r.status).toBe(2);
  const all = JSON.parse(r.out) as { text?: string; before: number; after: number }[];
  const found = all.filter((f) => f.text !== undefined);
  expect(found.length).toBeGreaterThan(0);
  for (const f of found) expect(f.after).toBeLessThan(f.before);
});

test("the checker passes a readable page, and says when a page has no scene", async ({
  baseURL,
}) => {
  const good = await check(`${baseURL}/fixture.html?renderer=css`);
  expect(good.err).toBe("");
  expect(good.out).toContain("all readable");
  expect(good.status).toBe(0);
  const none = await check(`${baseURL}/docs/install.html`);
  expect(none.status).toBe(1);
  expect(none.err).toContain("no Penumbra scene");
});

test("it names lit elements with a shadow of their own, from any stylesheet", async () => {
  const dist = join(import.meta.dirname, "../../../packages/core/dist");
  const html = `<!doctype html><title>Shop</title><body style="background:#eee">
    <style>@layer utilities { .soft { box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1) }
      .ring { box-shadow: 0 0 0 2px #000 } }</style>
    <div class="card soft" data-depth="8">One</div><div class="card soft" data-depth="8">Two</div>
    <div class="card ring" data-depth="8">Three</div><div class="card" data-depth="8">Four</div>
    <div class="flat soft">Not lit</div>
    <x-card data-depth="8">Five</x-card>
    <script>
      customElements.define("x-card", class extends HTMLElement {
        connectedCallback() {
          this.attachShadow({ mode: "open" }).innerHTML =
            "<style>:host { display: block } div { background: #fff; box-shadow: 0 1px 2px #0003 }</style>" +
            "<div><slot></slot></div><p data-depth='4' style='background:#fff;margin:0'>Six</p>";
        }
      });
    </script>
    <script type="module">
      import { createScene } from "/pen/index.js";
      createScene({ renderer: "css" });
    </script>`;
  const server = createServer(async (req, res) => {
    const file = /^\/pen\/([\w.-]+)$/.exec(req.url ?? "")?.[1];
    res.setHeader("content-type", file ? "text/javascript" : "text/html");
    res.end(file ? await readFile(join(dist, file)) : html);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  try {
    const { port } = server.address() as AddressInfo;
    const r = await check(`http://127.0.0.1:${port}/`, "--json");
    expect(r.err).toBe("");
    expect(JSON.parse(r.out)).toEqual([
      { element: "div.card.soft", shadow: "rgba(0, 0, 0, 0.1) 0px 10px 15px -3px" },
      { element: "x-card", shadow: "rgba(0, 0, 0, 0.2) 0px 1px 2px 0px" },
    ]);
  } finally {
    server.close();
  }
});
