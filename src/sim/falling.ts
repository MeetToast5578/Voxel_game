import {
  FALLING_HIT_PER_M_S, FALLING_HIT_REST_S, FALLING_HIT_SPEED_M_S, FALLING_SHOW_S, FALLING_WATER_DRAG, BLOCK_SIZE_M, GRAVITY_M_S2, TERMINAL_SPEED_M_S, WATER_DENSITY, WATER_DRAG_PER_M, toCells,
} from '../config';
import { BLOCKS } from '../engine/blocks';
import type { World } from '../engine/world';
import type { Body } from '../game/physics';

/** A block of sand or gravel in the air. Units are cells; it falls straight down its column. */
export interface FallingBlock {
  state: number;
  x: number;
  /** Height of its underside. */
  y: number;
  z: number;
  vy: number;
  /** Once landed it is a block again; it is still drawn for this many seconds, until the terrain shows it. */
  rest: number;
  wet: boolean;
  /** It waits, because the land around it is not loaded. */
  held: boolean;
  /** Brightness it was last drawn with. */
  light: number;
}

const GRAVITY = toCells(GRAVITY_M_S2);

/** Loose blocks on their way down: they speed up as they fall, sink through water, hurt what they land on and turn back into blocks. */
export class FallingBlocks {
  readonly list: FallingBlock[] = [];
  /** A block plunges into water or lands, at `speed` m/s. */
  onEvent: (kind: 'splash' | 'land', f: FallingBlock, speed: number) => void = () => {};
  /** A block strikes a body. */
  onStrike: (body: Body, damage: number, f: FallingBlock) => void = () => {};
  /** A block found no room where it came down. */
  onLost: (f: FallingBlock) => void = () => {};
  /** Blocks on the move, without those that wait for land to load. */
  busy = 0;
  private clock = 0;
  /** When each body can be struck again: a whole column coming down is one blow. */
  private readonly safeUntil = new WeakMap<Body, number>();

  /** `enters` says whether a loose block can fall into a cell of that state, `isFluid` whether the state is a fluid, `falls` whether it is a loose block. */
  constructor(private readonly world: World, private readonly setBlock: (x: number, y: number, z: number, s: number) => void,
    private readonly rules: { enters(state: number): boolean; isFluid(state: number): boolean; falls(state: number): boolean }) {}

  add(state: number, x: number, y: number, z: number, vy = 0): void {
    this.busy++;
    this.list.push({ state, x, y, z, vy, rest: 0, held: false, wet: this.rules.isFluid(this.world.get(x, Math.floor(y), z)), light: 1 });
  }

  update(dt: number, targets: readonly Body[] = []): void {
    this.clock += dt;
    let kept = 0, busy = 0;
    // In the order they were let go, lowest of a column first, so each lands on the one before it.
    for (const f of this.list) {
      if (!this.move(f, dt, targets)) continue;
      this.list[kept++] = f;
      if (!f.held) busy++;
    }
    this.list.length = kept;
    this.busy = busy;
  }

  /** Moves one block; false once it is gone. */
  private move(f: FallingBlock, dt: number, targets: readonly Body[]): boolean {
    if (f.rest > 0) return (f.rest -= dt) > 0;
    let cell = Math.floor(f.y);
    f.held = !this.world.isLoaded(f.x, cell, f.z);
    if (f.held) return true;
    const from = f.y;
    f.vy -= GRAVITY * (f.wet ? Math.max(0.2, 1 - WATER_DENSITY / BLOCKS.type(f.state).density) : 1) * dt;
    if (f.wet) f.vy /= 1 + (FALLING_WATER_DRAG + WATER_DRAG_PER_M * BLOCK_SIZE_M * -f.vy) * dt;
    f.vy = Math.max(-toCells(TERMINAL_SPEED_M_S), f.vy);
    const speed = -f.vy * BLOCK_SIZE_M, to = f.y + f.vy * dt;
    let landed = false;
    while (to < cell) {
      if (!this.world.isLoaded(f.x, cell - 1, f.z)) {
        // Hangs at the edge of the loaded land until the rest is there.
        f.y = cell;
        f.vy = 0;
        f.held = true;
        return true;
      }
      const below = this.world.get(f.x, cell - 1, f.z);
      if (!this.rules.enters(below)) {
        landed = true;
        break;
      }
      cell--;
      const wet = this.rules.isFluid(below);
      if (wet && !f.wet) this.onEvent('splash', { ...f, y: cell + 1 }, speed);
      f.wet = wet;
    }
    f.y = landed ? cell : to;
    this.strike(f, from, speed, targets);
    if (landed) this.land(f, cell, speed);
    return !landed || f.rest > 0;
  }

  private strike(f: FallingBlock, from: number, speed: number, targets: readonly Body[]): void {
    if (speed <= FALLING_HIT_SPEED_M_S) return;
    for (const b of targets) {
      if (b.y + b.height <= f.y || b.y >= from + 1 || Math.abs(b.x - f.x - 0.5) >= b.halfWidth + 0.5 || Math.abs(b.z - f.z - 0.5) >= b.halfWidth + 0.5) continue;
      if (this.clock < (this.safeUntil.get(b) ?? 0)) continue;
      this.safeUntil.set(b, this.clock + FALLING_HIT_REST_S);
      this.onStrike(b, (speed - FALLING_HIT_SPEED_M_S) * FALLING_HIT_PER_M_S, f);
    }
  }

  private land(f: FallingBlock, cell: number, speed: number): void {
    // Something may have been put where it came to rest: then it lies on top of that.
    let y = cell;
    while (y < cell + 8 && !this.rules.enters(this.world.get(f.x, y, f.z))) y++;
    if (!this.rules.enters(this.world.get(f.x, y, f.z)) || !this.world.isLoaded(f.x, y, f.z)) {
      this.onLost(f);
      return;
    }
    f.y = y;
    f.vy = 0;
    f.rest = FALLING_SHOW_S;
    this.setBlock(f.x, y, f.z, f.state);
    this.onEvent('land', f, speed);
  }

  /** Blocks still in the air, for saving. */
  save(): unknown {
    return this.list.filter((f) => !f.rest).map((f) => [BLOCKS.stateName(f.state), f.x, f.y, f.z, f.vy]);
  }

  /** Restores a save; malformed entries are skipped. */
  load(saved: unknown): void {
    if (!Array.isArray(saved)) return;
    for (const e of saved) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !Number.isSafeInteger(e[1]) || !Number.isFinite(e[2]) || !Number.isSafeInteger(e[3]) || !Number.isFinite(e[4])) continue;
      const state = BLOCKS.parseStateName(e[0]);
      if (state !== null && this.rules.falls(state)) this.add(state, e[1], e[2], e[3], Math.min(0, e[4]));
    }
  }
}
