// The extended materials (paper, acrylic, velvet, iridescent, translucent;
// Material.c.z and .d, see src/material.ts), loaded the first time a page
// uses one: MATX is false until then, so the stubs in matx-stub.wgsl are
// never called.

// Paper's subsurface light: how far in from the outline it fades (1/e),
// CSS px. Light scattered through the sheet's fibres re-emerges near the
// edge it entered by, within a few times the fibres' scattering length.
const SUBSURFACE_PX = 7.0;
// Acrylic's edge glow: how far in from the outline it fades (1/e), CSS px.
// Light that enters a thick sheet is trapped by total internal reflection
// and travels to the cut edges, which glow; seen from above, that is a
// narrow band just inside the outline.
const EDGE_GLOW_PX = 2.5;
// Translucency: how bright a low light's glow through the body is (× the
// material's translucency × sinθ).
const TRANSLUCENT_GLOW = 1.0;
// The most a translucent top's glow may lighten it, all lights together
// (roadmap 7.3). The glow covers the whole top, labels included, and the
// overlay lightens text as much as the surface under it: a low lamp
// brought 7.6:1 body text down to 2.8:1. Screening by L turns ink T and
// surface S into L + T(1 − L) and L + S(1 − L); for text at 7:1 to keep
// WCAG AA's 4.5:1 (dark ink on white, or light ink on a dark top, which
// work out alike), L may be at most ~0.18; 0.15 leaves room for the
// lamp's diffuse light and sheen on the same top. Rims, glints and the sheen
// hotspot are narrow and stay as they were.
const TRANSLUCENT_MAX = 0.15;
// Iridescence: colour cycles per unit of sinθ (θ the light's angle from
// straight down). About a third of a cycle 50 px from a lamp 220 px up.
const IRIDESCENT_CYCLES = 1.6;

// Translucent: light entering the body scatters through it and comes out of
// the top in the body's colour. Straight from above, the top's own diffuse
// light swamps it; the lower the light (the more it comes from behind,
// through the body), the more it shows: × sinθ (|ℓ.xy|, θ from straight
// down). `c` is the light reaching the point; summed over the lights, then
// capped in materialGlow.
fn throughGlow(c: vec3f, look: Look, m: Material, ldir: vec3f) -> vec3f {
  let dye = look.rgb / max(max(look.r, max(look.g, look.b)), 1e-3);
  return c * dye * (m.c.z * TRANSLUCENT_GLOW * length(ldir.xy));
}

// Iridescent (a thin film, as on a soap bubble or holographic foil): light
// reflected off the film's top and bottom interferes, and which wavelengths
// add up depends on the path difference, which changes with the angle of
// incidence. So the highlight's hue cycles with the light's angle: rings of
// colour around a lamp, a rainbow along a rim. sinθ (|ℓ.xy|) is cheap and
// monotonic; IRIDESCENT_CYCLES colour cycles per unit of it, and the three
// channels peak a third of a cycle apart. Returns the highlight's tint.
fn filmTint(tint: vec3f, m: Material, ldir: vec3f) -> vec3f {
  let phase = IRIDESCENT_CYCLES * length(ldir.xy) + 0.15;
  let film = 0.5 + 0.5 * cos(6.2831853 * (phase + vec3f(0.0, 0.333, 0.667)));
  // Half-saturated: a real film also reflects some white off its top.
  return mix(tint, mix(vec3f(1.0), film, 0.55), m.d.w);
}

// The glow a slab's extended material adds once all lights are summed:
// `direct` is Σ colour × intensity × reach × visibility, `through` the
// translucent glow (throughGlow, summed), `sd` the signed distance to the
// outline (px, negative inside).
fn materialGlow(direct: vec3f, through: vec3f, look: Look, m: Material, sd: f32, steepness: f32) -> vec3f {
  // Translucency, capped as a whole (TRANSLUCENT_MAX), keeping its hue.
  let peak = max(through.r, max(through.g, through.b));
  var glow = through * min(1.0, TRANSLUCENT_MAX / max(peak, 1e-6));
  let inward = max(-sd, 0.0); // px inside the outline
  let albedo = look.rgb;
  if (m.d.x > 0.0) {
    // Paper: light that entered the sheet scatters and comes back out
    // near the edge, in the paper's colour, fading inward.
    glow += direct * albedo * (m.d.x * exp(-inward / SUBSURFACE_PX));
  }
  if (m.d.y > 0.0) {
    // Acrylic: the light trapped in the sheet leaves through its edges,
    // all around (not only the lit side), coloured by the dye it crossed:
    // the element's hue at full strength (albedo / its largest channel),
    // since the path inside the sheet is long.
    let dye = albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 1e-3);
    glow += direct * dye * (m.d.y * exp(-inward / EDGE_GLOW_PX));
  }
  if (m.d.z > 0.0) {
    // Velvet: the pile's fibres stand up from the cloth, so where the
    // surface turns away from the viewer (the bevel, toward the
    // silhouette) we look along them and see their lit sides: a sheen
    // that grows with steepness² whichever side the light is on (fibres
    // scatter forward as well as back). Its colour is the cloth's, paled
    // by the fibres' own sheen.
    let fuzz = mix(albedo, vec3f(1.0), 0.35);
    glow += direct * fuzz * (m.d.z * steepness * steepness);
  }
  return glow;
}

// Brushing lines: the sheen of a brushed surface varies from one fine
// groove to the next. One random level per groove (half a CSS px tall,
// document space so it doesn't crawl while scrolling), smoothed over its
// neighbours along y, ±strength/5 around 1.
fn brushLines(p: vec2f, strength: f32) -> f32 {
  let row = floor(p.y * 2.0);
  let a = fract(sin(row * 12.9898) * 43758.5453);
  let b = fract(sin((row + 1.0) * 12.9898) * 43758.5453);
  let n = mix(a, b, fract(p.y * 2.0)); // 0..1
  return 1.0 + (n - 0.5) * strength * 0.4;
}
