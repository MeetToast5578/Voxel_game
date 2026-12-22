import { createNoise4D } from 'simplex-noise';
import * as THREE from 'three';
import { CLOUD_HEIGHT_M, CLOUD_TEXEL_M, CLOUD_THICKNESS_M, toCells } from '../config';
import { mulberry32 } from '../core/random';

const SIZE = 64; // cloud blocks along one side of the pattern, which repeats
const TEXEL = toCells(CLOUD_TEXEL_M), THICK = toCells(CLOUD_THICKNESS_M), SPAN = SIZE * TEXEL;
/** Copies of the pattern on each side of the one the camera is under. */
const COPIES = 2;
const SEAM = 0.01;

const VERTEX = /* glsl */ `
in float shade;
out float vShade;
out float vDistance;
void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vShade = shade;
  vDistance = length(world.xz - cameraPosition.xz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const FRAGMENT = /* glsl */ `
uniform float brightness;
uniform vec3 skyTint;
uniform vec3 fogColor;
in float vShade;
in float vDistance;
out vec4 outColor;
void main() {
  // Far clouds take the colour of the haze, then fade out before the pattern's last copy ends.
  float t = clamp(vDistance / ${(COPIES * SPAN).toFixed(1)}, 0.0, 1.0);
  outColor = vec4(mix(skyTint * brightness * vShade, fogColor, 0.15 + 0.6 * t), 1.0 - smoothstep(0.7, 1.0, t));
}`;

/** The cloud blocks of a pattern as one mesh: runs of tops and undersides, and the sides that face open air. */
export function cloudGeometry(filled: (x: number, z: number) => boolean): THREE.BufferGeometry {
  const positions: number[] = [], shades: number[] = [], index: number[] = [];
  const quad = (corners: readonly (readonly [number, number, number])[], shade: number) => {
    const first = shades.length;
    for (const [x, y, z] of corners) {
      positions.push(x * TEXEL, y * THICK, z * TEXEL);
      shades.push(shade);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const at = (x: number, z: number) => filled((x + SIZE) % SIZE, (z + SIZE) % SIZE);
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    if (!at(x, z)) continue;
    if (!at(x - 1, z)) quad([[x, 0, z], [x, 0, z + 1], [x, 1, z + 1], [x, 1, z]], 0.9);
    if (!at(x + 1, z)) quad([[x + 1, 0, z + 1], [x + 1, 0, z], [x + 1, 1, z], [x + 1, 1, z + 1]], 0.9);
    if (!at(x, z - 1)) quad([[x + 1, 0, z], [x, 0, z], [x, 1, z], [x + 1, 1, z]], 0.86);
    if (!at(x, z + 1)) quad([[x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 1, z + 1], [x, 1, z + 1]], 0.86);
    if (x > 0 && at(x - 1, z)) continue; // part of a run already drawn
    let end = x + 1;
    while (end < SIZE && at(end, z)) end++;
    // Runs of different lengths meet along their edges: a hair of overlap keeps the sky from showing in the seam.
    const x0 = x - SEAM, x1 = end + SEAM, z0 = z - SEAM, z1 = z + 1 + SEAM;
    quad([[x0, 1, z0], [x0, 1, z1], [x1, 1, z1], [x1, 1, z0]], 1);
    quad([[x0, 0, z1], [x0, 0, z0], [x1, 0, z0], [x1, 0, z1]], 0.8);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('shade', new THREE.Float32BufferAttribute(shades, 1));
  g.setIndex(index);
  return g;
}

/**
 * A layer of blocky clouds that drifts with the wind: one repeating pattern, copied around the camera. Cloud cover
 * thickens it by lowering the threshold a block needs to be cloud.
 */
export class Clouds {
  private readonly mesh: THREE.InstancedMesh;
  private readonly brightness = { value: 1 };
  private readonly field = new Float32Array(SIZE * SIZE);
  private drift = 0;
  private cover = -1;

  constructor(scene: THREE.Scene, seed: number, uniforms: Record<string, THREE.IUniform>) {
    // Noise on two circles in 4D tiles seamlessly in both directions.
    const noise = createNoise4D(mulberry32(seed + 99));
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const a = (x / SIZE) * Math.PI * 2, b = (y / SIZE) * Math.PI * 2, r = 1.6;
      this.field[y * SIZE + x] = noise(Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * r);
    }
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true,
      uniforms: { brightness: this.brightness, skyTint: uniforms.skyTint!, fogColor: uniforms.fogColor! },
    });
    const side = COPIES * 2 + 1;
    this.mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), material, side * side);
    const m = new THREE.Matrix4();
    for (let i = 0; i < side * side; i++) {
      this.mesh.setMatrixAt(i, m.makeTranslation(((i % side) - COPIES) * SPAN, 0, (Math.floor(i / side) - COPIES) * SPAN));
    }
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  set visible(v: boolean) {
    this.mesh.visible = v;
  }

  update(x: number, z: number, dt: number, windM_S: number, cover: number, brightness: number): void {
    this.drift += toCells(windM_S * 0.5) * dt;
    this.mesh.position.set(Math.floor((x - this.drift) / SPAN) * SPAN + this.drift, toCells(CLOUD_HEIGHT_M), Math.floor(z / SPAN) * SPAN);
    this.brightness.value = brightness;
    const level = Math.round(cover * 20) / 20;
    if (level === this.cover) return;
    this.cover = level;
    const threshold = 0.45 - level * 0.7;
    this.mesh.geometry.dispose();
    this.mesh.geometry = cloudGeometry((cx, cz) => this.field[cz * SIZE + cx]! > threshold);
  }
}
