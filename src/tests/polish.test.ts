import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../core/random';
import { Creatures, type CreatureContext } from '../creatures/creatures';
import { findPath } from '../creatures/pathfinding';
import { SPECIES_BY_KEY } from '../creatures/species';
import { BLOCKS } from '../engine/blocks';
import { Chunk } from '../engine/chunk';
import { World } from '../engine/world';
import { COLLISION } from '../game/collision';
import { Particles } from '../game/particles';
import { keyLight } from '../render/sunlight';

const S = (key: string) => BLOCKS.state(key), DT = 1 / 60;

function setup(playerX = 40.5) {
  const world = new World();
  for (let cx = -3; cx <= 3; cx++) for (let cz = -3; cz <= 3; cz++) for (let cy = -1; cy <= 1; cy++) world.add(new Chunk(cx, cy, cz, cy < 0 ? S('stone') : 0, cy < 0 ? 0 : 15));
  const ctx: CreatureContext = {
    player: { x: playerX, y: 0, z: 0.5, vx: 0, vy: 0, vz: 0, halfWidth: 0.47, height: 2.9, onGround: true }, survival: false, day: true, hostiles: 1,
    boxAt: (x, y, z) => COLLISION[world.get(x, y, z)]!, waterAt: () => false,
  };
  return { world, ctx, cs: new Creatures(world, mulberry32(3), { bite: () => undefined, sound: () => undefined }) };
}
const deer = SPECIES_BY_KEY.get('deer')!;

describe('sunlight', () => {
  it('fades to nothing where the sun hands over to the moon, and behind clouds', () => {
    const at = (y: number, cloud = 0) => keyLight([Math.sqrt(1 - y * y), y, 0], cloud, 0.5);
    for (const y of [0.01, -0.01]) expect(Math.max(...at(y).color)).toBe(0);
    expect(at(0.8).color[0]).toBeGreaterThan(0.8);
    expect(at(-0.8).color[2]).toBeGreaterThan(0);
    expect(at(-0.8).dir[1]).toBeGreaterThan(0);
    expect(Math.max(...at(0.8, 1).color)).toBe(0);
    expect(at(0.8, 1).skyShare).toBe(1);
  });
});

describe('creatures', () => {
  it('stop at lava and fire instead of walking in', () => {
    for (const hazard of ['lava', 'fire']) {
      const { world, ctx, cs } = setup();
      // Lava lies in the ground, fire stands on it.
      for (let x = 5; x < 8; x++) for (let z = -20; z < 20; z++) world.set(x, hazard === 'lava' ? -1 : 0, z, S(hazard));
      const c = cs.add(deer, 0.5, 0, 0.5, 100);
      for (let i = 0; i < 300; i++) {
        Object.assign(c, { mode: 'wander', goal: [20.5, c.body.z], think: 1 });
        cs.update(DT, ctx);
      }
      expect(c.body.x, hazard).toBeGreaterThan(1.5);
      expect(c.body.x, hazard).toBeLessThan(5);
      expect(c.health).toBe(100);
    }
  });

  it('find a way round a cell to avoid', () => {
    const solid = (_x: number, y: number) => y < 0, avoid = (x: number, _y: number, z: number) => x === 3 && Math.abs(z) < 3;
    const path = findPath(solid, 0, 0, 0, 6, 0, 0, { height: 2, step: 1, fall: 3, maxNodes: 400 }, avoid);
    expect(path.slice(-3)).toEqual([6, 0, 0]);
    for (let i = 0; i < path.length; i += 3) expect(avoid(path[i]!, path[i + 1]!, path[i + 2]!)).toBe(false);
  });

  it('turn after their course instead of at once, and look at a player close by', () => {
    const { ctx, cs } = setup(3.5), c = cs.add(deer, 0.5, 0, 0.5, 10);
    const still = () => { Object.assign(c, { mode: 'idle', goal: null, think: 1 }); cs.update(DT, ctx); };
    Object.assign(c, { yaw: 0, facing: Math.PI / 2 });
    still();
    expect(c.facing).toBeGreaterThan(1);
    c.yaw = -Math.PI / 2 + 0.8; // the player, along +x, is a little to one side
    for (let i = 0; i < 120; i++) still();
    expect(c.facing).toBeCloseTo(c.yaw, 1);
    expect(c.gaze).toBeCloseTo(-0.8, 1);
    ctx.player.x = 40;
    for (let i = 0; i < 120; i++) still();
    expect(c.gaze).toBeCloseTo(0, 2);
  });

  it('push an empty boat, and so does the player', () => {
    const { ctx, cs } = setup(0.5), boat = { x: 1, y: 0, z: 0.5, vx: 0, vy: 0, vz: 0, halfWidth: 1, height: 1, onGround: false };
    cs.update(DT, { ...ctx, obstacles: [boat] });
    expect(boat.vx).toBeGreaterThan(0);
  });
});

it('air makes no bits (landing on a block\'s edge)', () => {
  const bits = new Particles();
  bits.burst(0, 0.5, 0.5, 0.5);
  expect(bits.list).toEqual([]);
});

it('a leaf sinks slowly and comes to rest', () => {
  const bits = new Particles();
  bits.leaf(S('leaves'), 0.5, 4, 0.5, () => 1);
  for (let i = 0; i < 60; i++) bits.update(DT, (_x, y) => (y < 0 ? 1 : 0));
  expect(bits.list[0]!.y).toBeGreaterThan(1.5);
  for (let i = 0; i < 300; i++) bits.update(DT, (_x, y) => (y < 0 ? 1 : 0));
  expect(bits.list[0]!.y).toBeGreaterThanOrEqual(0);
  expect(bits.list[0]!.y).toBeLessThan(0.6);
});
