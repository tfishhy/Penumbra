// Per-element material knobs: appended once a page uses one.
// A material with an element's own knobs applied. `code` is the slot over 16:
// three 6-bit fields (roughness, metalness, transmission), 0 = unset, else
// 1 + value × 62.
fn withKnobs(base: Material, code: u32) -> Material {
  var m = base;
  let rough = code & 63u;
  let metal = (code >> 6u) & 63u;
  let through = (code >> 12u) & 63u;
  if (rough > 0u) {
    // Roughness r → Blinn–Phong exponent by the usual Beckmann match:
    // α = r², n = 2/α² − 2 (r 0.25 → 510, 0.5 → 30, 1 → 1 after the clamp). A
    // rough surface spreads its reflection over more angles, so its peak is
    // lower: the sheen falls from 0.5 to 0.05 as well.
    let r = f32(rough - 1u) / 62.0;
    let a = max(r * r, 0.02);
    m.a.w = clamp(2.0 / (a * a) - 2.0, 1.0, 2000.0);
    m.a.z = mix(0.5, 0.05, r);
  }
  if (metal > 0u) {
    let k = f32(metal - 1u) / 62.0;
    m.b.x = k;                 // highlights in the element's colour
    m.c.y = max(m.c.y, 0.8 * k); // and mirrors nearby glows, as metal does
  }
  if (through > 0u) {
    m.b.y = f32(through - 1u) / 62.0; // transmission: the glass terms
  }
  return m;
}
