// Drops the indentation and the `//#region` lines from the published files:
// over 1 KB of the core's gzip size that says nothing. Vite leaves
// whitespace in ES library builds so that the `@__PURE__` marks survive for
// the app's own bundler (its minifier drops them with the whitespace), so
// this only takes what starts a line. Template literals can span lines:
// those are left as they are. Runs after `vite build`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseSync, Visitor } from "vite";

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** The first number of a source map segment (base 64 VLQ), and the rest of it. */
function first(segment: string): [value: number, rest: string] {
  let value = 0;
  let i = 0;
  for (let shift = 0; ; shift += 5) {
    const digit = DIGITS.indexOf(segment[i++] ?? "A");
    value += (digit & 31) << shift;
    if (digit < 32) break;
  }
  return [value & 1 ? -(value >> 1) : value >> 1, segment.slice(i)];
}

function encode(value: number): string {
  let v = value < 0 ? (-value << 1) | 1 : value << 1;
  let out = "";
  do {
    const digit = v & 31;
    v >>>= 5;
    out += DIGITS[v > 0 ? digit | 32 : digit];
  } while (v > 0);
  return out;
}

/**
 * The code without its indentation, and its mappings moved to match. A
 * segment starts with its column, counted from the segment before it on the
 * line, so taking n characters off a line's start only changes the first
 * one (or the first few, if they pointed into the indentation). The other
 * numbers in a segment count from the previous segment in the whole file,
 * so a line that has any mapping is never dropped.
 */
export function compact(code: string, mappings = ""): { code: string; mappings: string } {
  const templates: [number, number][] = [];
  new Visitor({
    TemplateLiteral: (node) => {
      templates.push([node.start, node.end]);
    },
  }).visit(parseSync("chunk.js", code).program);
  const maps = mappings.split(";");
  const lines: string[] = [];
  const moved: string[] = [];
  let at = 0;
  for (const [n, line] of code.split("\n").entries()) {
    const start = at;
    at += line.length + 1;
    const map = maps[n] ?? "";
    if (templates.some(([a, b]) => start > a && start < b)) {
      lines.push(line);
      moved.push(map);
      continue;
    }
    if (!map && /^\s*\/\/ ?#(end)?region/.test(line)) continue;
    const indent = line.length - line.trimStart().length;
    lines.push(line.slice(indent));
    let column = 0;
    let last = 0;
    moved.push(
      map
        .split(",")
        .map((segment) => {
          if (!segment) return segment;
          const [delta, rest] = first(segment);
          column += delta;
          const now = Math.max(column - indent, 0);
          const out = encode(now - last) + rest;
          last = now;
          return out;
        })
        .join(","),
    );
  }
  return { code: lines.join("\n"), mappings: moved.join(";") };
}

if (import.meta.main) {
  const dist = join(import.meta.dirname, "..", "dist");
  for (const name of readdirSync(dist)) {
    if (!name.endsWith(".js")) continue;
    const file = join(dist, name);
    const map = existsSync(`${file}.map`) ? JSON.parse(readFileSync(`${file}.map`, "utf8")) : null;
    const out = compact(readFileSync(file, "utf8"), map?.mappings);
    writeFileSync(file, out.code);
    if (map) writeFileSync(`${file}.map`, JSON.stringify({ ...map, mappings: out.mappings }));
  }
}
