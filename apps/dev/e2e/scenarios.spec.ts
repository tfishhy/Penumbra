import { expect, test } from "@playwright/test";
import { type Rgb, samplePixels, waitForScene } from "./pixels.ts";

// The scenarios page (roadmap 9.10): one ordinary page lit seventeen ways,
// each built only from Penumbra's tools. Each scenario is checked on the cue
// that makes it read as itself (docs/LIGHTING_SCENARIOS.md), against the
// same page with Penumbra off where it helps.

const W = 1280;
const H = 800;
test.use({ viewport: { width: W, height: H } });

// Spots on the page, as fractions of the viewport.
const SPOTS = {
  cursor: [0.3, 0.92], // where the flashlight test points
  tl: [0.03, 0.12],
  tr: [0.97, 0.12],
  ml: [0.03, 0.5],
  mr: [0.97, 0.5],
  bl: [0.03, 0.97],
  bc: [0.5, 0.97],
  br: [0.97, 0.97],
  mid: [0.5, 0.5], // under the hero's shadow
  q1: [0.25, 0.45], // on the hero card
  gap: [0.5, 0.88],
  candle: [0.62, 0.97],
} as const;
type Spot = keyof typeof SPOTS;
type Px = Record<Spot, Rgb>;

const lum = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const warmth = ([r, , b]: Rgb) => r - b;
// Bare page spots, for patterns.
const BARE: Spot[] = ["tl", "tr", "ml", "mr", "bl", "bc", "br", "gap", "candle"];
const range = (px: Px) => {
  const l = BARE.map((s) => lum(px[s]));
  return Math.max(...l) - Math.min(...l);
};

const sample = async (page: import("@playwright/test").Page, query: string): Promise<Px> => {
  // Water ripples and leaves sway: held still, their pattern is the same on
  // every run (moving, a few spots can all be as bright for a moment).
  if (/^s=(pool|leaves)/.test(query)) await page.emulateMedia({ reducedMotion: "reduce" });
  await waitForScene(page, `/scenarios.html?${query}`);
  if (query.startsWith("s=flashlight") || query.startsWith("s=stage")) {
    await page.mouse.move(0.3 * W, 0.92 * H);
  }
  await page.waitForTimeout(1200);
  const names = Object.keys(SPOTS) as Spot[];
  const points = names.map((n) => {
    const [fx, fy] = SPOTS[n];
    return [Math.round(fx * W), Math.min(Math.round(fy * H), H - 2)] as [number, number];
  });
  const px = await samplePixels(page, points);
  return Object.fromEntries(names.map((n, i) => [n, px[i]])) as Px;
};

// name → [the cue, its check (on, off)]
const CUES: Record<string, [string, (on: Px, off: Px) => void]> = {
  day: [
    "the hero casts a soft shadow",
    (on, off) => expect(lum(off.mid) - lum(on.mid)).toBeGreaterThan(30),
  ],
  lamp: [
    "a warm pool by the lamp, the far side dark",
    (on) => {
      expect(lum(on.ml) - lum(on.tr)).toBeGreaterThan(80);
      expect(warmth(on.ml)).toBeGreaterThan(60);
    },
  ],
  screen: [
    "a cool glow rising from the bottom edge",
    (on) => {
      expect(lum(on.bc) - lum(on.tl)).toBeGreaterThan(40);
      expect(on.bc[2]).toBeGreaterThanOrEqual(on.bc[0]);
    },
  ],
  window: [
    "warm side light",
    (on, off) => expect(warmth(on.ml) - warmth(off.ml)).toBeGreaterThan(10),
  ],
  panes: [
    "the window's panes on the page",
    (on, off) => {
      expect(range(on)).toBeGreaterThan(50);
      expect(range(off)).toBeLessThan(5);
    },
  ],
  blinds: ["slats of light", (on) => expect(range(on)).toBeGreaterThan(50)],
  leaves: ["dappled light", (on) => expect(range(on)).toBeGreaterThan(50)],
  pool: [
    "light off water",
    (on) => expect(range(on)).toBeGreaterThan(15),
  ],
  candle: [
    "a small warm pool at the candle, darkness around",
    (on) => {
      expect(lum(on.candle) - lum(on.tl)).toBeGreaterThan(100);
      expect(warmth(on.candle)).toBeGreaterThan(60);
    },
  ],
  studio: [
    "a big soft shadow",
    (on, off) => expect(lum(off.mid) - lum(on.mid)).toBeGreaterThan(40),
  ],
  golden: [
    "warm light, cool shade",
    (on, off) => {
      expect(warmth(on.tr) - warmth(off.tr)).toBeGreaterThan(8);
      expect(-warmth(on.q1) - -warmth(off.q1)).toBeGreaterThan(20);
    },
  ],
  moon: [
    "a dim blue light on a dark page, with shadows",
    (on, off) => {
      expect(lum(on.tl) - lum(off.tl)).toBeGreaterThan(10);
      expect(lum(on.tl) - lum(on.mid)).toBeGreaterThan(15);
      expect(on.tl[2]).toBeGreaterThan(on.tl[0]);
    },
  ],
  neon: [
    "magenta on the left, cyan on the right",
    (on) => {
      expect(on.ml[0] - on.ml[1]).toBeGreaterThan(50);
      expect(on.mr[1] - on.mr[0]).toBeGreaterThan(50);
    },
  ],
  gallery: [
    "pools under the spots, dark between",
    (on) => expect(lum(on.q1) - lum(on.tl)).toBeGreaterThan(60),
  ],
  stage: [
    "a pool on the performer (the pointer), dark around",
    (on) => expect(lum(on.cursor) - lum(on.tl)).toBeGreaterThan(40),
  ],
  flashlight: [
    "light where it points, dark elsewhere",
    (on) => expect(lum(on.cursor) - lum(on.tl)).toBeGreaterThan(80),
  ],
  fire: [
    "a warm glow from below",
    (on) => {
      expect(lum(on.bc) - lum(on.tl)).toBeGreaterThan(100);
      expect(warmth(on.bc)).toBeGreaterThan(80);
    },
  ],
};

for (const [name, [cue, check]] of Object.entries(CUES)) {
  test(`scenario ${name}: ${cue}`, async ({ page }) => {
    const off = await sample(page, `s=${name}&off`);
    const on = await sample(page, `s=${name}`);
    test.info().annotations.push({
      type: name,
      description: (Object.keys(SPOTS) as Spot[]).map((s) => `${s} ${on[s].join(",")}`).join(" · "),
    });
    check(on, off);
  });
}

test("the scenarios page lists every scenario, and Off turns Penumbra off", async ({ page }) => {
  await waitForScene(page, "/scenarios.html?s=golden");
  const options = await page
    .locator("#pick option")
    .evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  expect(options.sort()).toEqual(Object.keys(CUES).sort());
  await page.locator("#off").check();
  await expect(page).toHaveURL(/off/);
  await expect(page.locator("canvas")).toHaveCount(0);
});
