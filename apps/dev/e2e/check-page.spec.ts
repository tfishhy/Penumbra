import { spawn } from "node:child_process";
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
  const found = JSON.parse(r.out) as { text: string; before: number; after: number }[];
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
