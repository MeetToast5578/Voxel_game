import {
  AIR_DRIFT, CLIMB_OUT_M, CLIMB_OUT_M_S, DIVE_LIFT, LAVA_LIFT, CURRENT_M_S, DIVE_PITCH, LAVA_DENSITY, LAVA_DRAG, PLAYER_KNOCK_M_S, PLAYER_KNOCK_UP_M_S, SWIM_SPRINT, WADE_DRIFT_M_S, WADE_MAX, WATER_BOB_DRAG,
  AIR_ACCEL, AIR_JUMP_FACTOR, EYE_HEIGHT_M, GLIDE_FALL_M_S, FALL_GRAVITY_FACTOR, JUMP_CUT, FLY_FAST_FACTOR, FLY_SPEED_M_S, GRAVITY_M_S2, GROUND_ACCEL, JUMP_SPEED_M_S, JUMP_GRACE_S, JUMP_BUFFER_S, PLAYER_DENSITY,
  PLAYER_HALF_WIDTH_M, PLAYER_HEIGHT_M, SPRINT_SPEED_M_S, STEP_HEIGHT_M, STEP_SMOOTH_S, SWIM_THRUST_M_S2,
  TERMINAL_SPEED_M_S, WALK_SPEED_M_S, BOAT_SPEED_M_S, WATER_DENSITY, WATER_DRAG_PER_M, toCells, BLOCK_SIZE_M, CROUCH_FACTOR, CLIMB_SPEED_M_S, CURRENT_ACCEL_M_S2, HOOK_HOLD_M, HOOK_PULL_M_S, HOOK_RANGE_M, DASH_COOLDOWN_S, DASH_SPEED_M_S, DASH_TAP_S, WINGS_FALL_M_S, WINGS_SPEED, ROCKET_FUEL_S, ROCKET_SPEED_M_S
} from '../config';
import type { BoxAt } from './collision';
import type { Input } from './input';
import { moveBody, overlapsSolid, type Body, type MoveResult } from './physics';

/** How full of water cell (x, y, z) is, from 0 to 1 (true: full). */
export type WaterAt = (x: number, y: number, z: number) => boolean | number;

const GRAVITY = toCells(GRAVITY_M_S2);
// Drag a = -k |v| v: with v in cells per second, k in 1/m becomes k * (m per cell) per cell.
const WATER_DRAG = WATER_DRAG_PER_M * BLOCK_SIZE_M;

/** Fraction of the body's volume inside water cells, from 0 to 1. */
export function submergedFraction(b: Body, waterAt: WaterAt): number {
  const x0 = b.x - b.halfWidth, x1 = b.x + b.halfWidth, z0 = b.z - b.halfWidth, z1 = b.z + b.halfWidth;
  const y0 = b.y, y1 = b.y + b.height;
  let wet = 0;
  for (let y = Math.floor(y0); y < y1; y++) {
    for (let z = Math.floor(z0); z < z1; z++) {
      const oz = Math.min(z1, z + 1) - Math.max(z0, z);
      for (let x = Math.floor(x0); x < x1; x++) {
        const oy = Math.min(y1, y + Number(waterAt(x, y, z))) - Math.max(y0, y);
        if (oy <= 0) continue;
        wet += oy * oz * (Math.min(x1, x + 1) - Math.max(x0, x));
      }
    }
  }
  return wet / ((x1 - x0) * (z1 - z0) * (y1 - y0));
}

/** The player's body and its movement: walking, jumping, swimming and flying. Units are cells. */
export class Player {
  readonly body: Body;
  yaw = 0;
  pitch = 0;
  flying = false;
  submerged = 0;
  /** Whether the eyes are under water. */
  headUnder = false;
  /** Grip of the feet on what they stand on: 1 usually, less on ice. */
  grip = 1;
  /** While pulling up onto a ledge out of the water: the height of the ledge (cells). */
  private climbTo: number | null = null;
  /** Camera offset that eases out a step, so stepping up or down is not a jolt. */
  private stepOffset = 0;
  private jumpGrace = 0;
  private jumpBuffer = 0;
  private jumpWasHeld = false;
  /** Rising from a jump that releasing the key can still cut short. */
  private jumping = false;
  /** From accessories: extra speed as a fraction, jumps allowed in the air, and gliding while jump is held. */
  speedBonus = 0;
  airJumps = 0;
  glide = false;
  private airJumpsUsed = 0;
  /** Glider Wings: a slow, fast-moving glide while jump is held. Rocket Boots: holding jump in the air, with no jumps
   * left, thrusts upward while the fuel lasts (seconds; refilled on the ground). */
  wings = false;
  rocket = false;
  fuel = ROCKET_FUEL_S;
  /** Dash Boots: a double tap of a direction dashes that way. `dashed` is set when it happens (the game clears it). */
  dash = false;
  dashed = false;
  private clock = 0;
  private tapAt = -1;
  private tapDir: [number, number] = [0, 0];
  private dashAt = -9;
  private dashLeft = 0;
  private wasWishing = false;
  /** Where the grappling hook holds fast (cells), or null: it pulls the player there and holds them until a jump. */
  hook: [number, number, number] | null = null;
  /** Set when an air jump happens, for a puff of effect; the game clears it. */
  airJumped = false;

  constructor(x: number, y: number, z: number) {
    this.body = {
      x, y, z, vx: 0, vy: 0, vz: 0, onGround: false,
      halfWidth: toCells(PLAYER_HALF_WIDTH_M), height: toCells(PLAYER_HEIGHT_M),
    };
  }

  /** A second tap of the same direction soon after the first dashes that way (with Dash Boots, off cooldown). */
  private tryDash(wx: number, wz: number, dt: number): void {
    this.clock += dt;
    const wishing = Math.hypot(wx, wz) > 0.5, fresh = wishing && !this.wasWishing;
    this.wasWishing = wishing;
    if (!fresh || !this.dash) return;
    const again = this.clock - this.tapAt < DASH_TAP_S && wx * this.tapDir[0] + wz * this.tapDir[1] > 0.7;
    this.tapAt = this.clock;
    this.tapDir = [wx, wz];
    if (!again || this.clock - this.dashAt < DASH_COOLDOWN_S) return;
    const len = Math.hypot(wx, wz), v = toCells(DASH_SPEED_M_S);
    this.body.vx = (wx / len) * v;
    this.body.vz = (wz / len) * v;
    this.dashAt = this.clock;
    this.dashLeft = 0.18;
    this.dashed = true;
  }

  /** A blow throws the player along (dx, dz) and a little up, unless they fly or sit in a boat. */
  knock(dx: number, dz: number): void {
    const b = this.body, len = Math.hypot(dx, dz);
    if (this.flying || this.boating || len < 1e-6) return;
    b.vx += (dx / len) * toCells(PLAYER_KNOCK_M_S);
    b.vz += (dz / len) * toCells(PLAYER_KNOCK_M_S);
    if (b.onGround) b.vy = toCells(PLAYER_KNOCK_UP_M_S);
    b.onGround = false;
  }

  /** Eye position in cells. */
  get eyeY(): number {
    return this.body.y + toCells(EYE_HEIGHT_M) - this.stepOffset;
  }

  /** Unit view direction. */
  direction(): [number, number, number] {
    const c = Math.cos(this.pitch);
    return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c];
  }

  /** Crouching: walking slowly, and not off edges. */
  crouching = false;
  /** Riding a boat: it floats on the water and goes fast there, and drags slowly on land. */
  boating = false;

  /** Whether the body touches a climbable cell (a ladder) at its feet or middle. */
  private onLadder(climbAt: (x: number, y: number, z: number) => boolean): boolean {
    const b = this.body, x = Math.floor(b.x), z = Math.floor(b.z);
    return climbAt(x, Math.floor(b.y + 0.1), z) || climbAt(x, Math.floor(b.y + b.height / 2), z);
  }

  /** Whether anything solid is under the body's footprint if it stood at (x, z). */
  private supported(x: number, z: number, boxAt: BoxAt): boolean {
    const b = this.body, y = Math.floor(b.y - 0.05), w = b.halfWidth - 0.01;
    for (const cx of [x - w, x + w]) for (const cz of [z - w, z + w]) if (boxAt(Math.floor(cx), y, Math.floor(cz)) !== 0) return true;
    return false;
  }

  /**
   * `currentAt` gives the flow of the water in a cell as a unit-ish vector (x, y, z), or null: flowing water pushes a
   * swimmer along it, and falling water pushes down. `lavaAt` is like `waterAt`: a body floats higher in lava, and
   * moves through it slowly.
   */
  update(dt: number, input: Input, boxAt: BoxAt, waterAt: WaterAt, climbAt: (x: number, y: number, z: number) => boolean = () => false,
    currentAt: (x: number, y: number, z: number) => readonly [number, number, number] | null = () => null, lavaAt: WaterAt = () => 0): void {
    const b = this.body;
    this.jumpGrace = b.onGround ? JUMP_GRACE_S : Math.max(0, this.jumpGrace - dt);
    const pressed = input.jump && !this.jumpWasHeld;
    this.jumpBuffer = pressed ? JUMP_BUFFER_S : Math.max(0, this.jumpBuffer - dt);
    if (b.onGround) this.airJumpsUsed = 0;
    this.jumpWasHeld = input.jump;
    this.crouching = false;
    if (input.consume('fly')) {
      this.flying = !this.flying;
      b.vy = 0;
    }
    // Wish direction in the horizontal plane.
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let wx = fx * input.moveZ - fz * input.moveX, wz = fz * input.moveZ + fx * input.moveX;
    const len = Math.hypot(wx, wz);
    if (len > 1) { wx /= len; wz /= len; }
    this.submerged = submergedFraction(b, waterAt);
    const ey = Math.floor(this.eyeY);
    this.headUnder = this.eyeY - ey < Number(waterAt(Math.floor(b.x), ey, Math.floor(b.z)));
    const molten = submergedFraction(b, lavaAt), ladder = this.onLadder(climbAt);
    // Standing in water that is not too deep is walking, only slower; a ladder is climbed under water too.
    const wading = b.onGround && this.submerged < WADE_MAX;
    const swimming = !ladder && (molten > 0.05 || (this.submerged > 0.05 && !wading));
    if (this.flying || this.boating || swimming || ladder) {
      this.jumpGrace = this.jumpBuffer = 0;
    }
    if (this.flying || this.boating || this.hook || input.descend || len < 0.1) this.climbTo = null;

    if (this.flying) {
      const speed = toCells(FLY_SPEED_M_S) * (input.sprint ? FLY_FAST_FACTOR : 1);
      const blend = Math.min(1, GROUND_ACCEL * dt);
      b.vx += (wx * speed - b.vx) * blend;
      b.vz += (wz * speed - b.vz) * blend;
      b.vy += (((input.jump ? 1 : 0) - (input.descend ? 1 : 0)) * speed - b.vy) * blend;
      moveBody(b, dt, boxAt, 0);
    } else if (this.boating) {
      const x = Math.floor(b.x), z = Math.floor(b.z), feet = Math.floor(b.y + 0.05);
      const afloat = waterAt(x, feet, z) || waterAt(x, Math.floor(b.y - 0.1), z);
      const speed = toCells(BOAT_SPEED_M_S) * (afloat ? 1 : 0.1);
      const blend = Math.min(1, 1.5 * dt);
      b.vx += (wx * speed - b.vx) * blend;
      b.vz += (wz * speed - b.vz) * blend;
      // A current carries the boat along.
      const flow = afloat ? currentAt(x, feet - 1, z) ?? currentAt(x, feet, z) : null;
      if (flow) {
        b.vx += flow[0] * toCells(CURRENT_ACCEL_M_S2) * dt;
        b.vz += flow[2] * toCells(CURRENT_ACCEL_M_S2) * dt;
      }
      // The hull rides on the surface: rise while the feet are under water, rest on it, fall when off it.
      if (waterAt(x, feet, z)) b.vy = Math.min(toCells(3), b.vy + toCells(20) * dt);
      else if (afloat) {
        b.vy = 0;
        b.y = Math.floor(b.y - 0.1) + 1;
      }
      else b.vy = Math.max(-toCells(TERMINAL_SPEED_M_S), b.vy - GRAVITY * dt);
      // No stepping: a bank higher than the water stops the boat.
      this.move(dt, boxAt, 0);
      if (afloat && b.vy === 0) b.onGround = true;
    } else if (this.hook) {
      // On the hook: pulled toward its point, then held there. A jump lets go with a hop; air jumps come back.
      this.airJumpsUsed = 0;
      const [hx, hy, hz] = this.hook, dx = hx - b.x, dy = hy - (b.y + b.height * 0.5), dz = hz - b.z, d = Math.hypot(dx, dy, dz) || 1;
      if (pressed || d > toCells(HOOK_RANGE_M) + 2) {
        this.hook = null;
        if (pressed) {
          b.vy = toCells(JUMP_SPEED_M_S);
          this.jumping = true;
        }
      } else {
        const pull = d < toCells(HOOK_HOLD_M) ? 0 : toCells(HOOK_PULL_M_S), blend = Math.min(1, 10 * dt);
        b.vx += ((dx / d) * pull - b.vx) * blend;
        b.vy += ((dy / d) * pull - b.vy) * blend;
        b.vz += ((dz / d) * pull - b.vz) * blend;
      }
      this.move(dt, boxAt, toCells(STEP_HEIGHT_M));
    } else if (this.climbTo !== null) {
      // Pulling up out of the water: straight up the wall until the feet clear the ledge, then onto it.
      const over = b.y > this.climbTo + 0.1, forward = toCells(over ? WALK_SPEED_M_S : 0.5);
      b.vx = wx * forward;
      b.vz = wz * forward;
      b.vy = over ? 0 : toCells(CLIMB_OUT_M_S);
      const r = this.move(dt, boxAt, 0);
      // Done, stopped by a ceiling, or turned away from the wall.
      if (over || r.hitY || !(r.hitX || r.hitZ) || this.climbTo - b.y > toCells(CLIMB_OUT_M)) this.climbTo = null;
    } else if (swimming) {
      this.airJumpsUsed = 0;
      const f = Math.min(1, this.submerged + molten);
      // The stroke: along the look when under water or looking well down, else along the surface; jump and crouch add
      // up and down. Little of the body in water gives little to push against.
      const steer = this.headUnder || this.pitch < -DIVE_PITCH ? this.pitch : 0;
      const ahead = (Math.cos(steer) - 1) * input.moveZ;
      const ux = wx + fx * ahead, uy = Math.sin(steer) * input.moveZ + (input.jump ? 1 : 0) - (input.descend ? 1 : 0), uz = wz + fz * ahead;
      const stroke = (toCells(SWIM_THRUST_M_S2) * (input.sprint ? SWIM_SPRINT : 1) * (1 + this.speedBonus) * Math.min(1, f * 2) * dt) / Math.max(1, Math.hypot(ux, uy, uz));
      b.vx += ux * stroke;
      b.vy += uy * stroke;
      b.vz += uz * stroke;
      // Buoyancy balances gravity with `rest` of the body under, and hardly more than that when all of it is.
      const inLava = molten > this.submerged, rest = PLAYER_DENSITY / (inLava ? LAVA_DENSITY : WATER_DENSITY);
      b.vy += GRAVITY * (Math.min(f / rest, 1 + (inLava ? LAVA_LIFT : DIVE_LIFT)) - 1) * dt;
      // Drag works against the speed through the water, so a current carries the body along with it. It grows with that
      // speed and with how much of the body is under (solved implicitly, so a hard plunge stays stable).
      const flow = currentAt(Math.floor(b.x), Math.floor(b.y + b.height * 0.3), Math.floor(b.z)), pace = flow ? toCells(CURRENT_M_S) : 0;
      const cx = (flow?.[0] ?? 0) * pace, cy = (flow?.[1] ?? 0) * pace, cz = (flow?.[2] ?? 0) * pace;
      const drag = 1 / (1 + (WATER_DRAG * Math.hypot(b.vx - cx, b.vy - cy, b.vz - cz) * f + (inLava ? LAVA_DRAG : 0)) * dt);
      b.vx = cx + (b.vx - cx) * drag;
      b.vy = cy + ((b.vy - cy) * drag) / (1 + WATER_BOB_DRAG * f * dt);
      b.vz = cz + (b.vz - cz) * drag;
      // Swimming against a bank at the surface pulls the player out onto it.
      const r = this.move(dt, boxAt, toCells(STEP_HEIGHT_M));
      if ((r.hitX || r.hitZ) && !this.headUnder && !input.descend && len > 0.1) this.climbTo = this.ledge(r, wx, wz, boxAt);
    } else {
      this.crouching = input.descend && b.onGround;
      const gliding = this.wings && !b.onGround && input.jump && b.vy < 0;
      const speed = toCells(input.sprint && !this.crouching ? SPRINT_SPEED_M_S : WALK_SPEED_M_S) * (this.crouching ? CROUCH_FACTOR : 1) * (1 + this.speedBonus) * (gliding ? WINGS_SPEED : 1) * (1 - 0.5 * this.submerged);
      if (b.onGround) this.fuel = ROCKET_FUEL_S;
      // In the air there is nothing to brake against: momentum carries on, and the keys only bend it.
      const drifting = len < 0.1 && Math.hypot(b.vx, b.vz) < toCells(SPRINT_SPEED_M_S);
      const blend = Math.min(1, (b.onGround ? GROUND_ACCEL * this.grip : ladder ? GROUND_ACCEL : drifting ? AIR_DRIFT : AIR_ACCEL) * dt);
      // A current more than knee-deep carries a wader along slowly.
      const flow = this.submerged > 0.35 ? currentAt(Math.floor(b.x), Math.floor(b.y + 0.5), Math.floor(b.z)) : null;
      const carry = flow ? toCells(WADE_DRIFT_M_S) * this.submerged : 0;
      this.tryDash(wx, wz, dt);
      if ((this.dashLeft -= dt) <= 0) {
        b.vx += (wx * speed + (flow?.[0] ?? 0) * carry - b.vx) * blend;
        b.vz += (wz * speed + (flow?.[2] ?? 0) * carry - b.vz) * blend;
      }
      // Crouching never steps off an edge: movement that would leave nothing underfoot stops, per axis.
      if (this.crouching && this.supported(b.x, b.z, boxAt)) {
        if (!this.supported(b.x + b.vx * dt, b.z, boxAt)) b.vx = 0;
        if (!this.supported(b.x, b.z + b.vz * dt, boxAt)) b.vz = 0;
      }
      if (ladder) {
        // On a ladder: walking or jumping climbs, crouching climbs down, otherwise the player holds on.
        const climb = toCells(CLIMB_SPEED_M_S);
        b.vy = input.moveZ !== 0 || input.jump ? climb : input.descend ? -climb : 0;
      } else {
        if ((input.jump || this.jumpBuffer > 0) && this.jumpGrace > 0) {
          b.vy = toCells(JUMP_SPEED_M_S);
          this.jumpGrace = this.jumpBuffer = 0;
          this.jumping = true;
        } else if (pressed && this.jumpGrace <= 0 && this.airJumpsUsed < this.airJumps) {
          b.vy = toCells(JUMP_SPEED_M_S) * AIR_JUMP_FACTOR;
          this.airJumpsUsed++;
          this.jumping = true;
          this.airJumped = true;
        }
        // Releasing jump early cuts the rise short, once per jump.
        if (this.jumping && !input.jump && b.vy > 0) {
          b.vy *= JUMP_CUT;
          this.jumping = false;
        }
        if (b.vy <= 0) this.jumping = false;
        // Air drag grows with the square of the speed and balances gravity at terminal speed.
        const fast = b.vy / toCells(TERMINAL_SPEED_M_S);
        b.vy = Math.max(-toCells(TERMINAL_SPEED_M_S), b.vy - GRAVITY * (b.vy < 0 ? FALL_GRAVITY_FACTOR * (1 - fast * fast) : 1) * dt);
        if (this.glide && input.jump && b.vy < -toCells(GLIDE_FALL_M_S)) b.vy = -toCells(GLIDE_FALL_M_S);
        if (gliding && b.vy < -toCells(WINGS_FALL_M_S)) b.vy = -toCells(WINGS_FALL_M_S);
        // Rocket Boots: once the jumps are spent and the rise is over, holding jump burns fuel to climb.
        if (this.rocket && input.jump && !b.onGround && !this.jumping && this.airJumpsUsed >= this.airJumps && this.fuel > 0) {
          this.fuel -= dt;
          b.vy = Math.max(b.vy, toCells(ROCKET_SPEED_M_S));
        }
      }
      this.move(dt, boxAt, toCells(STEP_HEIGHT_M));
    }
    this.stepOffset *= Math.max(0, 1 - dt / STEP_SMOOTH_S);
  }

  private move(dt: number, boxAt: BoxAt, step: number): MoveResult {
    const r = moveBody(this.body, dt, boxAt, step);
    this.stepOffset += r.stepped;
    return r;
  }

  /** Height of the ledge over the wall just swum into, if it is within reach and the body fits up there; else null. */
  private ledge(hit: MoveResult, wx: number, wz: number, boxAt: BoxAt): number | null {
    const b = this.body, dx = hit.hitX ? Math.sign(wx) * 0.3 : 0, dz = hit.hitZ ? Math.sign(wz) * 0.3 : 0;
    if (dx === 0 && dz === 0) return null;
    // Heights are tried in eighths of a cell, on the grid ledges lie on (slabs, snow layers).
    for (let y = Math.ceil(b.y * 8) / 8; y <= b.y + toCells(CLIMB_OUT_M); y += 1 / 8) {
      if (overlapsSolid({ ...b, y }, boxAt)) return null;
      if (!overlapsSolid({ ...b, x: b.x + dx, y, z: b.z + dz }, boxAt)) return y;
    }
    return null;
  }
}
