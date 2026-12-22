import * as THREE from 'three';
import { textureVariantSetup } from './textureVariants';
import type { RenderLayer } from '../engine/blocks';
import { tileIndex } from './tilePixels';
import { WATER_REFLECTION } from './waterReflection';

const VERTEX = /* glsl */ `
in uvec2 data;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
uniform vec3 cameraPosition;
uniform highp sampler2D batchingTexture;
uniform highp usampler2D batchingIdTexture;
uniform float time;
uniform float autumn;
uniform float summer;
out vec2 vUv;
flat out float vTile;
out vec3 vColor;
out vec2 vLight;
out float vDepth;
out vec3 vWorldPosition;
flat out float vVariationStart;
flat out float vAnimationStart;
flat out float vAnimationRate;
flat out float vTop;
flat out float vLeaf;

const float SHADE[8] = float[8](0.6, 0.6, 1.0, 0.5, 0.8, 0.8, 0.85, 0.85);
const float AO[4] = float[4](0.55, 0.72, 0.86, 1.0);

/** The chunk's origin: the translation of this draw's instance matrix (see ChunkMeshes). */
vec3 chunkOrigin() {
  int size = textureSize(batchingIdTexture, 0).x;
  uint id = texelFetch(batchingIdTexture, ivec2(gl_DrawID % size, gl_DrawID / size), 0).r;
  int width = textureSize(batchingTexture, 0).x;
  int j = int(id) * 4 + 3;
  return texelFetch(batchingTexture, ivec2(j % width, j / width), 0).xyz;
}

void main() {
  uint w0 = data.x;
  uint w1 = data.y;
  vec3 p = vec3(float(w0 & 511u), float((w0 >> 9u) & 511u), float((w0 >> 18u) & 511u)) / 16.0;
  uint n = w0 >> 29u;
  vec2 corner = vec2(float((w1 >> 18u) & 1u), float((w1 >> 19u) & 1u));
  if (n == 0u) vUv = vec2(-p.z, p.y);
  else if (n == 1u) vUv = vec2(p.z, p.y);
  else if (n == 2u || n == 3u) vUv = p.xz;
  else if (n == 4u) vUv = vec2(p.x, p.y);
  else if (n == 5u) vUv = vec2(-p.x, p.y);
  else vUv = corner;
  vec4 world = modelMatrix * vec4(p + chunkOrigin(), 1.0);
  if (((w1 >> 30u) & 1u) == 1u) {
    // Plants sway at their tops.
    float phase = time * 1.7 + world.x * 0.7 + world.z * 0.9;
    world.xz += vec2(sin(phase), cos(phase * 0.8)) * 0.06;
  }
  vTile = float(w1 & 1023u);
  vLight = vec2(float((w1 >> 10u) & 15u), float((w1 >> 14u) & 15u)) / 15.0;
  vec3 tint = vec3(1.0);
  uint kind = (w1 >> 20u) & 3u;
  vTop = n == 2u ? 1.0 : 0.0;
  vLeaf = kind == 2u ? 1.0 : 0.0;
  if (kind != 0u) {
    float hum = float((w1 >> 22u) & 15u) / 15.0;
    float temp = float((w1 >> 26u) & 15u) / 15.0;
    vec3 cold = mix(vec3(0.82, 0.92, 0.86), vec3(0.72, 0.9, 0.82), hum);
    vec3 warm = mix(vec3(1.12, 1.0, 0.62), vec3(0.85, 1.05, 0.7), hum);
    tint = mix(cold, warm, temp);
    if (kind == 2u) {
      tint *= vec3(0.85, 0.95, 0.85);
      // Leaves turn orange and red through autumn, more in cold places.
      tint = mix(tint, vec3(1.5, 0.75, 0.3), autumn * (0.55 + 0.35 * (1.0 - temp)));
    } else {
      // Grass dries in high summer where it is warm and dry.
      tint = mix(tint, vec3(1.2, 1.0, 0.55), summer * temp * (1.0 - hum) * 0.6);
    }
  }
  vColor = tint * SHADE[n] * AO[(w0 >> 27u) & 3u];
  // Fog by horizontal distance, so looking down from high up does not fog the ground.
  vDepth = length(world.xz - cameraPosition.xz);
  vWorldPosition = world.xyz;
  ${textureVariantSetup()}
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform sampler2DArray tiles;
uniform float daylight;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform float opacity;
uniform float waterInside;
uniform float time;
uniform vec3 glowPos;
uniform float glowRadius;
uniform float nightVision;
uniform vec3 skyTint;
uniform vec3 sunDir;
uniform float hole;
uniform vec3 cameraPosition;
flat in float vTop;
flat in float vLeaf;
in vec2 vUv;
in vec3 vWorldPosition;
flat in float vVariationStart;
flat in float vAnimationStart;
flat in float vAnimationRate;
flat in float vTile;
in vec3 vColor;
in vec2 vLight;
in float vDepth;
out vec4 outColor;
${WATER_REFLECTION}
void main() {
#ifdef WATER
  // Only the boundary facing the camera's medium contributes. Drawing the far wall and bottom through the
  // surface darkens parts of a pool into hard rectangles. Keep the inner boundary visible while submerged.
  if (gl_FrontFacing == (waterInside > 0.5)) discard;
#endif
  // fract() repeats the tile across merged quads; the gradients of the unwrapped UV keep mip selection smooth at seams.
  float tile = vTile;
  if (vVariationStart >= 0.0) {
    // Stable integer hash: no new block states, remeshes, or save data for decorative variants.
    uvec3 cell = uvec3(ivec3(floor(vWorldPosition + vec3(0.001))));
    uint hash = cell.x * 73856093u ^ cell.y * 19349663u ^ cell.z * 83492791u;
    hash ^= hash >> 13u;
    tile = vVariationStart + float(hash & 3u);
  }
  vec4 tex;
  if (vAnimationStart >= 0.0) {
    float frame = time * vAnimationRate;
    vec4 a = textureGrad(tiles, vec3(fract(vUv), vAnimationStart + mod(floor(frame), 8.0)), dFdx(vUv), dFdy(vUv));
    // Preserve main's smooth fluids; station/cutout frames keep their authored discrete silhouettes and rates.
    if (int(vTile) == ${tileIndex('water')} || int(vTile) == ${tileIndex('lava')}) {
      vec4 b = textureGrad(tiles, vec3(fract(vUv), vAnimationStart + mod(floor(frame) + 1.0, 8.0)), dFdx(vUv), dFdy(vUv));
      tex = mix(a, b, fract(frame));
    } else {
      tex = a;
    }
  } else {
    tex = textureGrad(tiles, vec3(fract(vUv), tile), dFdx(vUv), dFdy(vUv));
  }
#ifdef CUTOUT
  if (tex.a < 0.5) {
    // Hidden faces between leaves are not meshed, so far gaps would sparkle with the sky behind the whole tree: fill
    // them with shaded leaf there. Close up they stay real gaps.
    if (vLeaf < 0.5 || vDepth < 14.0) discard;
    tex.rgb *= 0.55;
  }
#endif
  // Light levels follow a curve (the same as lightCurve in lighting.ts); the sky's share is then scaled by daylight.
  vec2 curved = vLight * (0.35 + 0.65 * vLight);
  // A faint floor so unlit caves still show their shapes.
  // Moonlight is cool, dusk is golden and fires are warm.
  vec3 light = 0.07 + 0.93 * max(curved.x * daylight * skyTint, curved.y * vec3(1.08, 0.94, 0.74));
  // A wisp's glow fades with distance; night vision lifts every shadow.
  if (glowRadius > 0.0) { float g = clamp(1.0 - distance(vWorldPosition, glowPos) / glowRadius, 0.0, 1.0); light = max(light, vec3(0.85 * g * g)); }
  light = max(light, vec3(0.6 * nightVision));
  vec3 color = tex.rgb * vColor * light;
  float alpha = opacity;
#ifdef WATER
  if (vTop > 0.5 && waterInside < 0.5) {
    // Towards the edge of the loaded chunks it turns into the opaque far sea, which is drawn behind it there.
    float far = smoothstep(hole - 40.0, hole - 4.0, vDepth);
    color = mix(color, FAR_WATER * light, far);
    vec4 reflected = waterReflection(vWorldPosition - cameraPosition, tex.gb - vec2(0.38, 0.48), fogColor, sunDir, daylight);
    color = mix(color, reflected.rgb, reflected.a * curved.x);
    alpha = mix(opacity, 1.0, max(reflected.a, far));
  }
#endif
  // Haze that thickens quickly then levels off, reaching the fog colour exactly at fogFar (same curve as the horizon).
  color = mix(color, fogColor, (1.0 - exp(-3.0 * clamp((vDepth - fogNear) / (fogFar - fogNear), 0.0, 1.0))) / (1.0 - exp(-3.0)));
  outColor = vec4(color, alpha);
}`;

/**
 * One material per render pass. Opaque never discards, so early depth testing stays on for most terrain. Without
 * WEBGL_multi_draw three draws each chunk of a pool separately and sets _gl_DrawID itself.
 */
export function terrainMaterial(layer: RenderLayer, uniforms: Record<string, THREE.IUniform>, multiDraw: boolean): THREE.RawShaderMaterial {
  const transparent = layer === 'water' || layer === 'ice';
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: (multiDraw ? '#extension GL_ANGLE_multi_draw : require\n' : '#define gl_DrawID _gl_DrawID\nuniform int _gl_DrawID;\n')
      + 'precision highp float;\nuniform mat4 viewMatrix;\n' + VERTEX,
    fragmentShader: FRAGMENT,
    defines: layer === 'cutout' ? { CUTOUT: 1 } : layer === 'water' ? { WATER: 1 } : {},
    uniforms: { ...uniforms, opacity: { value: layer === 'water' ? 0.72 : layer === 'ice' ? 0.82 : 1 } },
    transparent,
    depthWrite: layer !== 'water',
    forceSinglePass: layer === 'water',
    side: layer === 'cutout' || layer === 'water' ? THREE.DoubleSide : THREE.FrontSide,
  });
}
