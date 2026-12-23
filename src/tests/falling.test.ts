import { describe, expect, it } from 'vitest';
import { FALLING_CAP } from '../config';
import { BLOCKS } from '../engine/blocks';
import { Chunk } from '../engine/chunk';
import { World } from '../engine/world';
import type { Body } from '../game/physics';
import { Simulation } from '../sim/simulation';

const S = (key: string, v = 0) => BLOCKS.state(key, v);
const SAND = S('sand'), DT = 1 / 60;

/** Open air over a stone floor (top at y = 0), wired like the game: block updates at 20 Hz, bodies at 60 Hz. */
function setup() {
  const world = new World();
  for (let cx = -1; cx <= 1; cx++) for (let cz = -1; cz <= 1; cz++) for (let cy = -1; cy <= 5; cy++) world.add(new Chunk(cx, cy, cz, cy < 0 ? S('stone') : 0));
  const sim: Simulation = new Simulation(world, (x, y, z, s) => set(x, y, z, s), 1);
  const set = (x: number, y: number, z: number, s: number) => {
    const previous = world.get(x, y, z);
    if (world.set(x, y, z, s)) sim.onCellChanged(x, y, z, previous);
  };
  let tick = 0;
  const run = (seconds: number, targets: Body[] = [], each?: () => void) => {
    for (let t = 0; t < seconds; t += DT) {
      sim.falling.update(DT, targets);
      if (tick++ % 3 === 0) sim.step(0, 0);
      each?.();
    }
  };
  const moving = () => sim.falling.list.filter((f) => !f.rest);
  const count = (x: number, z: number) => { let n = 0; for (let y = 0; y < 90; y++) if (world.get(x, y, z) === SAND) n++; return n; };
  return { world, sim, set, run, moving, count };
}
/** A column of `n` sand on a stone at `y`, which is then taken away. */
function column(w: ReturnType<typeof setup>, x: number, y: number, z: number, n: number): void {
  w.world.set(x, y, z, S('stone'));
  for (let k = 1; k <= n; k++) w.world.set(x, y + k, z, SAND);
  w.set(x, y, z, 0);
}
const person = (x: number, z: number): Body => ({ x, y: 0, z, vx: 0, vy: 0, vz: 0, halfWidth: 0.47, height: 2.9, onGround: true });

describe('falling sand', () => {
  it('a column falls together, speeds up, and lands as the same blocks in a stack', () => {
    const w = setup();
    column(w, 3, 30, 3, 5);
    w.run(0.3);
    expect(w.moving().length).toBe(5);
    const early = -w.moving()[0]!.vy;
    w.run(0.4);
    const ys = w.moving().map((f) => f.y);
    for (let i = 1; i < 5; i++) expect(ys[i]! - ys[i - 1]!).toBeCloseTo(1, 5);
    expect(-w.moving()[0]!.vy).toBeGreaterThan(early * 1.8);
    w.run(3);
    for (let y = 0; y < 5; y++) expect(w.world.get(3, y, 3)).toBe(SAND);
    expect(w.count(3, 3)).toBe(5);
    expect(w.sim.falling.list.length).toBe(0);
  });

  it('survives a save in mid-air, and waits while the ground is not loaded', () => {
    const w = setup();
    column(w, 3, 30, 3, 3);
    w.run(0.5);
    const saved = JSON.parse(JSON.stringify(w.sim.falling.save()));
    expect(saved.length).toBe(3);
    const back = setup();
    back.sim.falling.load([...saved, ['nope', 1, 1, 1, 0], ['sand', 1.5, 1, 1, 0], ['stone', 1, 1, 1, 0], null, 'x', ['sand', 1000, 5, 1000, 0]]);
    expect(back.sim.falling.list.length).toBe(4);
    back.run(4);
    expect(back.count(3, 3)).toBe(3);
    expect(back.sim.falling.list.length).toBe(1);
    expect(back.sim.falling.list[0]!.y).toBe(5);
    expect(back.sim.falling.busy).toBe(0); // the one left waits for its land, and takes nobody's turn
    // Nothing that has already landed is saved a second time.
    const landed = setup();
    column(landed, 3, 2, 3, 1);
    while (!landed.sim.falling.list.some((f) => f.rest)) landed.run(DT);
    expect(landed.sim.falling.save()).toEqual([]);
  });

  it('splashes into water and sinks slowly through it', () => {
    const w = setup(), events: string[] = [];
    w.sim.falling.onEvent = (kind) => events.push(kind);
    for (let y = 0; y < 8; y++) for (let x = -2; x <= 8; x++) for (let z = -2; z <= 8; z++) w.world.set(x, y, z, S('water'));
    column(w, 3, 25, 3, 1);
    let deep = 0;
    w.run(6, [], () => { const f = w.moving()[0]; if (f && f.y < 3) deep = Math.max(deep, -f.vy * 0.6); });
    expect(events).toEqual(['splash', 'land']);
    expect(deep).toBeGreaterThan(0.5);
    expect(deep).toBeLessThan(3);
    expect(w.world.get(3, 0, 3)).toBe(SAND);
  });

  it('hurts what it lands on by its speed, once per blow, and not whoever stands beside it', () => {
    const blow = (height: number, x: number) => {
      const w = setup(), hits: number[] = [];
      w.sim.falling.onStrike = (_b, damage) => hits.push(damage);
      column(w, 3, height, 3, 3);
      w.run(3, [person(x, 3.5)]);
      return hits;
    };
    const low = blow(5, 3.5), high = blow(30, 3.5);
    expect(high.length).toBe(1);
    expect(high[0]!).toBeGreaterThan((low[0] ?? 0) * 2);
    expect(blow(30, 5.5)).toEqual([]);
  });

  it('lands on top of a block put in its way', () => {
    const w = setup();
    column(w, 3, 20, 3, 2);
    w.run(0.3);
    w.set(3, 4, 3, S('stone'));
    w.run(3);
    expect([w.world.get(3, 5, 3), w.world.get(3, 6, 3)]).toEqual([SAND, SAND]);
  });

  it('a big collapse goes in batches and loses nothing', () => {
    const w = setup();
    for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) {
      w.world.set(x, 6, z, S('stone'));
      w.world.set(x, 7, z, SAND);
      w.world.set(x, 8, z, SAND);
    }
    for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) w.set(x, 6, z, 0);
    let most = 0;
    w.run(8, [], () => { most = Math.max(most, w.sim.falling.list.length); });
    expect(most).toBeGreaterThan(100);
    expect(most).toBeLessThanOrEqual(FALLING_CAP);
    for (let x = -10; x < 10; x++) for (let z = -10; z < 10; z++) expect([w.world.get(x, 0, z), w.world.get(x, 1, z)]).toEqual([SAND, SAND]);
  });
});
