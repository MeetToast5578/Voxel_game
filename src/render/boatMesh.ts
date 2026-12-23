import * as THREE from 'three';
import type { Boat } from '../game/boats';
import { BOAT_FLOOR } from '../config';
import { artworkPixels } from './woodlandArt';
import { attachWorldFog, type WorldFogUniforms } from './worldFog';

/** Cells: 2.4 long, 1.4 wide. A thick floor keeps the water out of sight; then the four sides. */
const PARTS: [number, number, number, number, number, number][] = [
  [2.4, BOAT_FLOOR, 1.4, 0, BOAT_FLOOR / 2, 0], [2.4, 0.75, 0.12, 0, 0.375, 0.64], [2.4, 0.75, 0.12, 0, 0.375, -0.64],
  [0.12, 0.75, 1.4, 1.14, 0.375, 0], [0.12, 0.75, 1.4, -1.14, 0.375, 0],
];

/** The boats in the world: plank hulls that rock on the water, each shaded by the light where it lies. */
export class BoatMeshes {
  private readonly boxes = PARTS.map(([w, h, d, x, y, z], part) => {
    const box = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    // Sides +x -x, top, bottom, +z -z, four corners each; the floor lies in the shade of the sides.
    const shades = [0.6, 0.6, part === 0 ? 0.55 : 1, 0.5, 0.8, 0.8].flatMap((v) => Array<number>(12).fill(v));
    return box.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  });
  private readonly texture: THREE.DataTexture;
  /** One hull per boat, made when first needed. */
  private readonly hulls: { group: THREE.Group; material: THREE.MeshBasicMaterial }[] = [];

  constructor(private readonly scene: THREE.Scene, private readonly fog?: WorldFogUniforms) {
    const wood = artworkPixels('planks')!;
    const pixels = new Uint8Array(wood.length);
    for (let y = 0; y < 32; y++) pixels.set(wood.subarray(y * 128, (y + 1) * 128), (31 - y) * 128);
    this.texture = new THREE.DataTexture(pixels, 32, 32);
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.needsUpdate = true;
  }

  private hull(i: number): (typeof this.hulls)[number] {
    if (this.hulls[i]) return this.hulls[i];
    const material = new THREE.MeshBasicMaterial({ map: this.texture, vertexColors: true }), group = new THREE.Group();
    attachWorldFog(material, this.fog);
    for (const box of this.boxes) group.add(new THREE.Mesh(box, material));
    for (const part of group.children) part.castShadow = true;
    group.rotation.order = 'YXZ';
    this.scene.add(group);
    return (this.hulls[i] = { group, material });
  }

  /** `lightAt` gives the brightness (0..1) at a place. */
  update(boats: readonly Boat[], time: number, lightAt: (x: number, y: number, z: number) => number): void {
    boats.forEach(({ body: b, yaw, turn }, i) => {
      const { group, material } = this.hull(i), swell = time * 1.7 + b.x * 0.4 + b.z * 0.3, rock = b.onGround ? 0 : 1;
      group.visible = true;
      group.position.set(b.x, b.y + Math.sin(swell) * 0.02 * rock, b.z);
      // It leans as it turns. The hull is built along x, so its bow is a quarter turn on.
      group.rotation.set((Math.sin(swell * 0.8) * 0.02 + turn * 0.03) * rock, yaw + Math.PI / 2, Math.cos(swell) * 0.015 * rock);
      material.color.setScalar(lightAt(b.x, b.y + 0.9, b.z));
    });
    for (let i = boats.length; i < this.hulls.length; i++) this.hulls[i]!.group.visible = false;
  }
}
