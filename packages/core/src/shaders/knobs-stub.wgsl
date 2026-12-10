// Stands in for knobs.wgsl until a page uses a knob: KNOBS is false, so
// this is never called.
fn withKnobs(base: Material, code: u32) -> Material {
  return base;
}
