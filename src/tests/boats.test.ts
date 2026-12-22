import { describe, expect, it } from 'vitest';
import { BLOCK_SIZE_M, BOAT_CAP, BOAT_FLOOR } from '../config';
import { BLOCKS } from '../engine/blocks';
import { Chunk } from '../engine/chunk';
import { World } from '../engine/world';
import { COLLISION } from '../game/collision';
import type { Input } from '../game/input';
import { Play } from '../game/play';
import { Player } from '../game/player';

const S = (key: string) => BLOCKS.state(key), DT = 1 / 60;

/** A lake (surface at y = 0, 6 cells deep) from x = -20 to 19, with banks at both ends that rise 2 cells over it. */
function setup(mode: 'creative' | 'survival' = 'survival') {
  const world = new World();
  for (let cx = -3; cx <= 3; cx++) for (let cy = -1; cy <= 1; cy++) for (let cz = -2; cz <= 2; cz++) world.add(new Chunk(cx, cy, cz, cy < 0 ? S('stone') : 0));
  for (let x = -20; x < 20; x++) for (let z = -32; z < 48; z++) for (let y = -6; y < 0; y++) world.set(x, y, z, S('water'));
  for (let x = 20; x < 24; x++) for (let z = -32; z < 48; z++) for (let y = 0; y < 2; y++) world.set(x, y, z, S('stone'));
  const play = new Play(world, (x, y, z, s) => world.set(x, y, z, s), { sound: () => undefined, sleep: () => true }, mode);
  const player = new Player(-21.5, 0, 0.5);
  player.yaw = -Math.PI / 2; // looking along +x
  player.pitch = -0.7;
  const actions = new Set<string>();
  const keys = { slot: -1, breaking: false, placing: false, moveX: 0, moveZ: 0, jump: false, sprint: false, descend: false, consume: (a: string) => actions.delete(a) };
  const input = keys as unknown as Input;
  const boxAt = (x: number, y: number, z: number) => COLLISION[world.get(x, y, z)]!;
  const water = (x: number, y: number, z: number) => world.get(x, y, z) === S('water');
  let flow: [number, number, number] | null = null;
  const current = (x: number, y: number, z: number) => (water(x, y, z) ? flow : null);
  const run = (seconds: number, each?: () => void) => {
    for (let t = 0; t < seconds; t += DT) {
      player.update(DT, input, boxAt, water, () => false, current);
      play.update(DT, input, player);
      play.tickBoats(DT, player, boxAt, water, current);
      each?.();
    }
  };
  const press = (a: string) => { actions.add(a); run(DT / 2); };
  const board = () => {
    play.inventory.slots[0] = { state: S('boat'), count: 1 };
    press('place');
    return player.boat!;
  };
  return { world, play, player, keys, run, press, board, setFlow: (f: [number, number, number] | null) => { flow = f; } };
}
/** Speed in m/s. */
const speed = (b: { vx: number; vz: number }) => Math.hypot(b.vx, b.vz) * BLOCK_SIZE_M;

describe('boats', () => {
  it('go on water, float with a dry floor, sit deeper under a rider, and settle', () => {
    const { play, player, board, run, keys } = setup(), boat = board();
    expect(boat).toBeTruthy();
    expect(play.inventory.slots[0]).toBeNull();
    run(3);
    const loaded = boat.body.y;
    expect(loaded).toBeCloseTo(-0.3, 1);
    expect(player.body.y).toBeCloseTo(loaded + BOAT_FLOOR, 5);
    expect(player.body.y).toBeGreaterThan(0);
    expect(player.submerged).toBe(0);
    expect(Math.abs(boat.body.vy)).toBeLessThan(0.05);
    keys.descend = true;
    run(DT);
    keys.descend = false;
    run(3);
    expect(player.boat).toBeNull();
    expect(boat.body.y).toBeGreaterThan(loaded + 0.05);
  });

  it('take time to speed up, glide on without paddling, and come about slowly', () => {
    const { player, board, run, keys } = setup(), boat = board();
    keys.moveZ = 1;
    run(0.5);
    const early = speed(boat.body);
    run(2);
    expect(early).toBeLessThan(3);
    expect(speed(boat.body)).toBeGreaterThan(5);
    keys.moveZ = 0;
    run(0.5);
    expect(speed(boat.body)).toBeGreaterThan(3);
    // The rider looks the other way and paddles: the bow swings round over seconds, not at once.
    player.yaw += Math.PI;
    keys.moveZ = 1;
    const from = boat.yaw;
    run(0.3);
    expect(Math.abs(boat.yaw - from)).toBeLessThan(0.6);
    run(4);
    expect(Math.cos(boat.yaw - player.yaw)).toBeGreaterThan(0.95);
    expect(boat.body.vx).toBeLessThan(-3);
  });

  it('back away from a bank without turning round', () => {
    const { board, run, keys, player } = setup(), boat = board();
    Object.assign(boat.body, { x: 10 });
    const yaw = boat.yaw;
    keys.moveZ = -1;
    run(2);
    expect(boat.body.x).toBeLessThan(8);
    expect(Math.cos(boat.yaw - yaw)).toBeGreaterThan(0.99);
    expect(player.body.x).toBe(boat.body.x);
  });

  it('crack on a bank hit at full speed, and break up into planks after a few', () => {
    const { play, player, board, run, keys } = setup(), boat = board();
    const ram = () => { Object.assign(boat.body, { x: 0, vx: 0 }); run(6); };
    keys.moveZ = 1;
    ram();
    const cracked = boat.hull;
    expect(cracked).toBeLessThan(0.9);
    expect(cracked).toBeGreaterThan(0.5);
    // Leaning on the bank, or touching it gently, does no harm.
    run(2);
    expect(boat.hull).toBe(cracked);
    for (let i = 0; i < 5 && player.boat; i++) ram();
    expect(player.boat).toBeNull();
    expect(play.boats.list.length).toBe(0);
    expect(play.drops.list.some((d) => d.stack.state === S('planks'))).toBe(true);
  });

  it('stay where they are left, drift with the current, and can be boarded again or taken back', () => {
    const { play, player, board, run, keys, press, setFlow } = setup(), boat = board();
    run(1);
    // Out beside the bank: onto it, dry.
    player.yaw = Math.PI / 2;
    keys.descend = true;
    run(DT);
    keys.descend = false;
    expect(player.boat).toBeNull();
    expect(player.body.x).toBeLessThan(-20);
    expect(player.body.y).toBeCloseTo(0, 5);
    expect(play.boats.list).toEqual([boat]);
    expect(play.inventory.count(S('boat'))).toBe(0);
    setFlow([0, 0, 1]);
    const z = boat.body.z;
    run(5);
    expect(boat.body.z).toBeGreaterThan(z + 8);
    // The player walks after it.
    Object.assign(player.body, { x: boat.body.x - 2, y: 0, z: boat.body.z, vx: 0, vy: 0, vz: 0 });
    setFlow(null);
    player.yaw = -Math.PI / 2;
    player.pitch = -0.95;
    press('place');
    expect(player.boat).toBe(boat);
    player.yaw = Math.PI / 2;
    keys.descend = true;
    run(DT);
    keys.descend = false;
    Object.assign(player.body, { x: boat.body.x - 2, y: 0, z: boat.body.z, vx: 0, vy: 0, vz: 0 });
    player.yaw = -Math.PI / 2;
    press('break');
    expect(play.boats.list.length).toBe(0);
    expect(play.inventory.count(S('boat'))).toBe(1);
  });

  it('are saved with their rider, also from a save that only knew that the player sat in one', () => {
    const a = setup(), boat = a.board();
    a.play.boats.add(5, 0, 5, 1, 0.5);
    const saved = JSON.parse(JSON.stringify(a.play.save()));
    const b = setup();
    b.play.load(saved);
    b.play.resumeBoat(b.player);
    expect(b.play.boats.list.length).toBe(2);
    expect(b.play.boats.list[1]!.hull).toBe(0.5);
    expect(b.player.boat).toBe(b.play.boats.list[0]);
    expect(b.player.body.x).toBeCloseTo(boat.body.x, 5);
    const old = setup();
    Object.assign(old.player.body, { x: 0.5, y: 0, z: 0.5 });
    old.play.load({ ...saved, boats: undefined, boating: true });
    old.play.resumeBoat(old.player);
    expect(old.player.boat).not.toBeNull();
    old.play.boats.load([['x', 0, 0, 0, 1], [1, 2, 3], null, [1, 2, 3, 0, 0], [1, 2, 3, 0, 9]]);
    expect(old.play.boats.list.map((o) => o.hull)).toEqual([1]);
  });

  it('need room, and are not used up when they cannot be put down', () => {
    const { world, play, player, board } = setup();
    for (let x = -20; x < 20; x++) for (let z = -8; z < 8; z++) if (z !== 0) world.set(x, -1, z, S('stone'));
    board();
    expect(player.boat).toBeNull();
    expect(play.boats.list.length).toBe(0);
    expect(play.inventory.count(S('boat'))).toBe(1);
    for (let i = 0; i < BOAT_CAP; i++) play.boats.add(0, 0, 0, 0);
    expect(play.boats.add(0, 0, 0, 0)).toBeNull();
  });
});
