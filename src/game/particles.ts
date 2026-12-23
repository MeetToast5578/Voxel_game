import { GRAVITY_M_S2, toCells } from '../config';
import { solidAt, type BoxAt } from './collision';

/** A bit of a broken block: the block's state (for its tile), position and velocity in cells, seconds left. */
export interface Particle {
  state: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  /** A falling leaf: it sinks slowly, swaying. */
  leaf?: boolean;
}

const GRAVITY = toCells(GRAVITY_M_S2);
/** Most bits alive at once; older ones go first. */
const CAP = 96;

/** Bits that fly out of a broken block and fall away. */
export class Particles {
  readonly list: Particle[] = [];

  /** A burst of `count` bits of `state` from the centre (x, y, z) of a cell. */
  burst(state: number, x: number, y: number, z: number, count = 8, rand = Math.random): void {
    if (state === 0) return; // Air has no bits, and no picture: what is under someone at a block's edge can be air.
    for (let k = 0; k < count; k++) {
      if (this.list.length >= CAP) this.list.shift();
      this.list.push({
        state, x: x + (rand() - 0.5) * 0.6, y: y + (rand() - 0.5) * 0.6, z: z + (rand() - 0.5) * 0.6,
        vx: (rand() - 0.5) * 4, vy: 2 + rand() * 3, vz: (rand() - 0.5) * 4, life: 0.5 + rand() * 0.4,
      });
    }
  }

  /** A leaf of `state` lets go at (x, y, z). */
  leaf(state: number, x: number, y: number, z: number, rand = Math.random): void {
    if (this.list.length < CAP) this.list.push({ state, x, y, z, vx: 0, vy: 0, vz: 0, life: 5 + rand() * 4, leaf: true });
  }

  /** Bits fall, bounce a little off the ground and stop at walls. One that starts inside a block (while it is mined) flies out freely. */
  update(dt: number, boxAt: BoxAt = () => 0): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]!;
      if ((p.life -= dt) <= 0) {
        this.list.splice(i, 1);
        continue;
      }
      if (p.leaf) {
        p.vy = -1.3 + 0.5 * Math.sin(p.life * 3.1);
        p.vx = 0.9 * Math.sin(p.life * 2.3);
        p.vz = 0.9 * Math.cos(p.life * 1.7);
      } else p.vy -= GRAVITY * dt;
      const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt, nz = p.z + p.vz * dt, free = !solidAt(boxAt, p.x, p.y, p.z);
      if (free && solidAt(boxAt, p.x, ny, p.z)) {
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      } else p.y = ny;
      if (free && solidAt(boxAt, nx, p.y, p.z)) p.vx = 0;
      else p.x = nx;
      if (free && solidAt(boxAt, p.x, p.y, nz)) p.vz = 0;
      else p.z = nz;
    }
  }
}
