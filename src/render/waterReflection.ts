/**
 * What water mirrors, shared by near water and the far sea so they join: the horizon's colour, stronger at grazing
 * angles, and the sun glinting on ripples. `ray` runs from the camera to the water; alpha is how much is reflected.
 */
export const WATER_REFLECTION = /* glsl */ `
/** Deep water seen from far off. */
const vec3 FAR_WATER = vec3(0.014, 0.3, 0.37);
/** Slope of the small waves at a place: a few trains crossing each other, on the grid of the block art. */
vec2 waterRipple(vec2 p, float t) {
  p = floor(p * 16.0 + 0.01) / 16.0;
  // Bending the ground they cross keeps the trains from lining up into stripes.
  p += 0.6 * vec2(sin(p.y * 0.55 + t * 0.3), cos(p.x * 0.47 - t * 0.26));
  return 0.40 * vec2(0.91, 0.42) * cos(dot(p, vec2(0.91, 0.42)) * 1.9 - t * 1.6)
    + 0.35 * vec2(-0.37, 0.93) * cos(dot(p, vec2(-0.37, 0.93)) * 2.9 - t * 2.0)
    + 0.30 * vec2(0.64, -0.77) * cos(dot(p, vec2(0.64, -0.77)) * 5.3 - t * 2.9)
    + 0.25 * vec2(-0.85, -0.53) * cos(dot(p, vec2(-0.85, -0.53)) * 8.7 - t * 3.7);
}
vec4 waterReflection(vec3 ray, vec2 ripple, vec3 horizon, vec3 zenith, vec3 sun, float daylight) {
  vec3 d = normalize(ray);
  vec3 up = normalize(vec3(ripple.x * 0.12, 1.0, ripple.y * 0.12));
  float grazing = pow(1.0 - clamp(-dot(d, up), 0.0, 1.0), 4.0);
  vec3 r = reflect(d, up);
  vec3 sky = mix(horizon * 0.92, zenith, pow(clamp(r.y, 0.0, 1.0), 0.6));
  float glint = pow(max(dot(r, sun), 0.0), 220.0) * clamp(sun.y * 8.0 + 0.6, 0.0, 1.0) * daylight;
  // A low sun lays a broken path of light across the water towards it.
  float path = pow(max(dot(normalize(d.xz + 1e-5), normalize(sun.xz + 1e-5)), 0.0), 120.0) * grazing * daylight
    * smoothstep(-0.05, 0.05, sun.y) * (1.0 - smoothstep(0.25, 0.6, sun.y)) * (0.55 + 0.9 * abs(ripple.x + ripple.y));
  return vec4(sky + vec3(1.0, 0.8, 0.5) * glint + vec3(1.0, 0.62, 0.3) * path, clamp(0.06 + grazing * 0.72 + (glint + path) * 0.6, 0.0, 1.0));
}`;
