// The time of day a scene is lit for (`time`): one hour, the visitor's own
// clock, or a day that passes as the page is read. Loaded with the first
// scene that has one.
import type { DirectionalLight } from "./light.ts";
import { SUNRISE, SUNSET, sunAt } from "./time-of-day.ts";

/**
 * Hours since midnight (17.5) or "17:30"; "now", the visitor's clock; or two
 * of them, ["7:00", "19:00"] or "7 19": the first at the top of the page, the
 * second at its end, and all between on the way.
 */
export type DayTime = number | string | readonly [from: number | string, to: number | string];

/** Around sunrise and sunset, hours: the sun is down before the moon is up. */
const TWILIGHT = 0.5;
/** From the sunset on, how long until it is as dark as it gets, hours. */
const DUSK = 1.5;
/** The light is moved in steps of so much of an hour: two minutes. */
const STEP = 1 / 30;

const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/** Hours since midnight, not taken round: 25 is one in the morning. */
function hoursOf(time: number | string): number {
  if (typeof time === "number") return time;
  const [h = "0", m = "0"] = time.split(":");
  return Number(h) + Number(m) / 60;
}

/**
 * The sun (or the moon) at that hour, and how far the night has come, 0..1.
 * sunAt() changes from one to the other at once; here each fades by the time
 * the other appears, since a page may stop at any moment between.
 */
export function dayAt(hours: number): { sun: Partial<DirectionalLight>; dark: number } {
  const h = ((hours % 24) + 24) % 24;
  const sun = sunAt(h);
  const turn = Math.min(Math.abs(h - SUNRISE), Math.abs(h - SUNSET));
  const up = smooth(turn / TWILIGHT);
  const dark = Math.max(
    smooth((h - SUNSET + TWILIGHT) / DUSK),
    smooth((SUNRISE + TWILIGHT - h) / DUSK),
  );
  return {
    sun: { ...sun, strength: (sun.strength ?? 0) * up, intensity: (sun.intensity ?? 0) * up },
    dark,
  };
}

/** `time` as one hour, two, or null for the visitor's clock. */
export function parseDay(time: DayTime): [from: number, to: number] | null {
  const parts = typeof time === "string" ? time.trim().split(/[\s,]+/) : [time].flat();
  if (parts[0] === "now") return null;
  const [from = 12, to = from] = parts.map((p) => hoursOf(p as number | string));
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [12, 12];
  // "20 6" goes through the night.
  return [from, to < from ? to + 24 : to];
}

/** Calls `apply` with the light of `time`, now and whenever it changes. Returns how to stop. */
export function followDay(
  time: DayTime,
  root: Element,
  apply: (sun: Partial<DirectionalLight>, dark: number) => void,
): () => void {
  const hours = parseDay(time);
  let last = Number.NaN;
  const set = (h: number) => {
    const at = Math.round(h / STEP) * STEP;
    if (at === last) return;
    last = at;
    const { sun, dark } = dayAt(at);
    apply(sun, dark);
  };
  if (!hours) {
    const tick = () => {
      const now = new Date();
      set(now.getHours() + now.getMinutes() / 60);
    };
    tick();
    const timer = setInterval(tick, 60_000);
    return () => clearInterval(timer);
  }
  const [from, to] = hours;
  // A sun that swings as one scrolls is motion: held at the middle of the day given.
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const read = () => {
    if (from === to || still.matches) return set((from + to) / 2);
    const { scrollHeight, clientHeight } = document.documentElement;
    let [top, end] = [0, scrollHeight - clientHeight];
    const r = root.getBoundingClientRect();
    if (root !== document.body && r.height > clientHeight) {
      top = r.top + scrollY;
      end = top + r.height - clientHeight;
    }
    const way = end > top ? Math.min(Math.max((scrollY - top) / (end - top), 0), 1) : 0;
    set(from + (to - from) * way);
  };
  read();
  addEventListener("scroll", read, { passive: true });
  addEventListener("resize", read);
  still.addEventListener("change", read);
  return () => {
    removeEventListener("scroll", read);
    removeEventListener("resize", read);
    still.removeEventListener("change", read);
  };
}
