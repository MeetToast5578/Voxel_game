import {
  BOAT_CAP, BOAT_CRACK_PER_M_S, BOAT_DENSITY, BOAT_GLIDE, BOAT_HALF_WIDTH, BOAT_HEIGHT, BOAT_HIT_SPEED_M_S, BOAT_KEEL, BOAT_LAND_SPEED, BOAT_LOADED_DENSITY, BOAT_SPEED_M_S,
  BOAT_TURN, BLOCK_SIZE_M, CURRENT_M_S, GRAVITY_M_S2, TERMINAL_SPEED_M_S, WATER_DENSITY, toCells,
} from '../config';
import type { BoxAt } from './collision';
import { moveBody, rayBody, submergedFraction, type Body, type WaterAt } from './physics';

export interface Boat {
  /** Its feet are the underside of the hull; while ridden it is as tall as its rider. */
  body: Body;
  /** The way the bow points, and how fast that turns (radians, per second). */
  yaw: number;
  turn: number;
  /** What is left of it, 1 to 0. */
  hull: number;
  /** Speed (m/s) of the hardest hit since the last update of all boats. */
  impact: number;
}

/** Where the rider paddles: a direction in the horizontal plane, and whether that is backwards. */
export interface Paddle {
  x: number;
  z: number;
  back: boolean;
}

type CurrentAt = (x: number, y: number, z: number) => readonly [number, number, number] | null;

const IDLE: Paddle = { x: 0, z: 0, back: false };
const GRAVITY = toCells(GRAVITY_M_S2);

/** Moves one boat: it floats by its weight, glides along its keel, comes about slowly and drifts with the water. */
export function moveBoat(o: Boat, dt: number, paddle: Paddle, loaded: boolean, boxAt: BoxAt, waterAt: WaterAt, currentAt: CurrentAt): void {
  const b = o.body, wet = submergedFraction({ ...b, height: BOAT_HEIGHT }, waterAt);
  if (wet > 0 || b.onGround) {
    // The bow swings toward the way the rider wants to go (the stern, when backing), and swings on when they stop.
    const side = paddle.back ? -1 : 1, paddling = Math.hypot(paddle.x, paddle.z) > 0.1;
    if (paddling) {
      const off = Math.atan2(-side * paddle.x, -side * paddle.z) - o.yaw;
      const swing = Math.max(-1, Math.min(1, Math.atan2(Math.sin(off), Math.cos(off))));
      o.turn += (swing * BOAT_TURN * BOAT_TURN - 2 * BOAT_TURN * o.turn) * dt;
    } else o.turn /= 1 + (b.onGround ? BOAT_KEEL : BOAT_GLIDE) * dt;
    o.yaw += o.turn * dt;
    // Speeds are against the water, so a current carries the boat: little drag along the keel, much across it.
    const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
    const flow = wet > 0 ? currentAt(Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)) : null, pace = toCells(CURRENT_M_S);
    const cx = (flow?.[0] ?? 0) * pace, cz = (flow?.[2] ?? 0) * pace, rx = b.vx - cx, rz = b.vz - cz;
    const push = side * Math.max(0, side * (paddle.x * fx + paddle.z * fz)) * (paddle.back ? 0.5 : 1) * toCells(BOAT_SPEED_M_S) * (b.onGround ? BOAT_LAND_SPEED : 1);
    let ahead = rx * fx + rz * fz, across = rx * fz - rz * fx;
    ahead += (push - ahead) * Math.min(1, (b.onGround ? BOAT_KEEL : BOAT_GLIDE) * dt);
    across /= 1 + BOAT_KEEL * dt;
    b.vx = cx + ahead * fx + across * fz;
    b.vz = cz + ahead * fz - across * fx;
  }
  b.vy += GRAVITY * ((wet * WATER_DENSITY) / (loaded ? BOAT_LOADED_DENSITY : BOAT_DENSITY) - 1) * dt;
  b.vy = Math.max(-toCells(TERMINAL_SPEED_M_S), b.vy / (1 + BOAT_KEEL * 2 * wet * dt));
  const { vx, vy, vz } = b, hit = moveBody(b, dt, boxAt);
  o.impact = Math.max(o.impact, Math.hypot(hit.hitX ? vx : 0, hit.hitY ? vy : 0, hit.hitZ ? vz : 0) * BLOCK_SIZE_M);
}

/** Every boat in the world. The one with a rider is moved by the player, the others drift. */
export class Boats {
  readonly list: Boat[] = [];
  ridden: Boat | null = null;

  /** Puts a boat with its underside at (x, y, z); null when there are too many. */
  add(x: number, y: number, z: number, yaw: number, hull = 1): Boat | null {
    if (this.list.length >= BOAT_CAP) return null;
    const boat: Boat = { body: { x, y, z, vx: 0, vy: 0, vz: 0, halfWidth: BOAT_HALF_WIDTH, height: BOAT_HEIGHT, onGround: false }, yaw, turn: 0, hull, impact: 0 };
    this.list.push(boat);
    return boat;
  }

  remove(boat: Boat): void {
    this.list.splice(this.list.indexOf(boat), 1);
    if (this.ridden === boat) this.ridden = null;
  }

  /** Lets empty boats drift, and takes hard hits off the hulls. Returns the boats that were hit; one with no hull left is a wreck. */
  update(dt: number, boxAt: BoxAt, waterAt: WaterAt, currentAt: CurrentAt, isLoaded: (x: number, y: number, z: number) => boolean): Boat[] {
    const hit: Boat[] = [];
    for (const o of this.list) {
      const x = Math.floor(o.body.x), y = Math.floor(o.body.y), z = Math.floor(o.body.z);
      // Waits while the land under it is not loaded.
      if (o !== this.ridden && isLoaded(x, y, z) && isLoaded(x, y - 2, z)) moveBoat(o, dt, IDLE, false, boxAt, waterAt, currentAt);
      if (o.impact > BOAT_HIT_SPEED_M_S) {
        o.hull -= (o.impact - BOAT_HIT_SPEED_M_S) * BOAT_CRACK_PER_M_S;
        hit.push(o);
      }
      o.impact = 0;
    }
    return hit;
  }

  /** The empty boat a ray meets first within `reach` cells, and how far along. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, reach: number): { boat: Boat; distance: number } | null {
    let best = null as { boat: Boat; distance: number } | null;
    for (const boat of this.list) {
      const distance: number | null = boat === this.ridden ? null : rayBody(boat.body, ox, oy, oz, dx, dy, dz, best?.distance ?? reach);
      if (distance !== null) best = { boat, distance };
    }
    return best;
  }

  save(): unknown {
    return this.list.map((o) => [o.body.x, o.body.y, o.body.z, o.yaw, o.hull]);
  }

  /** Restores a save; malformed entries are skipped. */
  load(saved: unknown): void {
    this.list.length = 0;
    this.ridden = null;
    if (!Array.isArray(saved)) return;
    for (const e of saved) {
      if (Array.isArray(e) && e.length === 5 && e.every(Number.isFinite) && e[4] > 0) this.add(e[0], e[1], e[2], e[3], Math.min(1, e[4]));
    }
  }
}
