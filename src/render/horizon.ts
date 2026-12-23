import * as THREE from 'three';
import { BLOCK_SIZE_M, HORIZON_RADIUS_M, SEA_LEVEL_M, toCells } from '../config';
import { WATER_REFLECTION } from './waterReflection';

const DEEP_CELLS = 512;

const HASH = /* glsl */ `
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(p));
  uint h = q.x * 73856093u ^ q.y * 83492791u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 1023u) / 1023.0;
}`;

const VERTEX = /* glsl */ `
in vec4 color;
uniform float autumn;
uniform float hole;
uniform vec3 lightDir;
out float vShade;
out float vFacing;
out vec3 vColor;
out vec3 vWorld;
out float vForest;
out float vWater;
${HASH}
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vForest = clamp(1.0 - color.a * 2.0, 0.0, 1.0);
  vWater = clamp(color.a * 2.0 - 1.0, 0.0, 1.0);
  // Next to the loaded chunks the far land dips under them; further out forests rise to about their canopies.
  float past = smoothstep(hole, hole + 48.0, length(world.xz - cameraPosition.xz));
  world.y += mix(-3.0, vForest * (6.0 + 5.0 * hash(floor(world.xz))), past);
  vec3 n = normalize(normal);
  vShade = 0.6 + 0.4 * n.y;
  vFacing = max(dot(n, lightDir), 0.0);
  vColor = color.rgb * mix(vec3(1.0), vec3(1.5, 0.75, 0.3), autumn * 0.7 * vForest);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform float daylight;
uniform vec3 skyTint;
uniform vec3 sunDir;
uniform vec3 zenithColor;
uniform float skyShare;
uniform vec3 sunLight;
uniform vec3 fogColor;
uniform float fogNear;
uniform float fogFar;
uniform float hole;
in float vShade;
in float vFacing;
in vec3 vColor;
in vec3 vWorld;
in float vForest;
in float vWater;
out vec4 outColor;
${HASH}
${WATER_REFLECTION}
void main() {
  float d = length(vWorld.xz - cameraPosition.xz);
  // Inside the loaded terrain the real chunks are drawn instead.
  if (d < hole) discard;
  float water = smoothstep(0.35, 0.65, vWater);
  // Blocky mottling stands in for tufts and tree crowns; it fades before it would shimmer.
  float crowns = hash(floor(vWorld.xz / 9.0)) - 0.5, tufts = hash(floor(vWorld.xz / 3.0)) - 0.5;
  float grain = crowns * (0.1 + 0.4 * vForest) * (1.0 - smoothstep(900.0, 2200.0, d))
    + tufts * (0.12 + 0.2 * vForest) * (1.0 - smoothstep(250.0, 700.0, d));
  vec3 c = mix(vColor * (1.0 + grain), FAR_WATER, water) * (vShade * (0.07 + 0.93 * daylight * skyTint * skyShare) + sunLight * (vFacing * daylight * 0.8));
  vec4 reflected = waterReflection(vWorld - cameraPosition, vec2(tufts, crowns) * 0.8, fogColor, zenithColor, sunDir, daylight);
  c = mix(c, reflected.rgb, reflected.a * water);
  outColor = vec4(mix(c, fogColor, (1.0 - exp(-3.0 * clamp((d - fogNear) / (fogFar - fogNear), 0.0, 1.0))) / (1.0 - exp(-3.0))), 1.0);
}`;

/** Rings of far terrain heights around a centre, built in a worker and drawn under the real chunks. */
export class Horizon {
  readonly mesh: THREE.Mesh;
  /**
   * A dark wall under sea level where the loaded sea floor ends: without it the sky shows up through the water there.
   */
  private readonly deep = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true), new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
  readonly radii: Float32Array;
  readonly segments = 192;
  /** Where the current rings are centred (cells), or null before the first build. */
  center: [number, number] | null = null;

  constructor(scene: THREE.Scene, private readonly uniforms: Record<string, THREE.IUniform>, innerCells: number) {
    this.radii = new Float32Array(64);
    this.setInner(innerCells);
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms,
      polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.visible = false;
    this.deep.scale.y = DEEP_CELLS;
    this.deep.frustumCulled = false;
    scene.add(this.mesh, this.deep);
  }

  /** Sets the innermost ring's radius (cells); the rings must then be built again. */
  setInner(innerCells: number): void {
    const outer = toCells(HORIZON_RADIUS_M), rings = this.radii.length;
    // Rings grow geometrically: fine near the view's edge, coarse far out.
    for (let i = 0; i < rings; i++) this.radii[i] = innerCells * Math.pow(outer / innerCells, i / (rings - 1));
    this.center = null;
  }

  /** The hole radius (cells) where real terrain is drawn instead. */
  setHole(cells: number): void {
    this.uniforms.hole!.value = cells;
    this.deep.scale.x = this.deep.scale.z = cells;
  }

  /** Keeps the wall around the camera; `open` is whether it is out in the air, not under ground or water. */
  follow(camera: THREE.Vector3, daylight: number, open: boolean): void {
    this.deep.position.set(camera.x, SEA_LEVEL_M / BLOCK_SIZE_M - 1 - DEEP_CELLS / 2, camera.z);
    (this.deep.material as THREE.MeshBasicMaterial).color.setRGB(0.01, 0.03, 0.04).multiplyScalar(daylight);
    this.deep.visible = open;
  }

  /** Builds the mesh from sampled heights (cells) and colours with cover (RGBA), centred on (x, z). */
  set(x: number, z: number, heights: Float32Array, colors: Uint8Array): void {
    const rings = this.radii.length, seg = this.segments;
    const positions = new Float32Array(rings * seg * 3);
    for (let r = 0; r < rings; r++) {
      for (let k = 0; k < seg; k++) {
        const i = r * seg + k, a = (k / seg) * Math.PI * 2;
        positions.set([Math.cos(a) * this.radii[r]!, heights[i]!, Math.sin(a) * this.radii[r]!], i * 3);
      }
    }
    const index: number[] = [];
    for (let r = 0; r < rings - 1; r++) {
      for (let k = 0; k < seg; k++) {
        const a = r * seg + k, b = r * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
        // Split each patch along the diagonal whose ends are alike, so rivers run smoothly instead of in zigzags.
        const cover = (i: number) => colors[i * 4 + 3]!;
        if (Math.abs(cover(a) - cover(d)) < Math.abs(cover(b) - cover(c))) index.push(a, b, d, a, d, c);
        else index.push(a, b, c, b, d, c);
      }
    }
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 4, true));
    g.setIndex(index);
    g.computeVertexNormals();
    this.mesh.position.set(x, 0, z);
    this.mesh.updateMatrix();
    this.center = [x, z];
    this.mesh.visible = true;
  }
}
