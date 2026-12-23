import { describe, expect, it } from "vitest";
import {
  applyMoves,
  composeDirection,
  critiqueScene,
  type DesignOptions,
  DIRECTIONS,
  lintHtml,
  MOVES,
  readableMarkup,
} from "./design.ts";
import { inHue } from "./design-accent.ts";
import { hueOf } from "./design-critique.ts";
import { MAX_LIGHTS, resolveLight } from "./light.ts";
import { MATERIAL_NAMES, parseColor } from "./material.ts";

const frame = { width: 1280, height: 800, hero: { x: 340, y: 220, width: 600, height: 320 } };
const rules = (o: DesignOptions) => critiqueScene(o).map((f) => f.rule);
const lint = (html: string) => lintHtml(html).map((f) => f.rule);

describe("directions", () => {
  it.each(DIRECTIONS.map((d) => [d.id, d] as const))("%s holds up to its own critique", (_, d) => {
    const o = d.compose(frame);
    expect(rules(o)).toEqual([]);
    expect(o.lights?.length).toBeLessThanOrEqual(MAX_LIGHTS);
    expect(o.theme).toBe(d.page);
    expect(JSON.parse(JSON.stringify(o))).toEqual(o); // plain JSON, for agents
    for (const attrs of Object.values(d.elements)) {
      const m = attrs["data-material"];
      if (m) expect(MATERIAL_NAMES).toContain(m);
    }
  });

  it("have markup that passes the lint", () => {
    for (const d of DIRECTIONS) {
      const attrs = (role: string) =>
        Object.entries(d.elements[role] ?? {})
          .map(([k, v]) => `${k}="${v}"`)
          .join(" ");
      const html = `<section ${attrs("hero")}></section><article ${attrs("card")}></article><button ${attrs("button")}>Go</button><h1 ${attrs("word")}>Open</h1>`;
      const serious = lintHtml(html).filter((f) => f.severity !== "info");
      expect(serious, d.id).toEqual([]);
    }
  });

  it("aim at the page's hero, wherever it is", () => {
    const left = composeDirection("follow-spot", frame)?.options.lights?.[0];
    const right = composeDirection("follow-spot", {
      ...frame,
      hero: { x: 800, y: 500, width: 200, height: 100 },
    })?.options.lights?.[0];
    expect(left?.type === "spot" && left.target).toEqual({ x: 640, y: 380 });
    expect(right?.type === "spot" && right.target).toEqual({ x: 900, y: 550 });
    // A small hero gets a tighter beam.
    if (left?.type !== "spot" || right?.type !== "spot") throw new Error("not spots");
    expect(right.cone ?? 0).toBeLessThan(left.cone ?? 0);
  });

  describe("in a colour of one's own", () => {
    const ACCENTS = ["#e5484d", "#ffb224", "#30a46c", "#0ea5b7", "#1f3fff", "#8e4ec6"];
    const hue = (c: string) => {
      const [r, g, b] = parseColor(c) ?? [0, 0, 0];
      const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
      const h =
        hi === r
          ? ((g - b) / (hi - lo) + 6) % 6
          : hi === g
            ? (b - r) / (hi - lo) + 2
            : (r - g) / (hi - lo) + 4;
      return h * 60;
    };
    const apart = (a: string, b: string) => Math.abs(((hue(a) - hue(b) + 540) % 360) - 180);
    it.each(DIRECTIONS.map((d) => d.id))("%s takes six colours and holds up", (id) => {
      const plain = composeDirection(id, frame);
      for (const accent of ACCENTS) {
        const c = composeDirection(id, { ...frame, accent });
        if (!c || !plain) throw new Error("not composed");
        // (Purple is flagged as a cliché, unless it is the page's own colour.)
        expect(
          rules(c.options).filter((r) => r !== "purple-glow"),
          accent,
        ).toEqual([]);
        const chosen = c.direction.chosen ?? [];
        c.options.lights?.forEach((l, i) => {
          const was = plain.options.lights?.[i];
          // The colour is all that changes, and where it does it is the accent's.
          // (And the first of those it goes through.)
          expect({ ...l, color: 0, colors: 0 }).toEqual({ ...was, color: 0, colors: 0 });
          if (l.color !== was?.color) expect(apart(l.color ?? "", accent)).toBeLessThan(4);
          if (chosen.includes(i)) expect(l.color).not.toBe(was?.color);
          else if (l.type !== "ambient") expect(l.color).toBe(was?.color); // daylight, a flame
        });
      }
    });

    it("puts a sign's two colours in the accent's hue", () => {
      const word = (accent?: string) =>
        composeDirection("after-hours", { ...frame, ...(accent && { accent }) })?.direction.elements
          .word?.["data-light"] ?? "";
      expect(word()).toBe("#ffb04a #ff4d55");
      const colors = word("#1f3fff").split(" ");
      expect(colors.length).toBeLessThanOrEqual(2);
      for (const c of colors) expect(apart(c, "#1f3fff")).toBeLessThan(4);
    });

    it("keeps a light as bright as it was, whatever the colour", () => {
      const lum = (c: string) => {
        const [r, g, b] = (parseColor(c) ?? [0, 0, 0]).map((v) =>
          v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
        ) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      for (const accent of ACCENTS)
        expect(lum(inHue("#ff6a3d", accent))).toBeGreaterThan(lum("#ff6a3d") - 0.01);
    });

    it("the sign's glow on the button takes it too, and a grey changes nothing", () => {
      const button = composeDirection("wet-street", { ...frame, accent: "#1f3fff" })?.direction
        .elements.button?.["data-emission"];
      expect(apart(button ?? "", "#1f3fff")).toBeLessThan(4);
      for (const accent of ["#888888", "#fff", "nonsense"])
        expect(composeDirection("wet-street", { ...frame, accent })?.options).toEqual(
          composeDirection("wet-street", frame)?.options,
        );
    });
  });

  it("returns null for a name there isn't", () => {
    expect(composeDirection("disco", frame)).toBeNull();
  });
});

describe("moves", () => {
  const start = composeDirection("jeweller", frame)?.options as DesignOptions;
  const key = (o: DesignOptions) => resolveLight(o.lights?.[0] ?? {});
  const sky = (o: DesignOptions) => resolveLight(o.lights?.at(-1) ?? {}).strength;

  it("softer and crisper reach a beam's own edges", () => {
    const door = composeDirection("door-ajar", frame)?.options as DesignOptions;
    const feather = (o: DesignOptions) => {
      const l = key(o);
      return l.type === "beam" ? l.feather : Number.NaN;
    };
    expect(feather(applyMoves(door, ["softer"]))).toBeGreaterThan(1.4 * feather(door));
    expect(feather(applyMoves(door, ["crisper"]))).toBeLessThan(0.7 * feather(door));
  });

  it("bolder lowers and strengthens the key; quieter does the reverse", () => {
    const sun: DesignOptions = { lights: [{ type: "directional" }, { type: "ambient" }] };
    const bold = key(applyMoves(sun, ["bolder"]));
    const calm = key(applyMoves(sun, ["quieter"]));
    if (bold.type !== "directional" || calm.type !== "directional") throw new Error("not suns");
    expect(bold.strength).toBeGreaterThan(0.4);
    expect(bold.elevation).toBeLessThan(40);
    expect(calm.strength).toBeLessThan(0.4);
    expect(calm.elevation).toBeGreaterThan(40);
  });

  it("work on a scene that never set its lights", () => {
    expect(applyMoves({}, ["bolder"]).lights).toHaveLength(2);
  });

  it("never leave a dark room unreadable, however often they are applied", () => {
    for (const d of DIRECTIONS)
      for (const m of MOVES) {
        const o = applyMoves(d.compose(frame), [m.id, m.id, m.id, m.id]);
        const p0 = critiqueScene(o).filter((f) => f.priority === 0);
        expect(p0, `${d.id} ${m.id}`).toEqual([]);
      }
    expect(sky(applyMoves(start, ["bolder", "bolder", "darker"]))).toBeGreaterThanOrEqual(0.2);
  });

  it("warmer lowers a colour temperature, or mixes a colour toward amber", () => {
    expect(key(applyMoves(start, ["warmer"])).temperature).toBe(4150);
    const white: DesignOptions = { lights: [{ type: "directional", color: "#ffffff" }] };
    expect(key(applyMoves(white, ["warmer"])).color).toBe("#ffe8d1");
  });

  it("entrance brings the lights on in turn, the key last and one neon at most", () => {
    const tube = { type: "tube", strength: 0.2 } as const;
    const { lights } = applyMoves(
      { lights: [{ type: "point", strength: 0.8, x: 0, y: 0 }, tube, tube, { type: "ambient" }] },
      ["entrance"],
    );
    expect(lights?.map((l) => [l.startUp, l.delay])).toEqual([
      ["bulb", 600],
      ["neon", undefined],
      ["bulb", 300],
      [undefined, undefined],
    ]);
  });

  it("warns of neon lights that strike together", () => {
    const neon = (delay: number) => ({ type: "tube", startUp: "neon", delay }) as const;
    expect(rules({ lights: [neon(0), neon(400), { type: "ambient" }] })).toContain("strobe");
    expect(rules({ lights: [neon(0), neon(1200), { type: "ambient" }] })).not.toContain("strobe");
  });

  it("alive sends one light through the hues beside its own, slowly", () => {
    const rig: DesignOptions = {
      lights: [
        { type: "directional", strength: 0.5 },
        { type: "point", x: 10, y: 20, strength: 0.3, color: "#ff8a3c" },
        { type: "ambient" },
      ],
    };
    const { lights } = applyMoves(rig, ["alive"]);
    expect(lights?.map((l) => !!l.colors)).toEqual([false, true, false]);
    expect(lights?.[1]).toMatchObject({ colorsPeriod: 24, drift: 24 });
    const hues = (lights?.[1]?.colors ?? "").split(", ").map((c) => Math.round(hueOf(c).hue));
    expect(hues).toEqual([24, 69, 24, 349]);
    // Once is enough, and the critique has nothing against it.
    expect(applyMoves(rig, ["alive", "alive"])).toEqual(applyMoves(rig, ["alive"]));
    expect(rules(applyMoves(rig, ["alive"]))).toEqual([]);
    expect(applyMoves(rig, ["alive", "distill"]).lights).toHaveLength(2);
  });

  it("takes lights that change together for one, and warns of quick ones", () => {
    const pool = (x: number, colorsPeriod: number) =>
      ({ type: "point", x, y: 0, strength: 0.2, colors: "rainbow", colorsPeriod }) as const;
    const sky = { type: "ambient", strength: 0.5 } as const;
    expect(rules({ lights: [pool(0, 20), pool(900, 20), sky] })).not.toContain("restless");
    expect(rules({ lights: [pool(0, 20), pool(900, 9), sky] })).toContain("restless");
    expect(rules({ lights: [pool(0, 20), sky] })).not.toContain("disco");
    expect(rules({ lights: [pool(0, 2), sky] })).toContain("disco");
  });

  it("an accent stays in a light that goes through colours", () => {
    const made = composeDirection("northern-lights", {
      width: 1280,
      height: 800,
      accent: "#ff8a3c",
    });
    const [first] = made?.options.lights ?? [];
    expect(first?.colors?.startsWith(`${first.color}, `)).toBe(true);
    expect(hueOf(first?.color ?? "").hue).toBeCloseTo(24, -1);
  });

  it("distill keeps the key and one sky", () => {
    const busy: DesignOptions = {
      lights: [
        { type: "point", x: 1, y: 1, strength: 0.2 },
        { type: "point", x: 2, y: 2, strength: 0.7, haze: 0.4 },
        { type: "ambient" },
        { type: "ambient" },
      ],
    };
    expect(applyMoves(busy, ["distill"]).lights).toEqual([
      { type: "point", x: 2, y: 2, strength: 0.7 },
      { type: "ambient" },
    ]);
  });

  it("don't change the options they were given", () => {
    const before = JSON.stringify(start);
    applyMoves(
      start,
      MOVES.map((m) => m.id),
    );
    expect(JSON.stringify(start)).toBe(before);
  });

  it("name the moves there are when asked for another", () => {
    expect(() => applyMoves({}, ["pop"])).toThrow(/bolder/);
  });
});

describe("critiqueScene", () => {
  it("asks for light from the side when the page has a texture", () => {
    const scene = (elevation: number) => ({
      theme: "light" as const,
      floor: { texture: "linen" },
      lights: [
        { type: "directional" as const, elevation, strength: 0.4 },
        { type: "ambient" as const, strength: 0.3 },
      ],
    });
    expect(rules(scene(80))).toEqual(["flat-texture"]);
    expect(rules(scene(35))).toEqual([]);
    expect(rules({ ...scene(80), floor: { gloss: 0.4 } })).toEqual([]);
  });

  it("ranks what people can't use first", () => {
    const f = critiqueScene({
      theme: "dark",
      night: 0.8,
      lights: [
        { type: "tube", color: "#ff3fd0" },
        { type: "tube", color: "#2fe8ff" },
        { type: "ambient", strength: 0.05 },
      ],
    });
    expect(f.map((x) => x.rule)).toEqual(["unreadable-dark", "neon-cliche"]);
    for (const x of f) expect(x.fix.length).toBeGreaterThan(10);
  });
  it("flags violet against cyan as it does magenta", () => {
    const f = critiqueScene({
      theme: "dark",
      lights: [
        { type: "point", color: "#7c5cff" },
        { type: "point", color: "#22d3ee" },
      ],
    });
    expect(f.map((x) => x.rule)).toContain("neon-cliche");
  });
  it("says what it can't read, and doesn't pass it", () => {
    const first = (options: unknown) => critiqueScene(options as never)[0];
    for (const wrong of [
      [{ type: "point" }],
      { light: { type: "point" } },
      { lights: { type: "point" } },
      { lights: [{ type: "sun" }] },
      { lights: [{ type: 3 }] },
    ])
      expect(first(wrong)).toMatchObject({ rule: "not-a-scene", priority: 0 });
    expect(first({ lights: [{ type: "sun" }] })?.fix).toContain("directional");
    expect(critiqueScene({ light: { elevation: 40 } } as never)).toEqual([]);
  });
  it("flags two suns, but not a sun and its fill", () => {
    const sun = (angle: number, strength: number) =>
      ({ type: "directional", angle, strength }) as const;
    expect(rules({ lights: [sun(135, 0.4), sun(225, 0.4)] })).toContain("two-suns");
    expect(rules({ lights: [sun(135, 0.4), sun(225, 0.12)] })).toEqual([]);
  });
  it("lets a row of matching spots be one idea", () => {
    const spot = (x: number) => ({ type: "spot", x, y: 0, strength: 0.3 }) as const;
    expect(rules({ lights: [spot(1), spot(2), spot(3), { type: "ambient" }] })).toEqual([]);
  });
  it("flags a pattern blurred past recognition, and softer never makes one", () => {
    const panes = (softness: number): DesignOptions => ({
      lights: [
        { type: "directional", softness, pattern: { shape: "window", size: 200, distance: 400 } },
        { type: "ambient" },
      ],
    });
    expect(rules(panes(0.35))).toEqual(["lost-pattern"]);
    expect(rules(panes(0.02))).toEqual([]);
    expect(rules(applyMoves(panes(0.02), Array(8).fill("softer")))).toEqual([]);
  });
  it("keeps the words outside of a beam, or between leaves, readable", () => {
    const page = (light: Parameters<typeof resolveLight>[0]) => ({
      theme: "light" as const,
      lights: [light, { type: "ambient" } as const],
    });
    expect(rules(page({ type: "beam", x: 1, y: 1, strength: 0.8 }))).toEqual([
      "unreadable-outside",
    ]);
    const sun = { type: "directional", pattern: { shape: "leaves" }, softness: 0.02 } as const;
    expect(rules(page({ ...sun, strength: 0.8 }))).toContain("unreadable-outside");
    expect(rules(page({ type: "directional", strength: 0.8 }))).toEqual([]);
  });
  it("keeps the words outside of a spotlight readable", () => {
    const spot = (strength: number, theme: "light" | "dark" | "page" | "auto") => ({
      theme,
      lights: [{ type: "spot", x: 1, y: 1, strength } as const, { type: "ambient" } as const],
    });
    expect(rules(spot(0.9, "light"))).toEqual(["unreadable-outside"]);
    // Its own background says whether a "page" is dark: not a reason to dim the hero first.
    expect(critiqueScene(spot(0.9, "page"))[0]).toMatchObject({ priority: 2 });
    expect(critiqueScene(spot(0.9, "page"))[0]?.fix).toMatch(/^If it is always dark/);
    expect(critiqueScene(spot(0.9, "auto"))[0]).toMatchObject({ priority: 0 });
    expect(rules(spot(0.6, "light"))).toEqual([]);
    expect(rules(spot(0.9, "dark"))).toEqual([]);
  });
  it("leaves the theme's own rig alone", () => {
    expect(critiqueScene({})).toEqual([]);
  });
});

describe("lazy lighting in markup", () => {
  const n = (count: number, attrs: string) => `<div ${attrs}></div>`.repeat(count);
  it("flags a page where everything is raised the same", () => {
    expect(lint(n(6, 'data-depth="8"'))).toEqual(["one-height"]);
    expect(lint(`${n(6, 'data-depth="8"')}<div data-depth="20"></div>`)).toEqual([]);
  });
  it("flags glow, glass and materials used everywhere", () => {
    expect(lint(n(3, 'data-material="emissive" data-emission="#ffaa33"'))).toEqual([
      "glow-everywhere",
    ]);
    expect(lint(n(4, 'data-depth="8" data-material="glass"'))).toEqual(["glass-everywhere"]);
    const soup = ["glass", "metal", "velvet", "paper", "gloss"]
      .map((m) => `<div data-depth="8" data-material="${m}"></div>`)
      .join("");
    expect(lint(soup)).toEqual(["material-soup"]);
  });
  it("flags a violet glow, not an amber one", () => {
    expect(lint('<a data-light="#7c5cff"></a>')).toEqual(["purple-glow"]);
    expect(lint('<a data-light="#ffb347"></a>')).toEqual([]);
  });
  it("reads JSX and the bindings' <Depth>", () => {
    const jsx =
      'const a = (\n  <div data-depth={90}>\n    <Depth z={-30} material={"glass"} />\n  </div>\n);';
    const f = lintHtml(readableMarkup(jsx)).filter((x) => x.rule === "depth-off-ladder");
    expect(f.map((x) => x.line)).toEqual([2, 3]);
  });
});
