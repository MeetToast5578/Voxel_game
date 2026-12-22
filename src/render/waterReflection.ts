/**
 * What water mirrors, shared by near water and the far sea so they join: the horizon's colour, stronger at grazing
 * angles, and the sun glinting on ripples. `ray` runs from the camera to the water; alpha is how much is reflected.
 */
export const WATER_REFLECTION = /* glsl */ `
/** Deep water seen from far off. */
const vec3 FAR_WATER = vec3(0.014, 0.3, 0.37);
vec4 waterReflection(vec3 ray, vec2 ripple, vec3 sky, vec3 sun, float daylight) {
  vec3 d = normalize(ray);
  float grazing = pow(1.0 - clamp(-d.y, 0.0, 1.0), 4.0);
  vec3 up = normalize(vec3(ripple.x * 0.35, 1.0, ripple.y * 0.35));
  float glint = pow(max(dot(reflect(d, up), sun), 0.0), 180.0) * clamp(sun.y * 8.0 + 0.6, 0.0, 1.0) * daylight;
  return vec4(sky * 0.92 + vec3(1.0, 0.8, 0.5) * glint, clamp(grazing * 0.7 + glint * 0.6, 0.0, 1.0));
}`;
