import {
  BLOCK_SIZE_M, CHUNK_SIZE, FALLING_CAP, FALL_DELAY_S, GRASS_MIN_LIGHT, LAVA_FLOW_M_S, LEAF_REACH_M, MAX_TICKS_PER_STEP,
  REGROW_CHANCE, CROP_GROW_CHANCE, ICE_FREEZE_CHANCE, ICE_THAW_CHANCE, SAPLING_GROW_CHANCE, RANDOM_TICKS_PER_CHUNK, SIM_HZ, SIM_RADIUS_CHUNKS, SNOW_MELT_CHANCE,
  SNOW_SETTLE_CHANCE, WATER_FLOW_M_S, WEATHER_TICKS_PER_COLUMN, cells, FIRE_AGES, FIRE_SPREAD_CHANCE, FIRE_TICK_S
} from '../config';
import { localIndex, toChunk, toLocal } from '../core/coords';
import type { Chunk } from '../engine/chunk';
import { mulberry32 } from '../core/random';
import { AIR, BLOCKS, FLUID_LEVELS, OPAQUE, SAPLING_SPECIES, SNOW_LAYERS, SOLID } from '../engine/blocks';
import { treeCells, unpackTreeCell } from '../worldgen/trees';
import type { World } from '../engine/world';
import { FallingBlocks } from './falling';
import { TickKind, TickScheduler } from './ticks';
import { climateTemperature, type Precipitation } from './weather';

const S = (key: string, v = 0) => BLOCKS.state(key, v);
const FLAGS = BLOCKS.flags;

/** One kind of fluid: its source and flowing states, how fast it spreads and how much strength it loses per cell. */
interface Fluid {
  source: number;
  flowing: number;
  delay: number;
  drop: number;
}
const flowDelay = (speed: number) => Math.max(1, Math.round((BLOCK_SIZE_M / speed) * SIM_HZ));
const WATER: Fluid = { source: S('water'), flowing: S('flowing_water'), delay: flowDelay(WATER_FLOW_M_S), drop: 1 };
const LAVA: Fluid = { source: S('lava'), flowing: S('flowing_lava'), delay: flowDelay(LAVA_FLOW_M_S), drop: 2 };
const FALLING_FLAG = FLUID_LEVELS;
/** Fire, by age (its variant), and what it burns: wood, leaves, plants and wool; not chests or other blocks with contents. */
export const FIRE = S('fire');
export const isFire = (s: number) => s >= FIRE && s < FIRE + FIRE_AGES;
const KEEPS = new Set(['chest', 'ancient_chest', 'trading_post', 'sign', 'item_frame', 'fire']);
export const BURNS = new Uint8Array(BLOCKS.stateCount);
/** Whether a fire can start at (x, y, z): open air on something solid, or beside something that burns. */
export function canIgnite(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): boolean {
  if (get(x, y, z) !== AIR) return false;
  if ((FLAGS[get(x, y - 1, z)]! & SOLID) !== 0) return true;
  for (let d = 0; d < 6; d++) if (BURNS[get(x + DX[d]!, y + DY[d]!, z + DZ[d]!)]) return true;
  return false;
}
for (const t of BLOCKS.types) {
  if (KEEPS.has(t.key) || t.item) continue;
  const plant = t.shape === 'cross' && !!t.needsSupport && !t.flows;
  if (t.mineWith === 'axe' || plant || ['leaves', 'wool', 'bed'].includes(t.key)) for (let v = 0; v < t.variants; v++) BURNS[t.id + v] = 1;
}

/** Fluid of a state, or null. */
function fluidOf(state: number): Fluid | null {
  if (state === WATER.source || (state >= WATER.flowing && state < WATER.flowing + 2 * FLUID_LEVELS)) return WATER;
  if (state === LAVA.source || (state >= LAVA.flowing && state < LAVA.flowing + 2 * FLUID_LEVELS)) return LAVA;
  return null;
}

/** Strength of a fluid cell: 9 for a source, 8 for falling fluid, else its level (1..8). */
function strength(state: number, f: Fluid): number {
  if (state === f.source) return FLUID_LEVELS + 1;
  const v = state - f.flowing;
  return v >= FALLING_FLAG ? FLUID_LEVELS : v + 1;
}

const flowing = (f: Fluid, level: number, falling = false) => f.flowing + (level - 1) + (falling ? FALLING_FLAG : 0);

const SAND = new Set([S('sand'), S('gravel')]);
const GRASS = S('grass'), DIRT = S('dirt'), LOG = S('log'), LEAVES = S('leaves');
const LOG_TYPE = BLOCKS.typeIndex[LOG], LEAF_TYPE = BLOCKS.typeIndex[LEAVES];
const isLog = (s: number) => BLOCKS.typeIndex[s] === LOG_TYPE;
const isLeaf = (s: number) => BLOCKS.typeIndex[s] === LEAF_TYPE;
const naturalLeaf = (s: number) => isLeaf(s) && (s - LEAVES) % 2 === 0;
const LILY = S('lily_pad'), OBSIDIAN = S('obsidian'), COBBLE = S('cobblestone'), ICE = S('ice'), SNOW = S('snow');
/** Cells fluids wash away: air, plants and thin layers (not snow, which is solid). */
const REPLACEABLE = new Uint8Array(BLOCKS.stateCount);
/** Whether falling sand can enter a cell: air, plants, thin layers and fluids. */
const looseEnters = (s: number) => REPLACEABLE[s] === 1 || fluidOf(s) !== null;
/** Cells that pop off without a solid cell below. */
const NEEDS_SUPPORT = new Uint8Array(BLOCKS.stateCount);
for (const t of BLOCKS.types) {
  for (let s = t.id; s < t.id + t.variants; s++) {
    REPLACEABLE[s] = s === AIR || (t.needsSupport && !t.solid) ? 1 : 0;
    NEEDS_SUPPORT[s] = t.needsSupport ? 1 : 0;
  }
}
/** Fittings that hang on a neighbour: the offsets of the cells that can hold them (any one will do). */
const HOLDERS = new Map<number, readonly (readonly [number, number, number])[]>();
const LADDER_WALL = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const;
for (let v = 0; v < 4; v++) HOLDERS.set(S('ladder', v), [LADDER_WALL[v]!]);
HOLDERS.set(S('lantern'), [[0, 1, 0], [0, -1, 0]]);
HOLDERS.set(S('torch'), [[0, -1, 0]]);
HOLDERS.set(S('chandelier'), [[0, 1, 0]]);
for(const t of BLOCKS.types)if(t.wall)for(let v=0;v<t.variants;v++){const [x,z]=[[1,0],[-1,0],[0,1],[0,-1]][v%4]!;HOLDERS.set(t.id+v,[[-x!,0,-z!]]);}
for (const s of HOLDERS.keys()) NEEDS_SUPPORT[s] = 1;
const LEAF_REACH = cells(LEAF_REACH_M);
const SAPLING_TYPE = BLOCKS.typeIndex[BLOCKS.state('sapling')]!;
/** States random ticks act on: grass, crops still growing, saplings. */
const GROWS = new Uint8Array(BLOCKS.stateCount);
for (const t of BLOCKS.types) {
  if (t.key === 'grass' || t.key === 'sapling') for (let v = 0; v < t.variants; v++) GROWS[t.id + v] = 1;
  else if (t.variantTiles && t.shape === 'cross') for (let v = 0; v < t.variants - 1; v++) GROWS[t.id + v] = 1;
}
/** Crops still growing (a random tick may grow them a stage), for catching up while their chunk was unloaded. */
const CROP = new Uint8Array(BLOCKS.stateCount);
for (const t of BLOCKS.types) if (t.variantTiles && t.shape === 'cross') for (let v = 0; v < t.variants - 1; v++) CROP[t.id + v] = 1;
const FARMLAND = BLOCKS.state('farmland');
const REGROW = [BLOCKS.state('tall_grass'), BLOCKS.state('tall_grass'), BLOCKS.state('tall_grass'), BLOCKS.state('poppy'), BLOCKS.state('dandelion')];
const DX = [1, -1, 0, 0, 0, 0], DY = [0, 0, 1, -1, 0, 0], DZ = [0, 0, 0, 0, 1, -1];

/**
 * Block updates: fluids, falling sand and gravel, plants losing their ground and leaves losing their log (scheduled
 * ticks), and grass (random ticks near the player). It changes cells only through `setBlock`, so light, meshes and saving follow.
 */
export class Simulation {
  readonly ticks = new TickScheduler();
  /** Sand and gravel in the air; the game moves them every tick of its own, for smooth motion. */
  readonly falling: FallingBlocks;
  /** What is falling near the player and the season's temperature offset; snow settles and ice forms from it. */
  weather: { precipitation: Precipitation; seasonC: number } | null = null;
  private readonly rand: () => number;
  /** Chunks with growing crops that were unloaded, and the tick they were unloaded at (saved with the world). */
  private readonly parkedCrops = new Map<number, number>();

  /** Called when a fitting (ladder, torch, lantern) falls off for want of a holder: drop it as an item. */
  popped: (x: number, y: number, z: number, state: number) => void = () => {};

  constructor(private readonly world: World, private readonly setBlock: (x: number, y: number, z: number, s: number) => void, seed = 1) {
    this.rand = mulberry32(seed ^ 0x51ed);
    this.falling = new FallingBlocks(world, setBlock, { enters: looseEnters, isFluid: (s) => fluidOf(s) !== null, falls: (s) => SAND.has(s) });
  }

  /**
   * Schedules the updates a change at (x, y, z) may cause in it and its six neighbours. A removed log also makes the
   * natural leaves within reach check, over the next few seconds, whether another log still holds them.
   */
  onCellChanged(x: number, y: number, z: number, previous = AIR): void {
    this.wake(x, y, z);
    for (let d = 0; d < 6; d++) this.wake(x + DX[d]!, y + DY[d]!, z + DZ[d]!);
    if (!isLog(previous) || isLog(this.world.get(x, y, z))) return;
    for (let dy = -LEAF_REACH; dy <= LEAF_REACH; dy++) for (let dz = -LEAF_REACH; dz <= LEAF_REACH; dz++) for (let dx = -LEAF_REACH; dx <= LEAF_REACH; dx++) {
      if (naturalLeaf(this.world.get(x + dx, y + dy, z + dz))) {
        this.ticks.schedule(x + dx, y + dy, z + dz, TickKind.Decay, SIM_HZ + Math.floor(this.rand() * 4 * SIM_HZ));
      }
    }
  }

  private wake(x: number, y: number, z: number): void {
    const s = this.world.get(x, y, z);
    const f = fluidOf(s);
    if (f) this.ticks.schedule(x, y, z, TickKind.Flow, f.delay);
    else if (SAND.has(s)) this.ticks.schedule(x, y, z, TickKind.Fall, FALL_DELAY_S * SIM_HZ);
    else if (NEEDS_SUPPORT[s]) this.ticks.schedule(x, y, z, TickKind.Support, 1);
    else if (isFire(s)) this.ticks.schedule(x, y, z, TickKind.Fire, Math.round((FIRE_TICK_S[0] + this.rand() * (FIRE_TICK_S[1] - FIRE_TICK_S[0])) * SIM_HZ));
  }

  private touchesFuel(x: number, y: number, z: number): boolean {
    for (let d = 0; d < 6; d++) if (BURNS[this.world.get(x + DX[d]!, y + DY[d]!, z + DZ[d]!)]) return true;
    return false;
  }

  /**
   * A fire's tick: water beside it or rain from open sky puts it out; otherwise each burnable neighbour may catch,
   * it may creep over the grass beside it (leaving dirt), and it grows older, burning out at the last age or once
   * nothing holds it up.
   */
  private fire(x: number, y: number, z: number): void {
    const s = this.world.get(x, y, z);
    if (!isFire(s)) return;
    let wet = this.weather?.precipitation === 'rain' && (this.world.column(x >> 4, z >> 4)?.skyTop[((z & 15) << 4) | (x & 15)] ?? Infinity) <= y;
    for (let d = 0; d < 6 && !wet; d++) wet = fluidOf(this.world.get(x + DX[d]!, y + DY[d]!, z + DZ[d]!)) === WATER;
    if (wet) {
      this.setBlock(x, y, z, AIR);
      return;
    }
    for (let d = 0; d < 6; d++) {
      const nx = x + DX[d]!, ny = y + DY[d]!, nz = z + DZ[d]!, n = this.world.get(nx, ny, nz);
      if (BURNS[n] && this.rand() < FIRE_SPREAD_CHANCE) this.setBlock(nx, ny, nz, FIRE);
      // Flames also lick through the air to the next thing that burns.
      else if (n === AIR && this.rand() < FIRE_SPREAD_CHANCE && this.touchesFuel(nx, ny, nz)) this.setBlock(nx, ny, nz, FIRE);
      else if (n === AIR && DY[d] === 0 && this.world.get(nx, ny - 1, nz) === GRASS && this.rand() < FIRE_SPREAD_CHANCE / 2) {
        this.setBlock(nx, ny - 1, nz, DIRT);
        this.setBlock(nx, ny, nz, FIRE);
      }
    }
    const held = (FLAGS[this.world.get(x, y - 1, z)]! & SOLID) !== 0 || this.touchesFuel(x, y, z);
    const age = s - FIRE + 1;
    this.setBlock(x, y, z, age >= FIRE_AGES || !held ? AIR : FIRE + age);
  }

  /** A chunk unloads: if crops grow in it, remember when. */
  parkGrowth(chunk: Chunk): void {
    if (chunk.states.some((s) => CROP[s] || BLOCKS.typeIndex[s] === SAPLING_TYPE)) this.parkedCrops.set(chunk.key, this.ticks.now);
  }

  /**
   * A chunk loads again: its crops grow the stages they would have grown meanwhile, on average (as random ticks would
   * with light), and saplings become trees as often as they would have (shortcut: light and water are not checked).
   */
  catchUp(chunk: Chunk): void {
    const parked = this.parkedCrops.get(chunk.key);
    if (parked === undefined) return;
    this.parkedCrops.delete(chunk.key);
    const ticks = ((this.ticks.now - parked) * RANDOM_TICKS_PER_CHUNK) / 4096, expected = ticks * CROP_GROW_CHANCE;
    if (expected <= 0) return;
    // A sapling has grown by now with the chance that one of its random ticks grew it.
    const treeChance = 1 - Math.exp(-ticks * SAPLING_GROW_CHANCE);
    for (let i = 0; i < 4096; i++) {
      const s = chunk.get(i);
      if (BLOCKS.typeIndex[s] === SAPLING_TYPE) {
        if (this.rand() < treeChance) this.growTree(chunk.cx * CHUNK_SIZE + (i & 15), chunk.cy * CHUNK_SIZE + (i >> 8), chunk.cz * CHUNK_SIZE + ((i >> 4) & 15), s);
        continue;
      }
      if (!CROP[s]) continue;
      const t = BLOCKS.type(s), stages = Math.floor(expected + this.rand());
      if (stages <= 0) continue;
      const x = chunk.cx * CHUNK_SIZE + (i & 15), y = chunk.cy * CHUNK_SIZE + (i >> 8), z = chunk.cz * CHUNK_SIZE + ((i >> 4) & 15);
      this.setBlock(x, y, z, Math.min(t.id + t.variants - 1, s + stages));
    }
  }

  saveGrowth(): [number, number][] {
    return [...this.parkedCrops];
  }

  loadGrowth(saved: unknown): void {
    if (!Array.isArray(saved)) return;
    for (const e of saved) if (Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1])) this.parkedCrops.set(e[0], e[1]);
  }

  /** One simulation step: due scheduled ticks, then random ticks around (px, pz) (cells). */
  step(px: number, pz: number): void {
    this.ticks.now++;
    for (const t of this.ticks.takeDue(MAX_TICKS_PER_STEP)) {
      // A tick across the edge of the loaded area waits for its chunk instead of being lost.
      if (!this.world.isLoaded(t.x, t.y, t.z)) {
        this.ticks.defer(t);
        continue;
      }
      if (t.kind === TickKind.Flow) this.flow(t.x, t.y, t.z);
      else if (t.kind === TickKind.Fall) this.fall(t.x, t.y, t.z);
      else if (t.kind === TickKind.Decay) { if (naturalLeaf(this.world.get(t.x, t.y, t.z))) this.leaves(t.x, t.y, t.z); }
      else if (t.kind === TickKind.Fire) this.fire(t.x, t.y, t.z);
      else this.support(t.x, t.y, t.z);
    }
    this.randomTicks(toChunk(Math.floor(px)), toChunk(Math.floor(pz)));
    this.weatherTicks(toChunk(Math.floor(px)), toChunk(Math.floor(pz)));
  }

  /**
   * Snow and ice at the top of each column near the player: snow settles in layers while it snows and below
   * freezing, still water freezes over when cold, and both melt again when it is warm.
   */
  /** Whether a cell has solid ground or ice beside it: ice grows out from the banks, not in scattered cells. */
  private byShore(x: number, y: number, z: number): boolean {
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if ((FLAGS[this.world.get(x + dx, y, z + dz)]! & SOLID) !== 0) return true;
    return false;
  }

  private weatherTicks(pcx: number, pcz: number): void {
    const w = this.weather;
    if (!w) return;
    for (const column of this.world.columns.values()) {
      if (Math.abs(column.cx - pcx) > SIM_RADIUS_CHUNKS || Math.abs(column.cz - pcz) > SIM_RADIUS_CHUNKS) continue;
      for (let n = 0; n < WEATHER_TICKS_PER_COLUMN; n++) {
        const i = Math.floor(this.rand() * 256);
        const x = column.cx * CHUNK_SIZE + (i & 15), z = column.cz * CHUNK_SIZE + (i >> 4), y = column.skyTop[i]!;
        if (!this.world.isLoaded(x, y + 1, z)) continue;
        const temp = climateTemperature(column.climate[i]!) + w.seasonC;
        const s = this.world.get(x, y, z), above = this.world.get(x, y + 1, z);
        const r = this.rand();
        if (temp <= 0) {
          if (s === WATER.source && above === AIR && r < ICE_FREEZE_CHANCE && this.byShore(x, y, z)) this.setBlock(x, y, z, ICE);
          else if (w.precipitation === 'snow' && r < SNOW_SETTLE_CHANCE) {
            if (above >= SNOW && above < SNOW + SNOW_LAYERS - 1) this.setBlock(x, y + 1, z, above + 1);
            else if (above === AIR && (FLAGS[s]! & OPAQUE) !== 0) this.setBlock(x, y + 1, z, SNOW);
          }
        } else if (temp > 2) {
          if (s === ICE && r < ICE_THAW_CHANCE) this.setBlock(x, y, z, WATER.source);
          else if (above >= SNOW && above < SNOW + SNOW_LAYERS && r < SNOW_MELT_CHANCE) this.setBlock(x, y + 1, z, above === SNOW ? AIR : above - 1);
        }
      }
    }
  }

  private flow(x: number, y: number, z: number): void {
    let s = this.world.get(x, y, z);
    const f = fluidOf(s);
    if (!f) return;
    // Moving lava sets burnable things beside it alight.
    if (f === LAVA) for (let d = 0; d < 6; d++) if (DY[d] === 0 && BURNS[this.world.get(x + DX[d]!, y, z + DZ[d]!)] && this.rand() < 0.3) this.setBlock(x + DX[d]!, y, z + DZ[d]!, FIRE);
    if (s !== f.source) {
      // A flowing cell takes the strongest supply around it, or dries up.
      let target: number;
      const above = this.world.get(x, y + 1, z);
      if (fluidOf(above) === f) target = flowing(f, FLUID_LEVELS, true);
      else {
        let best = 0, sources = 0;
        for (let d = 0; d < 6; d++) {
          if (DY[d] !== 0) continue;
          const n = this.world.get(x + DX[d]!, y, z + DZ[d]!);
          if (fluidOf(n) !== f) continue;
          best = Math.max(best, strength(n, f));
          if (n === f.source) sources++;
        }
        const below = this.world.get(x, y - 1, z);
        // Two water sources side by side over solid ground (or more water) make a new source.
        if (f === WATER && sources >= 2 && ((FLAGS[below]! & SOLID) !== 0 || below === f.source)) target = f.source;
        else {
          const level = best - f.drop;
          target = level >= 1 ? flowing(f, Math.min(FLUID_LEVELS, level)) : AIR;
        }
      }
      if (target !== s) {
        this.setBlock(x, y, z, target);
        s = target;
        if (target === AIR) return;
      }
    }
    // Spread: down if it can, otherwise sideways.
    const below = this.world.get(x, y - 1, z);
    if (this.world.isLoaded(x, y - 1, z) && this.canEnter(below, f, FLUID_LEVELS)) {
      this.enter(x, y - 1, z, below, f, flowing(f, FLUID_LEVELS, true));
      return;
    }
    // Fluid resting on more of itself does not spread sideways.
    if (fluidOf(below) === f) return;
    const out = strength(s, f) - f.drop;
    if (out < 1) return;
    for (let d = 0; d < 6; d++) {
      if (DY[d] !== 0) continue;
      const nx = x + DX[d]!, nz = z + DZ[d]!;
      if (!this.world.isLoaded(nx, y, nz)) continue;
      const n = this.world.get(nx, y, nz);
      if (this.canEnter(n, f, out)) this.enter(nx, y, nz, n, f, flowing(f, Math.min(FLUID_LEVELS, out)));
    }
  }

  /** Whether fluid f with `level` may flow into a cell holding `n`. */
  private canEnter(n: number, f: Fluid, level: number): boolean {
    if (REPLACEABLE[n]) return true;
    const g = fluidOf(n);
    if (g === null) return false;
    if (g !== f) return true; // the other fluid: they react
    return n !== f.source && strength(n, f) < level && n < f.flowing + FALLING_FLAG;
  }

  private enter(x: number, y: number, z: number, n: number, f: Fluid, state: number): void {
    const g = fluidOf(n);
    if (g && g !== f) {
      // Water and lava meeting harden: a lava source to obsidian, anything else to cobblestone.
      this.setBlock(x, y, z, n === LAVA.source ? OBSIDIAN : COBBLE);
      return;
    }
    this.setBlock(x, y, z, state);
  }

  private fall(x: number, y: number, z: number): void {
    const s = this.world.get(x, y, z);
    if (!SAND.has(s) || !this.world.isLoaded(x, y - 1, z)) return;
    if (!looseEnters(this.world.get(x, y - 1, z))) return;
    // Everything loose above it comes down with it, as one column.
    const column = [s];
    for (let n = this.world.get(x, y + 1, z); SAND.has(n); n = this.world.get(x, y + column.length, z)) column.push(n);
    if (this.falling.busy > 0 && this.falling.busy + column.length > FALLING_CAP) {
      this.ticks.schedule(x, y, z, TickKind.Fall, 2);
      return;
    }
    column.forEach((state, k) => {
      this.setBlock(x, y + k, z, AIR);
      this.falling.add(state, x, y + k, z);
    });
  }

  private support(x: number, y: number, z: number): void {
    const s = this.world.get(x, y, z);
    if (!NEEDS_SUPPORT[s]) return;
    const holders = HOLDERS.get(s);
    if (holders) {
      if (holders.some(([dx, dy, dz]) => (FLAGS[this.world.get(x + dx, y + dy, z + dz)]! & SOLID) !== 0)) return;
      if (!holders.every(([dx, dy, dz]) => this.world.isLoaded(x + dx, y + dy, z + dz))) return;
      this.setBlock(x, y, z, AIR);
      this.popped(x, y, z, s);
      return;
    }
    const below = this.world.get(x, y - 1, z);
    const ok = s === LILY ? below === WATER.source : (FLAGS[below]! & SOLID) !== 0;
    if (!ok && this.world.isLoaded(x, y - 1, z)) this.setBlock(x, y, z, AIR);
  }

  /** A fixed number of random cells per chunk near the player, whatever the view distance. */
  private randomTicks(pcx: number, pcz: number): void {
    for (const chunk of this.world.chunks.values()) {
      if (Math.abs(chunk.cx - pcx) > SIM_RADIUS_CHUNKS || Math.abs(chunk.cz - pcz) > SIM_RADIUS_CHUNKS) continue;
      if (!chunk.states.some((s) => GROWS[s])) continue;
      for (let n = 0; n < RANDOM_TICKS_PER_CHUNK; n++) {
        const i = Math.floor(this.rand() * 4096);
        const s = chunk.get(i);
        if (!GROWS[s]) continue;
        const x = chunk.cx * CHUNK_SIZE + (i & 15), y = chunk.cy * CHUNK_SIZE + (i >> 8), z = chunk.cz * CHUNK_SIZE + ((i >> 4) & 15);
        if (s === GRASS) this.grass(x, y, z);
        else if (BLOCKS.typeIndex[s] === SAPLING_TYPE) this.sapling(x, y, z, s);
        else this.crop(x, y, z, s);
      }
    }
  }

  private lightAbove(x: number, y: number, z: number): number {
    const c = this.world.chunkAt(x, y + 1, z);
    if (!c) return 0;
    const i = localIndex(toLocal(x), toLocal(y + 1), toLocal(z));
    return Math.max(c.skyLight(i), c.blockLight(i));
  }

  /** Grass under an opaque cell dies back to dirt; lit grass spreads to nearby lit dirt. */
  private grass(x: number, y: number, z: number): void {
    if ((FLAGS[this.world.get(x, y + 1, z)]! & OPAQUE) !== 0) {
      this.setBlock(x, y, z, DIRT);
      return;
    }
    if (this.lightAbove(x, y, z) < GRASS_MIN_LIGHT) return;
    // Bare grass slowly grows back its plants.
    if (this.world.get(x, y + 1, z) === AIR && this.rand() < REGROW_CHANCE) {
      this.setBlock(x, y + 1, z, REGROW[Math.floor(this.rand() * REGROW.length)]!);
      return;
    }
    const tx = x + Math.floor(this.rand() * 3) - 1, ty = y + Math.floor(this.rand() * 4) - 2, tz = z + Math.floor(this.rand() * 3) - 1;
    if (this.world.get(tx, ty, tz) !== DIRT) return;
    if ((FLAGS[this.world.get(tx, ty + 1, tz)]! & OPAQUE) !== 0 || this.lightAbove(tx, ty, tz) < GRASS_MIN_LIGHT) return;
    this.setBlock(tx, ty, tz, GRASS);
  }

  /** Crops grow a stage now and then where it is light enough. */
  private crop(x: number, y: number, z: number, s: number): void {
    const t = BLOCKS.type(s);
    // Farmland grows crops faster, and faster still with water within four cells.
    const farmed = this.world.get(x, y - 1, z) === FARMLAND, boost = farmed ? (this.waterNear(x, y - 1, z) ? 3 : 1.5) : 1;
    if (s - t.id < t.variants - 1 && this.lightAbove(x, y - 1, z) >= GRASS_MIN_LIGHT && this.rand() < CROP_GROW_CHANCE * boost) this.setBlock(x, y, z, s + 1);
  }

  private waterNear(x: number, y: number, z: number): boolean {
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (fluidOf(this.world.get(x + dx, y, z + dz)) === WATER) return true;
    return false;
  }

  /** A sapling with light grows into its species' tree, where the tree has room. */
  private sapling(x: number, y: number, z: number, s: number): void {
    if (this.lightAbove(x, y - 1, z) < GRASS_MIN_LIGHT || this.rand() >= SAPLING_GROW_CHANCE) return;
    this.growTree(x, y, z, s);
  }

  /** Bone meal: a crop grows a stage and a sapling becomes its tree at once. Returns whether anything grew. */
  fertilise(x: number, y: number, z: number): boolean {
    const s = this.world.get(x, y, z), t = BLOCKS.type(s);
    if (BLOCKS.typeIndex[s] === SAPLING_TYPE) {
      this.growTree(x, y, z, s);
      return true;
    }
    if (!t.variantTiles || s - t.id >= t.variants - 1) return false;
    this.setBlock(x, y, z, s + 1);
    return true;
  }

  /** The sapling at (x, y, z) becomes its species' tree, wherever the tree has room. */
  private growTree(x: number, y: number, z: number, s: number): void {
    const species = SAPLING_SPECIES[s - BLOCKS.types[SAPLING_TYPE]!.id]!;
    for (const [key, state] of treeCells(Math.floor(this.rand() * 1e9), x, z, species)) {
      const [dx, dy, dz] = unpackTreeCell(key);
      const cx = x + dx, cy = y - 1 + dy, cz = z + dz;
      const here = this.world.get(cx, cy, cz);
      if (this.world.isLoaded(cx, cy, cz) && (here === AIR || REPLACEABLE[here] || (here === s && dx === 0 && dz === 0))) this.setBlock(cx, cy, cz, state);
    }
  }

  /** Natural leaves with no log within reach (through leaves and logs) decay. */
  private leaves(x: number, y: number, z: number): void {
    const seen = new Set<number>([0]);
    let frontier = [[x, y, z]];
    for (let step = 0; step < LEAF_REACH && frontier.length > 0; step++) {
      const next: number[][] = [];
      for (const [cx, cy, cz] of frontier) {
        for (let d = 0; d < 6; d++) {
          const nx = cx! + DX[d]!, ny = cy! + DY[d]!, nz = cz! + DZ[d]!;
          // Offsets stay within the reach, so they pack into one number.
          const key = ((nx - x + 64) * 128 + (ny - y + 64)) * 128 + (nz - z + 64) - (64 * 128 + 64) * 128 - 64;
          if (seen.has(key)) continue;
          seen.add(key);
          if (!this.world.isLoaded(nx, ny, nz)) return; // unknown: decide later
          const n = this.world.get(nx, ny, nz);
          if (isLog(n)) return;
          if (isLeaf(n)) next.push([nx, ny, nz]);
        }
      }
      frontier = next;
    }
    this.setBlock(x, y, z, AIR);
  }
}

/** For tests: which fluid a state is ('water', 'lava' or null) and its strength. */
export function fluidInfo(state: number): { fluid: 'water' | 'lava' | null; strength: number } {
  const f = fluidOf(state);
  return { fluid: f === WATER ? 'water' : f === LAVA ? 'lava' : null, strength: f ? strength(state, f) : 0 };
}

