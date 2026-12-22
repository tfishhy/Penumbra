// Drops the indentation and the `//#region` lines from the published files:
// over 1 KB of the core's gzip size that says nothing. Vite leaves
// whitespace in ES library builds so that the `@__PURE__` marks survive for
// the app's own bundler (its minifier drops them with the whitespace), so
// this only takes what starts a line. Template literals can span lines:
// those are left as they are.
//
// Chunks that only import() loads (the renderers, bounce light…) are minified
// in full instead: they are used whole, so there is nothing in them for the
// app's bundler to drop. 1 KB off the WebGPU renderer. Runs after `vite build`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { minifySync, parseSync, Visitor } from "vite";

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

/**
 * The files of a build that some entry point imports statically: `imports`
 * gives each file's own static imports. An entry is a file without a hash.
 */
export function eager(imports: ReadonlyMap<string, readonly string[]>): Set<string> {
  const reached = new Set<string>();
  const visit = (name: string) => {
    if (reached.has(name)) return;
    reached.add(name);
    for (const next of imports.get(name) ?? []) visit(next);
  };
  for (const name of imports.keys()) if (!/-[\w-]{8}\.js$/.test(name)) visit(name);
  return reached;
}

if (import.meta.main) {
  const dist = join(import.meta.dirname, "..", "dist");
  const files = readdirSync(dist).filter((name) => name.endsWith(".js"));
  const code = new Map(files.map((name) => [name, readFileSync(join(dist, name), "utf8")]));
  const used = eager(
    new Map(
      [...code].map(([name, source]) => {
        const { module } = parseSync(name, source);
        const froms = [
          ...module.staticImports.map((i) => i.moduleRequest.value),
          ...module.staticExports.flatMap((e) => e.entries.map((x) => x.moduleRequest?.value)),
        ];
        return [name, froms.flatMap((f) => (f?.startsWith("./") ? [f.slice(2)] : []))];
      }),
    ),
  );
  for (const [name, source] of code) {
    const file = join(dist, name);
    const map = existsSync(`${file}.map`) ? JSON.parse(readFileSync(`${file}.map`, "utf8")) : null;
    if (used.has(name)) {
      const out = compact(source, map?.mappings);
      writeFileSync(file, out.code);
      if (map) writeFileSync(`${file}.map`, JSON.stringify({ ...map, mappings: out.mappings }));
      continue;
    }
    const out = minifySync(name, source, { module: true, sourcemap: true, inputMap: map });
    if (out.errors.length > 0) throw new Error(`${name}: ${out.errors[0]?.message}`);
    // Minifying takes the comment that points at the map with the others.
    writeFileSync(file, map ? `${out.code}\n//# sourceMappingURL=${name}.map` : out.code);
    if (map && out.map) writeFileSync(`${file}.map`, JSON.stringify(out.map));
  }
}
