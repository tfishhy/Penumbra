// Stands in for reflect.wgsl until a page is glossy: no reflections.
fn reflected(c: vec4f, p: vec2f, tile: u32, r: Receiver) -> vec4f {
  return c;
}
