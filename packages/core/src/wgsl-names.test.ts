import { expect, it } from "vitest";
import { minifyWgsl, shortenLocals } from "../vite.config.ts";

it("shortens a function's own names, and leaves fields, globals and entry points", () => {
  const code = minifyWgsl(`
    const Lift = 2.0;
    struct Box { size: vec2f, at: vec2f }
    fn area(size: vec2f, box: Box) -> f32 {
      let a = box.size.x * size.y; // a field with a variable's name; a letter in use
      var total = a;
      for (var step = 0u; step < 4u; step++) { let part = total * Lift; total += part; }
      return total;
    }
    @fragment
    fn main(@location(0) uv: vec2f) -> @location(0) vec4f { let color = area(uv, Box(uv, uv)); return vec4f(color); }
    fn next(value: f32) -> f32 { return value * 1.0e-3 + Lift; }`);
  expect(shortenLocals(code).split(/(?=\bfn |@fragment)/)).toEqual([
    "const Lift=2.;struct Box{size:vec2f,at:vec2f}",
    "fn area(b:vec2f,c:Box)->f32{let a=c.size.x*b.y;var d=a;for(var e=0u;e<4u;e++){let f=d*Lift;d+=f;}return d;}",
    "@fragment\n",
    "fn main(@location(0)uv:vec2f)->@location(0)vec4f{let color=area(uv,Box(uv,uv));return vec4f(color);}",
    "fn next(a:f32)->f32{return a*1.0e-3+Lift;}",
  ]);
});
