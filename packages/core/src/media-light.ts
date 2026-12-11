// Media as light (roadmap 12.2): a <video>, <img> or <canvas> with a bare
// `data-light` shines in the average colour of what it shows, as a screen
// lights a dark room in the colour of the scene on it.
//
// The element is drawn into an 8 × 8 canvas (the browser's own downscale
// does most of the averaging) and its 64 pixels are averaged. A video that
// isn't ready, an image still loading, or anything cross-origin without
// CORS (reading it back throws) gives null: the element then shines in its
// background colour, as any data-light does.

/** Side of the canvas a frame is averaged on, px. */
const SIDE = 8;
let scratch: CanvasRenderingContext2D | null | undefined;

export type Media = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;

/** The average colour of what a media element shows, 0..1 RGB, or null. */
export function mediaColor(el: Media): [number, number, number] | null {
  if (el instanceof HTMLVideoElement && el.readyState < 2) return null;
  if (el instanceof HTMLImageElement && !(el.complete && el.naturalWidth > 0)) return null;
  if (el instanceof HTMLCanvasElement && (el.width === 0 || el.height === 0)) return null;
  if (scratch === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = SIDE;
    canvas.height = SIDE;
    scratch = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!scratch) return null;
  try {
    scratch.clearRect(0, 0, SIDE, SIDE);
    scratch.drawImage(el, 0, 0, SIDE, SIDE);
    return averageRgb(scratch.getImageData(0, 0, SIDE, SIDE).data);
  } catch {
    return null; // cross-origin without CORS: the canvas is tainted
  }
}

/**
 * Average RGBA pixels into a 0..1 colour, each pixel weighted by its alpha
 * (transparent parts shine nothing); null if all are transparent.
 */
export function averageRgb(data: ArrayLike<number>): [number, number, number] | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const w = data[i + 3] ?? 0;
    r += (data[i] ?? 0) * w;
    g += (data[i + 1] ?? 0) * w;
    b += (data[i + 2] ?? 0) * w;
    a += w;
  }
  if (a === 0) return null;
  return [r / a / 255, g / a / 255, b / a / 255];
}

/** Whether two colours differ enough to re-pack the lights (1/64 a channel). */
export function colorMoved(
  a: readonly [number, number, number] | null,
  b: readonly [number, number, number] | null,
): boolean {
  if (!a || !b) return a !== b;
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) > 1 / 64;
}

/** How often live media lights (video, canvas) are re-sampled, ms. */
export const MEDIA_SAMPLE_MS = 250;

/** A light whose colour comes from a media element (dom-sync's entries). */
export interface MediaSource {
  media: Media | null;
  light: [number, number, number] | null;
}

export interface MediaWatcher {
  /** The media lights now on the page (none: stop sampling). */
  watch(sources: MediaSource[]): void;
}

/**
 * Samples media lights now and then every MEDIA_SAMPLE_MS while any exist:
 * the live ones (a playing video, a canvas) each time, an image or paused
 * video until its picture is ready. Sets each source's `light` and calls
 * `moved` when one changed enough to re-pack the lights.
 */
export function createMediaWatcher(moved: () => void): MediaWatcher {
  let sources: MediaSource[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  const sampled = new WeakSet<MediaSource>();
  const sample = () => {
    let changed = false;
    for (const s of sources) {
      const el = s.media;
      if (!el) continue;
      const still = el instanceof HTMLImageElement || (el instanceof HTMLVideoElement && el.paused);
      if (still && sampled.has(s)) continue;
      const color = mediaColor(el);
      if (color) sampled.add(s);
      if (color && colorMoved(color, s.light)) {
        s.light = color;
        changed = true;
      }
    }
    if (changed) moved();
  };
  return {
    watch(next) {
      sources = next;
      if (next.length > 0) {
        sample();
        timer ??= setInterval(sample, MEDIA_SAMPLE_MS);
      } else if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}
