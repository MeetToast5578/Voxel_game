import { describe, expect, it } from 'vitest';
import { ARENA_RADIUS_M, DOOR_BREACH_S, toCells } from '../config';
import { bagLoot, Creatures, type CreatureContext } from '../creatures/creatures';
import { SPECIES, SPECIES_BY_KEY } from '../creatures/species';
import { mulberry32 } from '../core/random';
import { BLOCKS } from '../engine/blocks';
import { Chunk } from '../engine/chunk';
import { World } from '../engine/world';
import { COLLISION } from '../game/collision';
import type { Input } from '../game/input';
import { Play } from '../game/play';
import { Player } from '../game/player';
import { Simulation } from '../sim/simulation';
import { Generator } from '../worldgen/generator';
import { sitesNear } from '../worldgen/structures';

const S = (k: string, v = 0) => BLOCKS.state(k, v);
const input = (actions: Set<string>) => ({ slot: -1, breaking: false, placing: false, moveX: 0, moveZ: 0, jump: false, sprint: false, descend: false, consume: (a: string) => actions.delete(a) }) as unknown as Input;
function setup(r = 3) {
  const world = new World();
  for (let cx = -r; cx <= r; cx++) for (let cz = -r; cz <= r; cz++) for (let cy = -1; cy <= 0; cy++) world.add(new Chunk(cx, cy, cz, cy < 0 ? S('stone') : 0));
  const play = new Play(world, (x, y, z, s) => world.set(x, y, z, s), { sound: () => undefined, sleep: () => true }, 'survival');
  const cs = new Creatures(world, mulberry32(4), { bite: () => undefined, sound: () => undefined });
  play.creatures = cs;
  const boxAt = (x: number, y: number, z: number) => COLLISION[world.get(x, y, z)]!;
  return { world, play, cs, boxAt };
}

describe('boss arenas', () => {
  const R = toCells(ARENA_RADIUS_M);

  it('a boss called on an altar closes the ring; one called elsewhere does not', () => {
    const gen = new Generator(1), site = sitesNear(1, -900, -900, 900, 900).find((s) => s.kind === 'altar' && gen.structureBase('altar', s.x, s.z) !== null)!;
    const base = gen.structureBase('altar', site.x, site.z)!;
    for (const [x, y, called] of [[site.x + 2, base + 1, true], [site.x + 40, base + 1, false], [site.x + 2, base - 60, false]] as const) {
      const { play } = setup();
      play.seed = 1;
      play.inventory.slots[0] = { state: S('slime_crown'), count: 1 };
      play.update(0, input(new Set(['place'])), new Player(x, y, site.z));
      expect(play.creatures!.list.map((c) => c.species.key)).toEqual(['king_slime']);
      expect(play.arena).toEqual(called ? [site.x + 0.5, site.z + 0.5] : null);
    }
  });

  it('holds the player in while the boss lives, lifts when it falls, and lets a player outside walk in', () => {
    const { play, cs, boxAt } = setup();
    const king = cs.add(SPECIES_BY_KEY.get('king_slime')!, 5, 0, 0, 100), p = new Player(R - 0.1, 0, 0);
    king.altar = [0, 0];
    const step = (x: number, z = 0) => {
      const from = { x: p.body.x, y: p.body.y, z: p.body.z };
      Object.assign(p.body, { x, z, vx: 5, vz: 2 });
      play.holdArena(p, from, boxAt);
    };
    step(R + 0.3);
    expect(Math.hypot(p.body.x, p.body.z)).toBeLessThanOrEqual(R);
    expect(p.body.vx).toBeCloseTo(0);
    expect(p.body.vz).toBeCloseTo(2); // sliding along the ring is free
    // Outside already (woke up in bed after a death): free to stay out, and to come in.
    Object.assign(p.body, { x: R + 5, z: 0 });
    step(R + 5.2);
    expect(p.body.x).toBe(R + 5.2);
    step(R - 1);
    expect(p.body.x).toBe(R - 1);
    cs.damage(king, 1000, 0, 0);
    expect(play.arena).toBeNull();
    step(R + 0.3);
    expect(p.body.x).toBe(R + 0.3);
  });

  it('the ring and the double treasure outlast a save', () => {
    const { cs } = setup(), copy = setup();
    cs.add(SPECIES_BY_KEY.get('king_slime')!, 5, 0, 0, 100).altar = [12.5, -7.5];
    cs.add(SPECIES_BY_KEY.get('wolf')!, 1, 0, 0, 10).tame = true;
    copy.cs.load(JSON.parse(JSON.stringify(cs.save())));
    expect(copy.play.arena).toEqual([12.5, -7.5]);
    expect(copy.cs.list.map((c) => c.tame ?? false)).toEqual([false, true]);
  });

  it('every boss leaves its trophy in its bag', () => {
    for (const s of SPECIES.filter((s) => s.boss || s.guardian)) expect(bagLoot(s, () => 1), s.key).toContainEqual({ state: S(`${s.key}_trophy`), count: 1 });
  });
});

describe('red nights at the door', () => {
  /** A zombie outside a walled room with the player in it; returns the seconds until the door opened, or null. */
  const siege = (red: boolean, kind = 'zombie') => {
    const { world, play, cs, boxAt } = setup();
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) for (let y = 0; y < 5; y++) if (Math.max(Math.abs(x), Math.abs(z)) === 4 || y === 4) world.set(x, y, z, S('planks'));
    for (let y = 0; y < 4; y++) world.set(4, y, 0, S('door', 0));
    const z = cs.add(SPECIES_BY_KEY.get(kind)!, 9, 0, 2.5, 20), p = new Player(0.5, 0, 0.5).body;
    const ctx: CreatureContext = { player: p, survival: true, day: false, hostiles: 1, boxAt, waterAt: () => false, openDoor: red ? (x, y, d) => play.turnDoor(x, y, d) : undefined };
    for (let i = 0; i < 60 * 15; i++) {
      cs.update(1 / 60, ctx);
      for (let k = cs.list.length - 1; k >= 0; k--) if (cs.list[k] !== z) cs.list.splice(k, 1);
      if (BLOCKS.variant(world.get(4, 0, 0)) >= 4) {
        for (let y = 0; y < 4; y++) expect(BLOCKS.variant(world.get(4, y, 0))).toBeGreaterThanOrEqual(4); // the whole door
        const t = i / 60;
        for (let k = 0; k < 60 * 5; k++) cs.update(1 / 60, ctx);
        return { t, inside: z.body.x < 4 };
      }
    }
    return null;
  };
  it('a zombie beats the door open and comes in, only on a red night, and other monsters do not', () => {
    const r = siege(true);
    expect(r?.inside).toBe(true);
    expect(r!.t).toBeGreaterThan(DOOR_BREACH_S);
    expect(siege(false)).toBeNull();
    expect(siege(true, 'brute')).toBeNull();
  });
});

describe('furniture on walls and ceilings', () => {
  it('hangs facing away from its wall, needs one, and falls off as an item when it goes', () => {
    const { world } = setup();
    const popped: string[] = [];
    let sim: Simulation;
    const setBlock = (x: number, y: number, z: number, s: number) => {
      const was = world.get(x, y, z);
      if (world.set(x, y, z, s)) sim.onCellChanged(x, y, z, was);
    };
    sim = new Simulation(world, setBlock);
    sim.popped = (_x, _y, _z, s) => popped.push(BLOCKS.stateName(s));
    const play = new Play(world, setBlock, { sound: () => undefined, sleep: () => true }, 'survival');
    const p = new Player(0.5, 0, 0.5);
    p.yaw = -Math.PI / 2; // looking at +x
    const put = (key: string) => {
      play.inventory.slots[0] = { state: S(key), count: 1 };
      play.update(1, input(new Set(['place'])), p);
      return play.inventory.count(S(key)) === 0;
    };
    for (const key of ['shelf', 'banner', 'painting', 'king_slime_trophy']) {
      setBlock(4, 2, 0, S('stone'));
      p.pitch = 0;
      expect(put(key), key).toBe(true);
      const s = world.get(3, 2, 0);
      expect([BLOCKS.type(s).key, BLOCKS.variant(s) % 4]).toEqual([key, 1]); // facing -x, back to the player
      setBlock(4, 2, 0, 0);
      for (let i = 0; i < 40; i++) sim.step(0, 0);
      expect(world.get(3, 2, 0), key).toBe(0);
      // On the floor there is no wall to hang it on.
      p.pitch = -1.2;
      expect(put(key), key).toBe(false);
    }
    expect(popped.map((n) => n.split('#')[0])).toEqual(['shelf', 'banner', 'painting', 'king_slime_trophy']);
    expect(put('chandelier')).toBe(false);
    setBlock(0, 6, 0, S('stone'));
    p.pitch = 1.5;
    expect(put('chandelier')).toBe(true);
    expect(world.get(0, 5, 0)).toBe(S('chandelier'));
  });
});
