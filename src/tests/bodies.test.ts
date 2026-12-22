import { describe, expect, it } from 'vitest';
import { Creatures, type CreatureContext } from '../creatures/creatures';
import { SPECIES_BY_KEY } from '../creatures/species';
import { mulberry32 } from '../core/random';
import { BLOCKS } from '../engine/blocks';
import { Chunk } from '../engine/chunk';
import { World } from '../engine/world';
import { COLLISION, solidAt, type BoxAt } from '../game/collision';
import { Drops } from '../game/drops';
import { Inventory } from '../game/inventory';
import { Particles } from '../game/particles';
import { Projectiles } from '../game/projectiles';
import { TickKind, TickScheduler } from '../sim/ticks';

const S = (k: string, v = 0) => BLOCKS.state(k, v);
const STONE = COLLISION[S('stone')]!, SLAB = COLLISION[S('stone_slab')]!;
const DT = 1 / 60;
const floor: BoxAt = (_x, y) => (y < 0 ? STONE : 0);

describe('dropped items in water', () => {
  const pool = (_x: number, y: number) => y >= 0 && y < 8;
  const settle = (key: string, current?: [number, number, number]) => {
    const drops = new Drops();
    drops.spawn({ state: S(key), count: 1 }, 0.5, 4, 0.5);
    for (let i = 0; i < 600; i++) drops.update(DT, floor, null, new Inventory(), pool, () => current ?? null);
    return drops.list[0]!.body;
  };
  it('float when lighter than water, sink when heavier, and drift with the current', () => {
    const wood = settle('planks'), stone = settle('stone');
    expect(wood.y).toBeGreaterThan(7.5);
    expect(wood.y).toBeLessThan(8);
    expect(Math.abs(wood.vy)).toBeLessThan(0.05);
    expect(stone.y).toBeCloseTo(0, 3);
    expect(settle('planks', [1, 0, 0]).x).toBeGreaterThan(5);
  });
});

describe('arrows and bits', () => {
  it('an arrow flies over a slab and hits its side', () => {
    const boxAt: BoxAt = (x, y) => (x === 5 && y === 0 ? SLAB : 0);
    expect(solidAt(boxAt, 5.5, 0.25, 0.5)).toBe(true);
    expect(solidAt(boxAt, 5.5, 0.75, 0.5)).toBe(false);
    for (const [y, hits] of [[0.9, 0], [0.3, 1]] as const) {
      const shots = new Projectiles();
      shots.shoot(0.5, y, 0.5, 1, 0, 0, 100, 1, true);
      let n = 0;
      for (let i = 0; i < 5; i++) n += shots.update(DT, boxAt, () => []).length;
      expect(n).toBe(hits);
    }
  });

  it('water stops an arrow within a few meters', () => {
    const range = (wet: boolean) => {
      const shots = new Projectiles();
      shots.shoot(0, 100, 0, 1, 0, 0, 50, 1, true);
      const p = shots.list[0]!;
      for (let i = 0; i < 60; i++) shots.update(DT, () => 0, () => [], () => wet);
      return p.x;
    };
    expect(range(false)).toBeGreaterThan(45);
    expect(range(true)).toBeLessThan(12);
  });

  it('bits of a broken block come to rest on the ground', () => {
    const bits = new Particles();
    bits.burst(S('stone'), 0.5, 1.5, 0.5, 20, mulberry32(1));
    for (let i = 0; i < 50; i++) {
      bits.update(DT, floor);
      for (const p of bits.list) expect(p.y).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('creature bodies', () => {
  function setup() {
    const world = new World();
    for (let cx = -3; cx <= 3; cx++) for (let cz = -3; cz <= 3; cz++) for (let cy = -2; cy <= 3; cy++) world.add(new Chunk(cx, cy, cz, cy < 0 ? S('stone') : 0));
    const ctx: CreatureContext = {
      player: { x: 40.5, y: 0, z: 0.5, vx: 0, vy: 0, vz: 0, halfWidth: 0.47, height: 2.9, onGround: true }, survival: false, day: true, hostiles: 1,
      boxAt: (x, y, z) => COLLISION[world.get(x, y, z)]!, waterAt: (x, y, z) => world.get(x, y, z) === S('water'),
    };
    return { world, ctx, cs: new Creatures(world, mulberry32(3), { bite: () => undefined, sound: () => undefined }) };
  }
  const deer = SPECIES_BY_KEY.get('deer')!;

  it('are hurt by a long fall, not by a hop down, and not in deep water', () => {
    const { world, ctx, cs } = setup();
    for (let x = 8; x < 12; x++) for (let z = -2; z < 3; z++) for (let y = -8; y < 0; y++) world.set(x, y, z, S('water'));
    const high = cs.add(deer, -10.5, 14, 0.5, 100), low = cs.add(deer, 0.5, 3, 0.5, 100), wet = cs.add(deer, 10.5, 14, 0.5, 100);
    for (let i = 0; i < 150; i++) cs.update(DT, ctx);
    expect(high.health).toBeLessThan(100);
    expect(low.health).toBe(100);
    expect(wet.health).toBe(100);
  });

  it('a fatal fall kills once', () => {
    const { ctx, cs } = setup();
    cs.add(deer, 0.5, 40, 0.5, 1).burning = 4;
    for (let i = 0; i < 180 && cs.list.length; i++) cs.update(DT, ctx);
    expect(cs.list.length).toBe(0);
    expect(cs.dying.length).toBe(1);
  });

  it('push apart instead of standing in one another', () => {
    const { ctx, cs } = setup();
    const a = cs.add(deer, 0.5, 0, 0.5, 10), b = cs.add(deer, 0.5, 0, 0.5, 10);
    for (let i = 0; i < 90; i++) { a.mode = b.mode = 'idle'; a.think = b.think = 1; cs.update(DT, ctx); }
    expect(Math.hypot(a.body.x - b.body.x, a.body.z - b.body.z)).toBeGreaterThan((a.body.halfWidth + b.body.halfWidth) * 0.8);
  });

  it('swim to a bank and climb out', () => {
    for (const bank of [0, 1]) {
      const { world, ctx, cs } = setup();
      for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) for (let y = -8; y < 0; y++) world.set(x, y, z, S('water'));
      if (bank) for (let x = 8; x < 20; x++) for (let z = -10; z < 10; z++) world.set(x, 0, z, S('stone'));
      const c = cs.add(deer, 4.5, -2, 0.5, 100);
      for (let i = 0; i < 600 && c.body.x < 10; i++) { c.mode = 'wander'; c.goal = [16, 0.5]; c.think = 1; cs.update(DT, ctx); }
      expect(c.body.x, `bank ${bank}`).toBeGreaterThan(9.9);
      expect(c.body.y).toBeGreaterThanOrEqual(bank - 1e-6);
    }
  });

  it('slide on ice: slow to start and slow to stop', () => {
    const slide = (floor: string) => {
      const { world, ctx, cs } = setup();
      for (let x = -20; x < 40; x++) for (let z = -8; z < 8; z++) world.set(x, -1, z, S(floor));
      const c = cs.add(deer, 0.5, 0, 0.5, 100);
      const run = (n: number, mode: 'wander' | 'idle') => {
        const from = c.body.x;
        for (let i = 0; i < n; i++) { c.mode = mode; c.goal = mode === 'idle' ? null : [35, 0.5]; c.think = 1; cs.update(DT, ctx); }
        return c.body.x - from;
      };
      const start = run(15, 'wander');
      run(120, 'wander');
      return { start, stop: run(120, 'idle') };
    };
    const ice = slide('ice'), stone = slide('stone');
    expect(ice.start).toBeLessThan(stone.start * 0.6);
    expect(ice.stop).toBeGreaterThan(stone.stop * 2);
  });

  it('float high in lava, wade through it slowly and climb out', () => {
    const { world, ctx, cs } = setup();
    for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) for (let y = -8; y < 0; y++) world.set(x, y, z, S('lava'));
    const c = cs.add(deer, 0.5, 6, 0.5, 1e6);
    for (let i = 0; i < 300; i++) { c.mode = 'idle'; c.think = 1; cs.update(DT, ctx); }
    expect(c.body.y).toBeGreaterThan(-1);
    expect(c.body.y).toBeLessThan(-0.2);
    expect(Math.abs(c.body.vy)).toBeLessThan(0.1);
    expect(c.burning).toBeGreaterThan(0);
    const x = c.body.x;
    for (let i = 0; i < 60; i++) { c.mode = 'wander'; c.goal = [16, 0.5]; c.think = 1; cs.update(DT, ctx); }
    expect(c.body.x - x).toBeGreaterThan(0.2);
    expect(c.body.x - x).toBeLessThan((deer.speedM_S / 0.6) * 0.5);
    for (let i = 0; i < 900 && c.body.x < 10; i++) { c.mode = 'wander'; c.goal = [16, 0.5]; c.think = 1; cs.update(DT, ctx); }
    expect(c.body.x).toBeGreaterThan(9.9);
    expect(c.body.y).toBeCloseTo(0, 5);
  });

  it('that hop swim out of water and lava, where there is nothing to hop from', () => {
    for (const fluid of ['water', 'lava']) {
      const { world, ctx, cs } = setup();
      for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) for (let y = -8; y < 0; y++) world.set(x, y, z, S(fluid));
      const c = cs.add(SPECIES_BY_KEY.get('ember_slime')!, 4.5, -1, 0.5, 100);
      for (let i = 0; i < 1200 && c.body.x < 10; i++) { c.mode = 'wander'; c.goal = [16, 0.5]; c.think = 1; cs.update(DT, ctx); }
      expect(c.body.x, fluid).toBeGreaterThan(9.9);
      expect(c.health, fluid).toBe(100);
    }
  });
});

describe('saved ticks', () => {
  it('keep a fire burning after a reload', () => {
    const t = new TickScheduler();
    t.load([[1, 0, 0, TickKind.Fire, 5]]);
    t.resume(0, 0, 0);
    expect(t.size).toBe(1);
  });
});
