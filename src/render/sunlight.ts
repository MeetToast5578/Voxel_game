import * as THREE from 'three';
import { SHADOW_MAP_PX, SHADOW_RADIUS_M, SUN_SHARE, toCells } from '../config';

const RADIUS = toCells(SHADOW_RADIUS_M);
/** How far towards the sun something can stand and still throw its shadow into view (cells). */
const DEPTH = 220;

/** The sun by day, the moon by night: how light is shared between it and the rest of the sky. */
export interface KeyLight {
  /** Unit vector towards it. */
  dir: [number, number, number];
  /** Colour of its light on a side that faces it squarely; black while neither is up or clouds hide it. */
  color: [number, number, number];
  /** Share of the sky's light that is left for shade. */
  skyShare: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The light at a sun direction, cloud cover (0..1) and moon phase (0 new, 0.5 full). */
export function keyLight(sun: readonly [number, number, number], cloud: number, moonPhase: number): KeyLight {
  const day = sun[1] > 0, open = 1 - clamp01((cloud - 0.3) / 0.5);
  // Both fade in from just over the horizon, so the change from one to the other never shows.
  const up = (day ? clamp01((sun[1] - 0.02) / 0.16) : clamp01((-sun[1] - 0.05) / 0.2) * 0.8 * (0.5 - 0.5 * Math.cos(moonPhase * Math.PI * 2))) * open;
  const dusk = day ? clamp01(1 - sun[1] / 0.4) : 0, k = SUN_SHARE * up;
  return {
    dir: day ? [sun[0], sun[1], sun[2]] : [-sun[0], -sun[1], -sun[2]],
    color: day ? [k * (1.1 + 0.5 * dusk), k * (1.03 - 0.12 * dusk), k * (0.88 - 0.4 * dusk)] : [k * 0.95, k * 1.25, k * 1.9],
    skyShare: 1 - 0.36 * up,
  };
}

/**
 * Whether the sun reaches a point: from the shadow map near the player, and beyond it (or with shadows off) from how
 * open the sky above is, which is what the light level tells.
 */
export const SUN_VISIBLE = /* glsl */ `
uniform sampler2DShadow shadowMap;
uniform mat4 shadowMatrix;
uniform float shadowOn;
float sunVisible(vec3 world, vec3 normal, float skyLevel) {
  float open = smoothstep(0.72, 0.98, skyLevel);
  if (shadowOn < 0.5) return open;
  // A small step off the surface keeps it out of its own shadow.
  vec3 s = (shadowMatrix * vec4(world + normal * 0.09, 1.0)).xyz;
  vec2 edge = abs(s.xy * 2.0 - 1.0);
  float inside = (1.0 - smoothstep(0.86, 0.98, max(edge.x, edge.y))) * step(s.z, 1.0);
  if (inside <= 0.0) return open;
  float px = ${(1 / SHADOW_MAP_PX).toFixed(8)}, lit = 0.0;
  for (int k = 0; k < 4; k++) lit += texture(shadowMap, vec3(s.xy + (vec2(float(k & 1), float(k >> 1)) - 0.5) * 1.5 * px, s.z - 0.0002));
  // Where no light of the sky comes at all (caves) the sun does not either, whatever the map says.
  return mix(open, lit * 0.25 * smoothstep(0.0, 0.3, skyLevel), inside);
}`;

/** The shadow map around the player, drawn from the sun or the moon. */
export class SunShadow {
  private readonly light = new THREE.DirectionalLight();
  private frame = 0;
  private wanted = true;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, private readonly uniforms: Record<string, THREE.IUniform>) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const { shadow } = this.light;
    this.light.castShadow = true;
    shadow.mapSize.setScalar(SHADOW_MAP_PX);
    Object.assign(shadow.camera, { left: -RADIUS, right: RADIUS, top: RADIUS, bottom: -RADIUS, near: 1, far: DEPTH * 2 });
    shadow.camera.updateProjectionMatrix();
    uniforms.shadowMatrix!.value = shadow.matrix;
    scene.add(this.light, this.light.target);
  }

  get on(): boolean {
    return this.wanted;
  }

  set on(v: boolean) {
    this.wanted = v;
    this.frame = 0;
  }

  /** Before each frame: places the map ahead of the camera. `open` is false where no sunlight can show. */
  update(camera: THREE.Camera, key: KeyLight, open: boolean): void {
    const show = this.wanted && open && key.color[1] > 0;
    this.uniforms.shadowOn!.value = show ? 1 : 0;
    // Every other frame is enough: the map stays right for the world, only moving bodies lag a frame behind.
    if (!show || this.frame++ % 2 === 1) return;
    const { target, position } = this.light, dir = VECTOR.set(...key.dir);
    // More of what is in front of the player than behind.
    camera.getWorldDirection(target.position).setY(0);
    target.position.multiplyScalar(RADIUS * 0.5).add(camera.position);
    // Moving by whole shadow pixels keeps the edges from shimmering as the player walks.
    TURN.lookAt(dir, ORIGIN, UP);
    BACK.copy(TURN).transpose();
    const px = (2 * RADIUS) / SHADOW_MAP_PX;
    target.position.applyMatrix4(BACK);
    target.position.set(Math.round(target.position.x / px) * px, Math.round(target.position.y / px) * px, target.position.z).applyMatrix4(TURN);
    position.copy(target.position).addScaledVector(dir, DEPTH);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** After each frame: the map exists once it was first drawn. */
  bind(): void {
    this.uniforms.shadowMap!.value = this.light.shadow.map?.depthTexture ?? null;
  }
}

const VECTOR = new THREE.Vector3(), ORIGIN = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const TURN = new THREE.Matrix4(), BACK = new THREE.Matrix4();
