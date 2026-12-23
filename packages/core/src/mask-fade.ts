// A list whose ends fade away: `mask-image: linear-gradient(…)` on what clips it,
// as every row of logos has it. The lighting isn't cut by the page's masks, so what
// was nearly gone there had its shadow and its edge in full. It fades by as much as
// the mask leaves of its middle. Loaded with clip.ts.

/** How much is left of what is at (x, y) in a box of w × h px, 0..1. */
export type Fade = (x: number, y: number, w: number, h: number) => number;

const SIDES: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270 };

/** The parts of a list, at commas outside of any brackets. */
const listOf = (css: string) => {
  const parts = [""];
  let depth = 0;
  for (const c of css) {
    depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (c === "," && !depth) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts.map((part) => part.trim());
};

/** One gradient, as a browser writes a computed one: linear, or round about the middle. Else null. */
function gradient(css: string): Fade | null {
  const [, kind, inside] = /^(linear|radial)-gradient\((.*)\)$/.exec(css) ?? [];
  if (!inside) return null;
  const parts = listOf(inside);
  // Which way it goes, degrees clockwise from up: down if it doesn't say.
  let angle = 180;
  const [, deg, side] = /^(?:(-?[\d.]+)deg|to (\w+))$/.exec(parts[0] ?? "") ?? [];
  const round = kind === "radial";
  const [, circle, near, , cx = "50%", cy = "50%"] =
    (round &&
      /^(?:(circle)|ellipse)?\s*(?:(closest-side)|(farthest-corner))?\s*(?:at (\S+) (\S+))?$/.exec(
        parts[0] ?? "",
      )) ||
    [];
  if (`${cx}${cy}`.replace(/center/g, "50%") !== "50%50%") return null;
  if (deg || side || (round && !/rgb|color|transparent/.test(parts[0] ?? ""))) parts.shift();
  if (deg) angle = Number(deg);
  else if (side) angle = SIDES[side] ?? Number.NaN;
  const stops = parts.map((part) => {
    // Its colour, and its place if it has one: `20%`, `40px`, `calc(100% - 40px)`.
    const [, color = "", place = ""] =
      /^((?:[\w-]+\([^()]*\)|\w+))(?: (calc\(.*\)|-?[\d.]+(?:%|px)))?$/.exec(part) ?? [];
    const calc = /^calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(place);
    const n = Number.parseFloat(place);
    const at: [percent: number, px: number] | undefined = !place
      ? undefined
      : calc
        ? [Number(calc[1]), Number(`${calc[2]}${calc[3]}`)]
        : place.endsWith("%")
          ? [n, 0]
          : [0, n]; // (NaN for a calc() of another kind)
    const [, a] = /(?:rgba\(.*,|\/)\s*([\d.]+%?)\)$/.exec(color) ?? [];
    const alpha = color === "transparent" ? 0 : a?.endsWith("%") ? Number.parseFloat(a) / 100 : a;
    return { alpha: Number(alpha ?? (color ? 1 : Number.NaN)), at };
  });
  if (
    stops.length < 2 ||
    Number.isNaN(angle) ||
    stops.some((s) => Number.isNaN(s.alpha + (s.at ? s.at[0] + s.at[1] : 0)))
  )
    return null;
  const [dx, dy] = [Math.sin((angle * Math.PI) / 180), -Math.cos((angle * Math.PI) / 180)];
  return (x, y, w, h) => {
    // The line is as long as the box is that way (CSS Images 3, 3.1.1); a round
    // one's goes from the middle to the corner, or to the nearest side (3.2).
    const far = near ? 1 : Math.SQRT2;
    const [rx, ry] = circle
      ? Array(2).fill(near ? Math.min(w, h) / 2 : Math.hypot(w, h) / 2)
      : [(w / 2) * far, (h / 2) * far];
    const long = (round ? rx : Math.abs(w * dx) + Math.abs(h * dy)) || 1;
    const t = round
      ? Math.hypot((x - w / 2) / (rx || 1), (y - h / 2) / (ry || 1))
      : ((x - w / 2) * dx + (y - h / 2) * dy) / long + 0.5;
    // Where each stop is, those without a place between their neighbours.
    const at = stops.map((s, i) =>
      s.at ? s.at[0] / 100 + s.at[1] / long : i === 0 ? 0 : i === stops.length - 1 ? 1 : Number.NaN,
    );
    at.forEach((v, i) => {
      if (!Number.isNaN(v)) return;
      const next = at.findIndex((u, k) => k > i && !Number.isNaN(u));
      const before = at[i - 1] as number;
      at[i] = before + ((at[next] as number) - before) / (next - i + 1);
    });
    let i = at.findIndex((v) => v > t);
    if (i < 0) i = at.length;
    const [a, b] = [stops[i - 1] ?? stops[0], stops[i] ?? stops[i - 1]];
    const [from, to] = [at[i - 1] ?? t, at[i] ?? t];
    const share = to > from ? (t - from) / (to - from) : 0;
    return (a?.alpha ?? 1) * (1 - share) + (b?.alpha ?? 1) * share;
  };
}

/** What a mask leaves, if it is made of gradients that cover all of its element. */
export function fadeOf(
  s: Pick<CSSStyleDeclaration, "maskImage" | "maskSize" | "maskComposite">,
): Fade | null {
  if (!s.maskImage?.includes("gradient") || /\dpx|^\d+%/.test(s.maskSize.replace(/100%/g, "")))
    return null;
  const layers = listOf(s.maskImage).flatMap((css) => gradient(css) ?? []);
  if (!layers.length) return null;
  // Laid over each other, or only where all of them are (Tailwind's).
  const all = /intersect/.test(s.maskComposite);
  return (x, y, w, h) => {
    const left = layers.map((f) => Math.min(Math.max(f(x, y, w, h), 0), 1));
    return all ? left.reduce((p, a) => p * a, 1) : 1 - left.reduce((p, a) => p * (1 - a), 1);
  };
}
