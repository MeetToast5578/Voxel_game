import { describe, expect, it } from 'vitest';
import { BLOCKS } from '../engine/blocks';
import { COLLISION, type BoxAt } from '../game/collision';
import type { Input } from '../game/input';
import { Player } from '../game/player';

const STONE = COLLISION[BLOCKS.state('stone')]!;
const DT = 1 / 60;
const keys = (over: Partial<Input> = {}) => ({ moveX: 0, moveZ: 0, jump: false, sprint: false, descend: false, consume: () => false, ...over }) as unknown as Input;

/** A lake for x < 10, `depth` cells deep with its top cell at y = -1, and a bank whose top is `bank` cells above that. */
function lake(depth: number, bank = 0) {
  const boxAt: BoxAt = (x, y) => (y < -depth || (x >= 10 && y < bank) ? STONE : 0);
  // The surface lies at 14/16 of the top water cell.
  const waterAt = (x: number, y: number) => (x < 10 && y >= -depth && y < 0 ? (y === -1 ? 14 / 16 : 1) : 0);
  return { boxAt, waterAt };
}
/** A player in the lake facing the bank (+x). */
function swimmer(y: number, x = 5): Player {
  const p = new Player(x, y, 0.5);
  p.yaw = -Math.PI / 2;
  return p;
}
function run(p: Player, seconds: number, input: Input, l: ReturnType<typeof lake>, each?: () => void): void {
  for (let i = 0; i < seconds / DT; i++) {
    p.update(DT, input, l.boxAt, l.waterAt);
    each?.();
  }
}

describe('swimming', () => {
  it('floats with the eyes above the surface when idle, without bobbing for ever', () => {
    const p = swimmer(-4), l = lake(20);
    run(p, 12, keys(), l);
    let low = Infinity, high = -Infinity;
    run(p, 3, keys(), l, () => { low = Math.min(low, p.eyeY); high = Math.max(high, p.eyeY); });
    expect(low).toBeGreaterThan(-2 / 16);
    expect(high - low).toBeLessThan(0.05);
  });

  it('dives with crouch, and comes back up with jump', () => {
    const p = swimmer(-2.5), l = lake(20);
    run(p, 3, keys({ descend: true }), l);
    expect(p.eyeY).toBeLessThan(-4);
    expect(p.headUnder).toBe(true);
    const deep = p.body.y;
    run(p, 1, keys(), l);
    expect(p.body.y - deep).toBeLessThan(1.5); // nearly weightless: it does not pop up like a cork
    run(p, 6, keys({ jump: true }), l);
    expect(p.headUnder).toBe(false);
  });

  it('swims where the player looks under water, and stays on top when looking only a little down', () => {
    const l = { ...lake(40), boxAt: (() => 0) as BoxAt };
    const down = swimmer(-2.5, -30);
    down.pitch = -1;
    run(down, 3, keys({ moveZ: 1 }), l);
    expect(down.eyeY).toBeLessThan(-3);
    expect(down.body.x).toBeGreaterThan(-29);
    down.pitch = 1;
    run(down, 6, keys({ moveZ: 1 }), l);
    expect(down.headUnder).toBe(false);
    const level = swimmer(-2.5, -30);
    level.pitch = -0.3;
    run(level, 5, keys({ moveZ: 1 }), l, () => expect(level.headUnder).toBe(false));
  });

  it('climbs out onto a bank level with the water or one block above it, not two', () => {
    for (const bank of [0, 1, 2]) for (const jump of [false, true]) {
      const p = swimmer(-2.5), l = lake(20, bank);
      run(p, 6, keys({ moveZ: 1, jump }), l);
      expect(p.body.x > 10, `bank ${bank}, jump ${jump}`).toBe(bank < 2);
      if (bank < 2) expect(p.body.y).toBeGreaterThanOrEqual(bank - 1e-6);
    }
  });

  it('lets go of the bank when the player turns away', () => {
    const p = swimmer(-2.4, 9.4), l = lake(20, 1);
    let i = 0;
    while (p.body.y < -1 && i++ < 300) p.update(DT, keys({ moveZ: 1 }), l.boxAt, l.waterAt);
    expect(i).toBeLessThan(300);
    let top = -Infinity;
    run(p, 1, keys({ moveZ: -1 }), l, () => { top = Math.max(top, p.body.y); });
    expect(top).toBeLessThan(0);
  });

  it('does not climb through a ceiling over the bank', () => {
    const l = lake(20, 0), boxAt: BoxAt = (x, y, z) => (x >= 10 && y >= 2 ? STONE : l.boxAt(x, y, z));
    const p = swimmer(-2.5);
    run(p, 4, keys({ moveZ: 1, jump: true }), { ...l, boxAt });
    expect(p.body.x).toBeLessThan(10);
  });

  it('wades and jumps in shallow water', () => {
    for (const depth of [1, 2]) {
      const p = swimmer(-depth, 0), l = lake(depth);
      p.body.onGround = true;
      run(p, 1, keys({ moveZ: 1 }), l);
      expect(p.body.x).toBeGreaterThan(3); // cells: over 1.8 m/s
      expect(p.body.x).toBeLessThan(7); // but slower than on land
      let top = -Infinity;
      run(p, 1, keys({ jump: true }), l, () => { top = Math.max(top, p.body.y); });
      expect(top + depth).toBeGreaterThan(1.2);
    }
  });

  it('is slowed by deep water before the bottom, but not by a puddle', () => {
    const impact = (depth: number) => {
      const p = swimmer(40, 0), l = lake(depth);
      let hit = 0;
      for (let i = 0; i < 600 && !p.body.onGround; i++) {
        const v = -p.body.vy;
        p.update(DT, keys(), l.boxAt, l.waterAt);
        if (p.body.onGround) hit = v;
      }
      return hit * 0.6;
    };
    expect(impact(1)).toBeGreaterThan(20);
    expect(impact(8)).toBeLessThan(12);
  });

  it('drifts with a river, and can still swim up it', () => {
    const river = { ...lake(20), boxAt: (() => 0) as BoxAt }, none = () => false;
    for (const [moveZ, sign] of [[0, -1], [1, 1]] as const) {
      const p = swimmer(-2.5, -30);
      for (let i = 0; i < 180; i++) p.update(DT, keys({ moveZ }), river.boxAt, river.waterAt, none, () => [-0.6, 0, 0]);
      expect(Math.sign(p.body.x + 30)).toBe(sign);
      expect(Math.abs(p.body.x + 30)).toBeGreaterThan(2);
    }
  });

  it('lava holds a body up and is slow to move in', () => {
    const l = lake(20), p = swimmer(-2.5, 0), none = () => false;
    for (let i = 0; i < 120; i++) p.update(DT, keys({ moveZ: 1 }), l.boxAt, none, none, () => null, l.waterAt);
    expect(p.body.y).toBeGreaterThan(-1.5);
    expect(p.body.x).toBeLessThan(5);
    expect(p.submerged).toBe(0); // it is not wet
  });
});

describe('moving on land', () => {
  const floor: BoxAt = (_x, y) => (y < 0 ? STONE : 0), none = () => false;

  it('keeps its speed through a jump when the keys are let go', () => {
    const p = swimmer(0, 0);
    p.body.onGround = true;
    for (let i = 0; i < 30; i++) p.update(DT, keys({ moveZ: 1 }), floor, none);
    p.update(DT, keys({ moveZ: 1, jump: true }), floor, none);
    const v = p.body.vx;
    for (let i = 0; i < 15; i++) p.update(DT, keys({ jump: true }), floor, none);
    expect(p.body.onGround).toBe(false);
    expect(p.body.vx).toBeGreaterThan(v * 0.8);
  });

  it('slides on ice and stops at once on other ground', () => {
    const slide = (grip: number) => {
      const p = swimmer(0, 0);
      p.body.onGround = true;
      p.grip = grip;
      for (let i = 0; i < 120; i++) p.update(DT, keys({ moveZ: 1 }), floor, none);
      const x = p.body.x;
      for (let i = 0; i < 120; i++) p.update(DT, keys(), floor, none);
      return p.body.x - x;
    };
    expect(slide(1)).toBeLessThan(0.5);
    expect(slide(0.08)).toBeGreaterThan(2);
  });

  it('nears terminal speed in a long fall and never passes it', () => {
    const p = swimmer(5000, 0);
    let fastest = 0;
    for (let i = 0; i < 600; i++) { p.update(DT, keys(), () => 0, none); fastest = Math.max(fastest, -p.body.vy * 0.6); }
    expect(fastest).toBeGreaterThan(48);
    expect(fastest).toBeLessThanOrEqual(50);
  });

  it('is thrown back by a blow', () => {
    const p = swimmer(0, 0);
    p.body.onGround = true;
    p.knock(-1, 0);
    for (let i = 0; i < 60; i++) p.update(DT, keys(), floor, none);
    expect(p.body.x).toBeLessThan(-0.8);
    expect(p.body.onGround).toBe(true);
  });
});
