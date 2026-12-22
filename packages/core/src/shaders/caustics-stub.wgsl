// Stands in for caustics.wgsl until a page has glass: GLASS is false, so
// this is never called.
fn causticAt(p: vec2f, z: f32, tile: u32, l: Light, lp: vec2f, ground: vec3f) -> vec3f {
  return vec3f(0.0);
}

fn glassEdgeAt(p: vec2f, s: Slab, sd: f32) -> GlassEdge {
  return GlassEdge(vec2f(0.0), 0.0);
}
