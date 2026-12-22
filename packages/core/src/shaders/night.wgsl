// Night's shading, loaded once a page sets night > 0: until then
// night-stub.wgsl stands in, and every use is behind `u.night > 0`.

// A lamp's pool on the page: the inverse-square, cosine-weighted light of a
// point h above it, 1 straight below and falling as (1 + d²/h²)^(-3/2).
fn nightPool(l: Light, p: vec2f, z: f32, lp: vec2f) -> f32 {
  let h = max(l.geom.z - z, 1.0);
  let d = p - lp;
  let q = 1.0 + dot(d, d) / (h * h);
  return 1.0 / (q * sqrt(q));
}

// Bounce from a lamp's pool (roadmap 10.5). At night the bright patch a
// lamp throws on the floor is itself a dim light: it lights the walls and
// ceiling, which light the rest of the room, so the dark corners of a real
// lamp-lit room are never as dark as the lamp alone would leave them, and
// they take the floor's colour. Traced, that is a second bounce through the
// whole room; here it is its smooth result. A pool of radius R0 (a lamp's
// height, or a spotlight's cone where it lands) gives the room around it
// BOUNCE_LIT × albedo / (1 + (d / R)²), R = BOUNCE_SPREAD × R0, d the
// distance from the pool's centre: broad, unshadowed (light from all
// around), in the page's colour (its albedo: a dark page bounces little)
// times the lamp's. Added to the lamps' light before the room's exposure,
// so it lifts only the dark: in the pool itself it is lost under the
// direct light.
const BOUNCE_LIT = 0.07;
const BOUNCE_SPREAD = 2.5;
fn litBounce(l: Light, index: u32, p: vec2f) -> vec3f {
  let h = max(l.geom.z, 1.0);
  var centre = lightPos(l);
  var r0 = h;
  let spot = lightShapes[index].spot;
  if (SPOT && spot.z < 0.0) {
    // A spotlight's pool is where its axis meets the page, as wide as its
    // cone there (h / cos × sin: the outer half-angle's tangent × the slant).
    let down = max(-spot.z, 0.2);
    centre += spot.xy * (h / down);
    r0 = (h / down) * sqrt(max(1.0 - spot.w * spot.w, 0.0)) / max(spot.w, 0.2);
  }
  if (isBeam(index) && spot.y > 0.0) {
    // A beam's is the bright start of it, a quarter of its reach along.
    let along = lightShapes[index].bar.xy;
    r0 = 0.25 * spot.y;
    centre += normalize(vec2f(-along.y, along.x)) * r0;
  }
  let d = p - centre;
  let r = BOUNCE_SPREAD * r0;
  return u.pageColor * (BOUNCE_LIT / (1.0 + dot(d, d) / (r * r)));
}

// The room's brightness at night from the lamplight that reaches a point.
// It multiplies the page's encoded (sRGB) colour directly, which is darker
// than the same share of linear light: deliberately. The exposure curve
// acts as a photograph's tone curve, whose toe crushes the dim parts of a
// lamp-lit room to near-black; converting to linear light (× E^(1/2.2))
// was tried and turned every night scene a flat, foggy grey.
fn nightRoom(lamps: vec3f) -> vec3f {
  let room = NIGHT_FLOOR + (1.0 - NIGHT_FLOOR) * (1.0 - exp(-lamps * NIGHT_GAIN));
  return mix(vec3f(1.0), room, u.night);
}

// Night vision (the Purkinje shift): in dim light the eye's rods take over
// from its cones. Rods see no colour and are most sensitive to blue-green,
// so a dark room looks grey and faintly blue while a lamp's pool, bright
// enough for the cones, keeps its colour. Where the room is dark (its
// brightness `room` below NIGHT_SEEN.y, fully below .x), the page's colour
// under k is pulled toward its own luminance in NIGHT_BLUE, by up to
// NIGHT_VISION. As with tinted(), k is a per-channel multiplier, so the
// shift is made exact on the page's background colour P: the target colour
// is luma(P·k) × NIGHT_BLUE, and the multiplier that gives it is that / P.
// Other colours on the page (text, images) are shifted by the same
// multipliers: toward blue, a little less grey than the background.
const NIGHT_VISION = 0.45;
const NIGHT_SEEN = vec2f(0.05, 0.25);
const NIGHT_BLUE = vec3f(0.87, 1.0, 1.33); // luma 1
fn nightVision(k: vec3f, room: vec3f) -> vec3f {
  let luma = vec3f(0.2126, 0.7152, 0.0722);
  let s = u.night * NIGHT_VISION * (1.0 - smoothstep(NIGHT_SEEN.x, NIGHT_SEEN.y, dot(room, luma)));
  if (s <= 0.0) {
    return k;
  }
  let page = max(u.pageColor, vec3f(0.02));
  let seen = dot(page * k, luma) * NIGHT_BLUE;
  return mix(k, min(seen / page, vec3f(1.0)), s);
}
