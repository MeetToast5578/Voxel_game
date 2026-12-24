/**
 * Block types and states. A type owns `variants` consecutive states. States are numbered at startup in table order;
 * saves store state names ('key' or 'key#variant'), never numbers, so the table can be reordered freely.
 */

export type RenderLayer = 'none' | 'opaque' | 'cutout' | 'water' | 'ice';
export type BlockShape = 'cube' | 'cross' | 'layer' | 'slab' | 'boxes';
export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'sword' | 'hoe' | 'spear' | 'hammer';
/** A box inside a cell, in sixteenths: [x0, y0, z0, x1, y1, z1]. */
export type Box = readonly [number, number, number, number, number, number];

export interface BlockTiles {
  top: string;
  side: string;
  bottom: string;
}

export interface BlockType {
  /** First state of the type (its variant 0). */
  readonly id: number;
  /** Stable lowercase name used in saves. */
  readonly key: string;
  readonly name: string;
  readonly variants: number;
  readonly solid: boolean;
  /** Fills its cell and hides neighbour faces. */
  readonly opaque: boolean;
  /** Faces between two cells of this type are not drawn (water, glass). */
  readonly cullSame: boolean;
  readonly lightEmission: number;
  /** Seconds to break by hand. */
  readonly hardness: number;
  readonly layer: RenderLayer;
  readonly shape: BlockShape;
  readonly tiles: BlockTiles;
  /** Direct sunlight stops here (everything except air, clear glass and thin shapes). */
  readonly blocksSky: boolean;
  readonly falls: boolean;
  readonly flows: boolean;
  /** Holds up the block above it. */
  readonly supports: boolean;
  /** kg per cubic metre, for loose bodies. */
  readonly density: number;
  /** For a slab: the key of its full block. */
  readonly slabOf?: string;
  /** Not a block at all, only held (sticks, tools, food): it cannot be placed. */
  readonly item?: boolean;
  /** Most of it in one inventory slot (default 64). */
  readonly maxStack?: number;
  /** A tile per variant for every face (crop growth stages). */
  readonly variantTiles?: readonly string[];
  /** Decorative per-variant face sets, independent of crop growth. */
  readonly variantFaces?: readonly BlockTiles[];
  /** Tile of the face the block looks towards: variant % 4 is the facing (+x, -x, +z, -z). */
  readonly front?: string;
  /** The boxes of a 'boxes' shape, by variant. */
  readonly boxes?: (variant: number) => readonly Box[];
  /** Hunger restored by eating it. */
  readonly food?: number;
  /** For a tool: what it is, its tier (0 wood, 1 stone, 2 iron) and how many uses it has. */
  readonly tool?: { readonly kind: ToolKind; readonly tier: number; readonly durability: number };
  /** The tool that breaks this faster, and the tier needed for it to drop anything (unset: drops by hand). */
  readonly mineWith?: ToolKind;
  readonly needsTier?: number;
  /** What breaking it gives: another key, or '' for nothing (default: itself, variant 0). */
  readonly drops?: string;
  /** Armour: the body slot it is worn on (0 head, 1 chest, 2 legs, 3 feet), damage points it stops, °C of cold it
   * keeps off, and how many hits it takes. */
  readonly armour?: { readonly slot: number; readonly protection: number; readonly warmth: number; readonly durability: number };
  /** A magic weapon: right click casts a bolt of `damage` for `mana`, at most once per `cooldown` seconds. */
  readonly spell?: { readonly damage: number; readonly mana: number; readonly cooldown: number; readonly speed: number };
  /** Worn in an accessory slot: what it does while worn. */
  readonly accessory?: Accessory;
  /** A potion, drunk with right click: a status effect for some seconds (see game/effects.ts), health back at once, or
   * poison and bleeding cured. */
  /** A boss's treasure bag: right click opens it for the loot of that species (its key). */
  readonly bag?: string;
  readonly potion?: { readonly text: string; readonly effect?: string; readonly seconds?: number; readonly heal?: number; readonly cures?: boolean };
  /** Seconds it burns in a furnace. */
  readonly fuel?: number;
  /** What is left when it is used up as fuel or emptied (a bucket). */
  readonly emptiesTo?: string;
  /** What a furnace makes of it. */
  readonly smeltsTo?: string;
  /** Hangs on the wall behind it (variant % 4 is the way it faces: +x, -x, +z, -z), and falls off without one. */
  readonly wall?: boolean;
  /** It falls off without a solid cell below (plants, torches). */
  readonly needsSupport?: boolean;
}

export type BlockSpec = Pick<BlockType, 'key' | 'name' | 'tiles'> & Partial<Omit<BlockType, 'id' | 'key' | 'name' | 'tiles'>>;

const NAME_PATTERN = /^([a-z0-9_]+)(?:#([1-9][0-9]*))?$/;

/** Bits of `BlockRegistry.flags`. */
export const OPAQUE = 1, SOLID = 2, BLOCKS_SKY = 4, CULL_SAME = 8, FLUID = 16, PLANT = 32;

export class BlockRegistry {
  readonly types: readonly BlockType[];
  readonly stateCount: number;
  /** Per state: OPAQUE | SOLID | ... bits. Read directly in hot loops. */
  readonly flags: Uint8Array;
  /** Per state: block light emitted, 0..15. */
  readonly emission: Uint8Array;
  /** Per state: index of its type in `types`. */
  readonly typeIndex: Uint16Array;
  private readonly byKey = new Map<string, BlockType>();

  constructor(specs: readonly BlockSpec[]) {
    const types: BlockType[] = [];
    let next = 0;
    for (const s of specs) {
      if (!NAME_PATTERN.test(s.key) || s.key.includes('#')) throw new Error(`Invalid block key '${s.key}'`);
      if (this.byKey.has(s.key)) throw new Error(`Duplicate block key '${s.key}'`);
      const variants = s.variants ?? 1;
      if (!Number.isInteger(variants) || variants < 1) throw new Error(`Block '${s.key}' needs at least 1 variant`);
      const layer = s.layer ?? 'opaque';
      const shape = s.shape ?? 'cube';
      const solid = s.solid ?? true;
      const type: BlockType = {
        variants, solid, layer, shape,
        opaque: s.opaque ?? (layer === 'opaque' && shape === 'cube'),
        cullSame: s.cullSame ?? false,
        lightEmission: s.lightEmission ?? 0,
        hardness: s.hardness ?? 1.5,
        blocksSky: s.blocksSky ?? !(layer === 'none' || shape !== 'cube' || (layer === 'cutout' && (s.cullSame ?? false))),
        falls: s.falls ?? false,
        flows: s.flows ?? false,
        supports: s.supports ?? solid,
        density: s.density ?? 2000,
        ...s,
        id: next,
      };
      types.push(type);
      this.byKey.set(type.key, type);
      next += variants;
    }
    if (next > 0xffff) throw new Error('Too many block states');
    this.types = types;
    this.stateCount = next;
    this.flags = new Uint8Array(next);
    this.emission = new Uint8Array(next);
    this.typeIndex = new Uint16Array(next);
    types.forEach((t, index) => {
      const bits = (t.opaque ? OPAQUE : 0) | (t.solid ? SOLID : 0) | (t.blocksSky ? BLOCKS_SKY : 0) |
        (t.cullSame ? CULL_SAME : 0) | (t.layer === 'water' || t.flows ? FLUID : 0) | (t.shape === 'cross' ? PLANT : 0);
      for (let s = t.id; s < t.id + t.variants; s++) {
        this.flags[s] = bits;
        this.emission[s] = t.lightEmission;
        this.typeIndex[s] = index;
      }
    });
  }

  /** The type of a state. Throws on an unknown state. */
  type(state: number): BlockType {
    if (!Number.isInteger(state) || state < 0 || state >= this.stateCount) throw new Error(`Unknown block state ${state}`);
    return this.types[this.typeIndex[state]!]!;
  }

  byName(key: string): BlockType {
    const t = this.byKey.get(key);
    if (!t) throw new Error(`Unknown block '${key}'`);
    return t;
  }

  /** The state of a type's variant. */
  state(key: string, variant = 0): number {
    const t = this.byName(key);
    if (!Number.isInteger(variant) || variant < 0 || variant >= t.variants) throw new Error(`Block '${key}' has no variant ${variant}`);
    return t.id + variant;
  }

  variant(state: number): number {
    return state - this.type(state).id;
  }

  /** 'key' for variant 0, 'key#n' otherwise. */
  stateName(state: number): string {
    const t = this.type(state);
    return state === t.id ? t.key : `${t.key}#${state - t.id}`;
  }

  /** Inverse of stateName; null for a name it would not produce. */
  parseStateName(name: string): number | null {
    const m = NAME_PATTERN.exec(name);
    const t = m ? this.byKey.get(m[1]!) : undefined;
    if (!t) return null;
    const variant = m![2] === undefined ? 0 : Number(m![2]);
    return variant < t.variants ? t.id + variant : null;
  }

  isOpaque(state: number): boolean {
    return (this.flags[state]! & OPAQUE) !== 0;
  }

  isSolid(state: number): boolean {
    return (this.flags[state]! & SOLID) !== 0;
  }
}

const all = (t: string): BlockTiles => ({ top: t, side: t, bottom: t });
const stone = (key: string, name: string, extra: Partial<BlockSpec> = {}): BlockSpec =>
  ({ key, name, tiles: all(key), density: 2600, mineWith: 'pickaxe', needsTier: 0, ...extra });
const plant = (key: string, name: string, extra: Partial<BlockSpec> = {}): BlockSpec =>
  ({ key, name, tiles: all(key), solid: false, layer: 'cutout', shape: 'cross', hardness: 0, density: 300, needsSupport: true, ...extra });
const item = (key: string, name: string, extra: Partial<BlockSpec> = {}): BlockSpec =>
  ({ key, name, tiles: all(key), item: true, solid: false, layer: 'cutout', shape: 'cross', hardness: 0, ...extra });
const soil = { mineWith: 'shovel' } as const;
const wood = { mineWith: 'axe', fuel: 15 } as const;
const thin = (key: string, name: string, extra: Partial<BlockSpec> = {}): BlockSpec =>
  ({ key, name, tiles: all(key), solid: false, layer: 'cutout', shape: 'layer', hardness: 0, supports: false, density: 300, needsSupport: true, ...extra });
const fluid = { solid: false, cullSame: true, hardness: 0, supports: false } as const;

/** What a worn accessory does; several add up. */
export interface Accessory {
  /** Text for the tooltip. */
  readonly effect: string;
  /** Added to walking and sprinting speed, as a fraction. */
  readonly speed?: number;
  /** Extra jumps in the air. */
  readonly jumps?: number;
  /** No fall damage, and holding jump while falling glides. */
  readonly featherfall?: boolean;
  /** A double tap of a direction dashes. */
  readonly dash?: boolean;
  /** Glider wings, or rocket boots (see Player). */
  readonly wings?: boolean;
  readonly rocket?: boolean;
  /** Armour points (3% of harm each). */
  readonly protection?: number;
  /** Breath lasts this many times longer. */
  readonly breath?: number;
  /** Lava and fire do not hurt. */
  readonly fireproof?: boolean;
  /** Health comes back this many times faster. */
  readonly regen?: number;
  /** Stings, venom and poisonous bites never poison. */
  readonly antivenom?: boolean;
  /** A wisp follows the player and lights the blocks around them. */
  readonly wisp?: boolean;
  /** Keeps the cold off, like warm clothes (degrees). */
  readonly warmth?: number;
}

/** Potions: [key, name, what it does]. Made at an alchemy table from a glass bottle and two ingredients. */
export const POTIONS: readonly [string, string, NonNullable<BlockType['potion']>][] = [
  ['healing_potion', 'Healing Potion', { text: 'Restores 8 health at once', heal: 8 }],
  ['regeneration_potion', 'Regeneration Potion', { text: 'Heals slowly for 45 s', effect: 'regeneration', seconds: 45 }],
  ['swiftness_potion', 'Swiftness Potion', { text: '30% faster for 90 s', effect: 'swiftness', seconds: 90 }],
  ['fire_resistance_potion', 'Fire Resistance Potion', { text: 'Fire and lava do not burn for 120 s', effect: 'fire_resistance', seconds: 120 }],
  ['water_breathing_potion', 'Water Breathing Potion', { text: 'Breathe under water for 120 s', effect: 'water_breathing', seconds: 120 }],
  ['antidote', 'Antidote', { text: 'Cures poison and bleeding; keeps them off for 60 s', effect: 'antidote', seconds: 60, cures: true }],
  ['night_vision_potion', 'Night Vision Potion', { text: 'See in the dark for 120 s', effect: 'night_vision', seconds: 120 }],
];

const ACCESSORIES: readonly [string, string, Accessory][] = [
  ['swift_anklet', 'Swiftstep Anklet', { effect: '20% faster on foot', speed: 0.2 }],
  ['cloud_charm', 'Cloud Charm', { effect: 'Jump once more in mid-air', jumps: 1 }],
  ['feather_charm', 'Featherfall Charm', { effect: 'No fall damage; hold jump to glide', featherfall: true }],
  ['iron_band', 'Ironskin Band', { effect: 'Stops 9% more harm', protection: 3 }],
  ['gill_pendant', 'Gill Pendant', { effect: 'Breath lasts four times longer', breath: 4 }],
  ['ember_ring', 'Ember Ring', { effect: 'Lava and fire do not burn you', fireproof: true }],
  ['heart_locket', 'Heart Locket', { effect: 'Health returns twice as fast', regen: 2 }],
  ['dash_boots', 'Dash Boots', { effect: 'Double-tap a direction to dash', dash: true }],
  ['glider_wings', 'Glider Wings', { effect: 'Hold jump while falling to glide far and fast', wings: true, featherfall: true }],
  ['rocket_boots', 'Rocket Boots', { effect: 'Hold jump in the air to fly up for a moment', rocket: true }],
  ['storm_charm', 'Storm Charm', { effect: 'Jump once more in mid-air, no fall damage', jumps: 1, featherfall: true }],
  ['scarab_charm', 'Scarab Charm', { effect: '10% faster; stops 6% more harm', speed: 0.1, protection: 2 }],
  ['jungle_idol', 'Jungle Idol', { effect: 'Health returns 50% faster; breath lasts twice as long', regen: 1.5, breath: 2 }],
  ['glacier_charm', 'Glacier Charm', { effect: 'Keeps the cold off; 10% faster on foot', warmth: 8, speed: 0.1 }],
  ['captains_compass', "Captain's Compass", { effect: 'Breath lasts twice as long; 10% faster on foot', breath: 2, speed: 0.1 }],
  ['sprint_boots', 'Sprint Boots', { effect: 'Double-tap a direction to dash; 25% faster on foot', dash: true, speed: 0.25 }],
  ['guardian_band', 'Guardian Band', { effect: 'Stops 12% more harm; health returns twice as fast', protection: 4, regen: 2 }],
  ['elemental_amulet', 'Elemental Amulet', { effect: 'Lava and fire do not burn you; breath lasts four times longer', fireproof: true, breath: 4 }],
  ['wisp_bottle', 'Wisp in a Bottle', { effect: 'A wisp follows you and lights the way', wisp: true }],
  ['deep_core', 'Deep Core', { effect: 'Lava and fire do not burn you; health returns twice as fast; stops 9% more harm', fireproof: true, regen: 2, protection: 3 }],
  ['dune_cloak', 'Dune Cloak', { effect: 'Double-tap a direction to dash; 10% faster', dash: true, speed: 0.1 }],
  ['hive_charm', 'Hive Charm', { effect: 'Stings and venom never poison you; 10% faster', antivenom: true, speed: 0.1 }],
  ['frost_heart', 'Frost Heart', { effect: 'Stops 9% more harm; health returns 30% faster', protection: 3, regen: 1.3 }],
];

/** Flowing fluids have 8 levels, each with a falling and a resting variant. */
export const FLUID_LEVELS = 8;
/** Snow builds up in this many layers; a full stack fills its cell. */
export const SNOW_LAYERS = 8;

export const WOOD_SPECIES = ['oak','maple','spruce','fir','larch','birch','pine','jungle_giant','palm','baobab','acacia','willow','mangrove','bush','dead_snag'] as const;
const LEAF_SPECIES = WOOD_SPECIES.slice(0,-1);

const BASE: BlockSpec[] = [
  { key: 'air', name: 'Air', tiles: all('air'), solid: false, layer: 'none', hardness: 0, density: 1 },
  stone('stone', 'Stone', { drops: 'cobblestone' }),
  { key: 'dirt', name: 'Dirt', tiles: all('dirt'), hardness: 0.5, density: 1300, ...soil },
  // Tilled soil: crops grow on it, faster with water near.
  { key: 'farmland', name: 'Farmland', tiles: { top: 'farmland', side: 'dirt', bottom: 'dirt' }, hardness: 0.6, density: 1300, drops: 'dirt', mineWith: 'shovel' },
  // The owner's grass block is vegetation on all six faces, including its underside.
  { key: 'grass', name: 'Grass', tiles: { top: 'grass_top', side: 'grass_side', bottom: 'grass_top' }, hardness: 0.6, density: 1300, drops: 'dirt', ...soil },
  { key: 'sand', name: 'Sand', tiles: all('sand'), hardness: 0.5, falls: true, density: 1600, smeltsTo: 'glass', ...soil },
  { key: 'gravel', name: 'Gravel', tiles: all('gravel'), hardness: 0.6, falls: true, density: 1900, ...soil },
  { key: 'clay', name: 'Clay', tiles: all('clay'), hardness: 0.6, density: 1700, smeltsTo: 'brick', ...soil },
  { key: 'water', name: 'Water', tiles: all('water'), layer: 'water', ...fluid, density: 1000 },
  { key: 'flowing_water', name: 'Flowing water', tiles: all('water'), layer: 'water', ...fluid, flows: true, variants: 2 * FLUID_LEVELS, density: 1000 },
  { key: 'lava', name: 'Lava', tiles: all('lava'), ...fluid, opaque: false, lightEmission: 15, density: 3100 },
  { key: 'flowing_lava', name: 'Flowing lava', tiles: all('lava'), ...fluid, opaque: false, lightEmission: 15, flows: true, variants: 2 * FLUID_LEVELS, density: 3100 },
  { key: 'ice', name: 'Ice', tiles: all('ice'), layer: 'ice', opaque: false, cullSame: true, hardness: 0.5, density: 917, mineWith: 'pickaxe', drops: '' },
  { key: 'log', name: 'Log', variants: WOOD_SPECIES.length, variantFaces: WOOD_SPECIES.map(s => ({top: s + '_end', side: s + '_bark', bottom: s + '_end'})), tiles: { top: 'log_top', side: 'log_side', bottom: 'log_top' }, hardness: 2, density: 600, smeltsTo: 'coal', ...wood },
  // Variant 1 is placed by the player and never decays.
  // Faces between leaves are hidden (dense crowns would otherwise be thousands of quads); leaves still shade the ground.
  { key: 'leaves', name: 'Leaves', variantFaces: LEAF_SPECIES.flatMap(s => [all(s + '_leaves'), all(s + '_leaves')]), tiles: all('leaves'), layer: 'cutout', hardness: 0.3, supports: false, density: 300, variants: LEAF_SPECIES.length * 2, cullSame: true, blocksSky: true, drops: '' },
  { key: 'planks', name: 'Planks', variants: LEAF_SPECIES.length, variantFaces: LEAF_SPECIES.map(s => all(s + '_planks')), tiles: all('planks'), hardness: 2, density: 600, ...wood },
  { key: 'glass', name: 'Glass', tiles: all('glass'), layer: 'cutout', cullSame: true, hardness: 0.3, drops: '' },
  stone('bedrock', 'Bedrock', { hardness: Infinity }),
  stone('cobblestone', 'Cobblestone', { smeltsTo: 'stone' }),
  stone('brick', 'Brick'),
  stone('glowstone', 'Glowstone', { lightEmission: 15, hardness: 0.3 }),
  stone('granite', 'Granite'),
  stone('diorite', 'Diorite'),
  stone('andesite', 'Andesite'),
  stone('sandstone', 'Sandstone'),
  stone('limestone', 'Limestone'),
  stone('slate', 'Slate'),
  stone('basalt', 'Basalt'),
  stone('deepslate', 'Deepslate'),
  stone('obsidian', 'Obsidian', { hardness: 25, needsTier: 2 }),
  stone('coal_ore', 'Coal ore', { hardness: 2, drops: 'coal' }),
  stone('iron_ore', 'Iron ore', { hardness: 3, needsTier: 1, smeltsTo: 'iron_ingot' }),
  stone('gold_ore', 'Gold ore', { hardness: 3, needsTier: 2, smeltsTo: 'gold_ingot' }),
  stone('redstone_ore', 'Redstone ore', { hardness: 3, needsTier: 2 }),
  stone('diamond_ore', 'Diamond ore', { hardness: 4, needsTier: 2, drops: 'diamond' }),
  stone('emerald_ore', 'Emerald ore', { hardness: 4, needsTier: 2 }),
  stone('lapis_ore', 'Lapis ore', { hardness: 3, needsTier: 1, drops: 'lapis' }),
  // Redstone and emerald ore are no longer generated (they had no use); they stay so old worlds keep them.
  // Ember ore: deep down in deepslate near the lava, glowing faintly; only a diamond pickaxe gets its crystals.
  stone('ember_ore', 'Ember ore', { hardness: 6, needsTier: 4, drops: 'ember_crystal', lightEmission: 5 }),
  // Verdant jade: the deepest gem, past diamond; its tools and armour are the best there are.
  // Meteorite: fallen from the sky after a boss is beaten; hot to stand on, and only iron or better digs it.
  stone('meteorite', 'Meteorite', { hardness: 5, needsTier: 2, drops: 'meteor_shard', lightEmission: 6 }),
  stone('jade_ore', 'Verdant jade ore', { hardness: 7, needsTier: 4, drops: 'jade' }),
  // The Ember Depths: glowing ember stone, and emberite, the top ore, which only a jade pickaxe digs.
  stone('ember_stone', 'Ember stone', { hardness: 3, needsTier: 1, lightEmission: 11 }),
  stone('emberite_ore', 'Emberite ore', { hardness: 9, needsTier: 5, drops: 'emberite_ore', smeltsTo: 'emberite_ingot', lightEmission: 4 }),
  { key: 'cactus', name: 'Cactus', tiles: { top: 'saguaro_top', side: 'saguaro_side', bottom: 'saguaro_top' }, hardness: 0.5, density: 700 },
  // Tall grass sometimes gives wheat seeds (handled where blocks are broken).
  plant('tall_grass', 'Tall grass', { drops: '' }),
  plant('fern', 'Fern'),
  plant('poppy', 'Poppy'),
  plant('dandelion', 'Dandelion'),
  plant('brown_mushroom', 'Brown mushroom'),
  plant('red_mushroom', 'Red mushroom'),
  plant('reed', 'Reed'),
  // Cave biomes: glowing mushrooms, crystals that grow from floors and ceilings, and cobwebs that slow you.
  plant('glow_mushroom', 'Glowing mushroom', { lightEmission: 10 }),
  plant('cave_crystal', 'Cave crystal', { lightEmission: 8, needsSupport: false, hardness: 1, mineWith: 'pickaxe', drops: 'crystal_shard' }),
  plant('cobweb', 'Cobweb', { needsSupport: false, hardness: 0.6, mineWith: 'sword', drops: 'string' }),
  thin('lily_pad', 'Lily pad'),
  thin('moss', 'Moss'),
  thin('leaf_litter', 'Leaf litter'),
  // Snow is walked on, unlike the other thin layers.
  thin('snow', 'Snow', { layer: 'opaque', variants: SNOW_LAYERS, hardness: 0.1, solid: true, needsSupport: false, mineWith: 'shovel' }),
];

/** The facing of a variant (+x, -x, +z, -z) and the side a quarter-turn on. */
const PANEL: Record<number, Box> = { 0: [13, 0, 0, 16, 16, 16], 1: [0, 0, 0, 3, 16, 16], 2: [0, 0, 13, 16, 16, 16], 3: [0, 0, 0, 16, 16, 3] };
const DECOR_PANEL: readonly Box[][] = [[[0,2,2,2,14,14]],[[14,2,2,16,14,14]],[[2,2,0,14,14,2]],[[2,2,14,14,14,16]]];
const TURN = [2, 3, 1, 0];
/** A box flat against the wall behind it: `d` deep, `m` in from the cell's edges. */
const onWall = (v: number, d: number, m: number): Box[] => [([[0, m, m, d, 16 - m, 16 - m], [16 - d, m, m, 16, 16 - m, 16 - m],
  [m, m, 0, 16 - m, 16 - m, d], [m, m, 16 - d, 16 - m, 16 - m, 16]] as const)[v % 4]!];
const PAINTINGS = ['painting_hills', 'painting_sea', 'painting_embers'];
/** Every boss that leaves a treasure bag and a trophy: its species key and name. */
const BOSSES = [['king_slime', 'Slime King'], ['gloom_matriarch', 'Gloom Matriarch'], ['warden', 'Ember Warden'], ['frost_colossus', 'Frost Colossus'], ['hive_mother', 'Hive Mother'], ['sandmaw', 'Sandmaw'], ['deep_heart', 'The Deep Heart']] as const;
const HIGH_HALF: Record<number, Box> = { 0: [8, 8, 0, 16, 16, 16], 1: [0, 8, 0, 8, 16, 16], 2: [0, 8, 8, 16, 16, 16], 3: [0, 8, 0, 16, 16, 8] };
const STAIR_MATERIALS = ['planks', 'cobblestone', 'stone', 'brick', 'sandstone'];
// Gold sits between iron and diamond: the fastest to dig with of the early tiers, but it wears out quickly.
export const TOOL_TIERS = ['wooden', 'stone', 'iron', 'gold', 'diamond', 'jade', 'emberite'] as const;
export const TOOL_KINDS: readonly ToolKind[] = ['pickaxe', 'axe', 'shovel', 'sword', 'hoe'];
/** Weapons made in every tier, beside the tools: a long spear and a heavy hammer. */
export const WEAPON_KINDS: readonly ToolKind[] = ['spear', 'hammer'];
const DURABILITY = [60, 132, 251, 180, 1561, 2400, 3200];
/** Armour materials and pieces: protection per piece (head, chest, legs, feet), warmth per piece, and hits it takes. */
export const ARMOUR_PIECES = ['helmet', 'chestplate', 'leggings', 'boots'] as const;
/** What a full set of one material adds, beyond its pieces. */
export const SET_BONUSES: Readonly<Record<string, { text: string; speed?: number; protection?: number; crit?: number; thorns?: number; fireproof?: boolean }>> = {
  leather: { text: '10% faster on foot', speed: 0.1 },
  iron: { text: 'Stops 6% more harm', protection: 2 },
  gold: { text: '12% faster on foot; 5% more critical hits', speed: 0.12, crit: 0.05 },
  diamond: { text: '10% more critical hits', crit: 0.1 },
  jade: { text: 'Biters take 3 damage back', thorns: 3 },
  emberite: { text: 'Lava and fire do not burn you; 6% more harm stopped', fireproof: true, protection: 2 },
};
export const ARMOUR_MATERIALS = {
  leather: { protection: [1, 3, 2, 1], warmth: [3, 6, 4, 2], durability: 80 },
  iron: { protection: [2, 6, 5, 2], warmth: [0, 1, 1, 0], durability: 240 },
  gold: { protection: [3, 7, 5, 2], warmth: [0, 1, 1, 0], durability: 150 },
  diamond: { protection: [3, 8, 6, 3], warmth: [0, 1, 1, 0], durability: 500 },
  jade: { protection: [4, 9, 7, 4], warmth: [1, 2, 1, 1], durability: 800 },
  emberite: { protection: [5, 10, 8, 5], warmth: [2, 3, 2, 2], durability: 1100 },
} as const;
export const CROP_STAGES = 4;
/** Sapling variants: the tree species each grows into. */
export const SAPLING_SPECIES = ['oak', 'birch', 'spruce', 'maple', 'pine', 'acacia', 'jungle_giant', 'palm'] as const;

/** Blocks and items of play: light, crafting, smelting, doors, beds, stairs, crops, saplings, tools and food. */
function gameplay(): BlockSpec[] {
  const crop = (key: string, name: string, food: number): BlockSpec => plant(key, name, {
    variants: CROP_STAGES, variantTiles: Array.from({ length: CROP_STAGES }, (_, v) => `${key}_${v}`), food,
  });
  return [
    { key: 'torch', name: 'Torch', tiles: all('torch'), shape: 'boxes', boxes: () => [[7, 0, 7, 9, 10, 9]], solid: false,
      layer: 'cutout', lightEmission: 14, hardness: 0, needsSupport: true, supports: false },
    { key: 'chest', name: 'Chest', tiles: { top: 'chest_top', side: 'chest_side', bottom: 'chest_top' }, front: 'chest_front',
      variants: 4, hardness: 2.5, density: 600, ...wood },
    // The chest of an ember shrine: it holds a beacon shard.
    { key: 'ancient_chest', name: 'Ancient chest', tiles: { top: 'ancient_chest_top', side: 'ancient_chest_side', bottom: 'ancient_chest_top' },
      front: 'ancient_chest_front', variants: 4, hardness: 5, density: 2600, mineWith: 'pickaxe', drops: 'obsidian' },
    { key: 'crafting_table', name: 'Crafting table', tiles: { top: 'crafting_table_top', side: 'crafting_table_side', bottom: 'planks' },
      hardness: 2.5, density: 600, ...wood },
    // Fire: burns what it touches and spreads (see sim/simulation.ts); its variant is its age.
    { key: 'fire', name: 'Fire', tiles: all('fire_block'), shape: 'cross', layer: 'cutout', solid: false, opaque: false, blocksSky: false,
      hardness: 0, drops: '', lightEmission: 13, variants: 4, supports: false },
    // A waystone: once touched, it lets the player travel to any other touched waystone.
    { key: 'waystone', name: 'Waystone', tiles: { top: 'waystone_top', side: 'waystone_side', bottom: 'waystone_top' }, hardness: 30, density: 2600,
      mineWith: 'pickaxe', needsTier: 4, lightEmission: 7 },
    // Potions are made beside it.
    { key: 'alchemy_table', name: 'Alchemy table', tiles: { top: 'alchemy_table_top', side: 'alchemy_table_side', bottom: 'planks' },
      hardness: 2.5, density: 600, ...wood },
    stone('furnace', 'Furnace', { tiles: { top: 'furnace_top', side: 'furnace_side', bottom: 'furnace_top' }, front: 'furnace_front', variants: 4, hardness: 3.5 }),
    stone('lit_furnace', 'Lit furnace', { tiles: { top: 'furnace_top', side: 'furnace_side', bottom: 'furnace_top' }, front: 'furnace_front_lit',
      variants: 4, hardness: 3.5, lightEmission: 13, drops: 'furnace' }),
    // A door is a column of door cells (variant: facing + 4 when open); it collides as its panel.
    { key: 'door', name: 'Door', tiles: all('door'), shape: 'boxes', variants: 8, hardness: 3, density: 600, mineWith: 'axe',
      boxes: (v) => [PANEL[v < 4 ? v : TURN[v - 4]!]!], fuel: 10 },
    // Furniture: a chair (variant: which way its back is), a table on one leg, and a candle that lights a room.
    { key: 'chair', name: 'Chair', tiles: all('planks'), shape: 'boxes', variants: 4, hardness: 1.5, density: 600, ...wood, blocksSky: false, opaque: false,
      boxes: (v) => [[2, 7, 2, 14, 9, 14], [2, 0, 2, 4, 7, 4], [12, 0, 2, 14, 7, 4], [2, 0, 12, 4, 7, 14], [12, 0, 12, 14, 7, 14],
        ([[14, 9, 1, 16, 16, 15], [0, 9, 1, 2, 16, 15], [1, 9, 14, 15, 16, 16], [1, 9, 0, 15, 16, 2]] as const)[v]!] },
    { key: 'wooden_table', name: 'Table', tiles: all('planks'), shape: 'boxes', hardness: 1.5, density: 600, ...wood, blocksSky: false, opaque: false,
      boxes: () => [[0, 13, 0, 16, 16, 16], [6, 0, 6, 10, 13, 10]] },
    { key: 'candle', name: 'Candle', tiles: all('candle'), shape: 'boxes', hardness: 0, density: 300, lightEmission: 11, needsSupport: true,
      solid: false, blocksSky: false, opaque: false, supports: false, layer: 'cutout', boxes: () => [[6, 0, 6, 10, 7, 10]] },
    { key: 'shelf', name: 'Shelf', tiles: all('planks'), front: 'shelf_front', shape: 'boxes', variants: 4, wall: true, boxes: (v) => onWall(v, 6, 0),
      hardness: 1, density: 600, ...wood, blocksSky: false, opaque: false },
    { key: 'banner', name: 'Banner', tiles: all('banner'), shape: 'boxes', variants: 4, wall: true, boxes: (v) => onWall(v, 1, 0), layer: 'cutout',
      solid: false, blocksSky: false, supports: false, hardness: 0.3, density: 200, ...wood },
    // Variant: the way it faces, plus 4 for each further picture.
    { key: 'painting', name: 'Painting', tiles: all(PAINTINGS[0]!), shape: 'boxes', variants: 4 * PAINTINGS.length, wall: true, boxes: (v) => onWall(v, 1, 1),
      variantFaces: Array.from({ length: 4 * PAINTINGS.length }, (_, v) => all(PAINTINGS[v >> 2]!)), solid: false, opaque: false, blocksSky: false,
      supports: false, hardness: 0.3, density: 200, ...wood },
    // A chandelier hangs from the ceiling on its chain: four lamps on crossed arms.
    { key: 'chandelier', name: 'Chandelier', tiles: all('chandelier_metal'), shape: 'boxes', solid: false, opaque: false, blocksSky: false, supports: false,
      lightEmission: 15, hardness: 0.5, density: 2000, mineWith: 'pickaxe',
      boxes: () => [[7, 9, 7, 9, 16, 9], [6, 5, 6, 10, 9, 10], [2, 6, 7, 14, 8, 9], [7, 6, 2, 9, 8, 14],
        [0, 6, 6, 4, 10, 10], [12, 6, 6, 16, 10, 10], [6, 6, 0, 10, 10, 4], [6, 6, 12, 10, 10, 16]] },
    // A boss's trophy, from its treasure bag: its face on a plaque.
    ...BOSSES.map(([key, name]): BlockSpec => ({ key: `${key}_trophy`, name: `Trophy (${name})`, tiles: all('planks'), front: `${key}_trophy`, shape: 'boxes',
      variants: 4, wall: true, boxes: (v) => onWall(v, 3, 1), solid: false, opaque: false, blocksSky: false, supports: false, hardness: 0.5, density: 600, mineWith: 'axe' })),
    // A bed covers two cells: variant facing + 4 for the head end.
    { key: 'bed', name: 'Bed', tiles: { top: 'bed_top', side: 'bed_side', bottom: 'planks' }, shape: 'boxes', variants: 8,
      variantFaces:Array.from({length:8},(_,v)=>({top:v<4?'bed_top':'bed_head_'+(v-4),side:'bed_side',bottom:'planks'})),
      boxes: () => [[0, 0, 0, 16, 9, 16]], hardness: 0.5, density: 300 },
    ...STAIR_MATERIALS.map((m): BlockSpec => ({
      key: `${m}_stairs`, name: `${m[0]!.toUpperCase()}${m.slice(1)} stairs`, tiles: all(m), shape: 'boxes', variants: 4,
      boxes: (v) => [[0, 0, 0, 16, 8, 16], HIGH_HALF[v]!], hardness: 2, mineWith: m === 'planks' ? 'axe' : 'pickaxe',
      needsTier: m === 'planks' ? undefined : 0, blocksSky: false,
    })),
    // A campfire: crossed logs on embers. It lights, warms and slowly cooks food without fuel; standing in it burns.
    { key: 'campfire', name: 'Campfire', tiles: { top: 'campfire_top', side: 'campfire_side', bottom: 'campfire_side' }, shape: 'boxes',
      boxes: () => [[1, 0, 3, 15, 3, 6], [1, 0, 10, 15, 3, 13], [3, 3, 1, 6, 6, 15], [10, 3, 1, 13, 6, 15]], layer: 'cutout',
      lightEmission: 14, hardness: 1, density: 600, mineWith: 'axe', blocksSky: false, supports: false },
    // A ladder hangs on the side of the cell it was placed against (variant: facing); climbed by walking into it.
    { key: 'ladder', name: 'Ladder', tiles: all('ladder'), shape: 'boxes', variants: 4, boxes: (v) => [PANEL[v]!], solid: false,
      layer: 'cutout', hardness: 0.5, density: 600, mineWith: 'axe', fuel: 5, supports: false, blocksSky: false },
    crop('wheat', 'Wheat', 0),
    crop('carrots', 'Carrots', 3),
    { ...crop('potatoes', 'Potatoes', 1), smeltsTo: 'baked_potato' },
    plant('sapling', 'Sapling', { variants: SAPLING_SPECIES.length, variantFaces: SAPLING_SPECIES.map(s => all(s + '_sapling')), fuel: 5 }),
    { key:'trading_post',name:'Trading Post',variants:4,front:'post_front',tiles:{top:'post_top',side:'post_side',bottom:'planks'},hardness:2,...wood },
    { key:'ember_forge',name:'Ember Forge',variants:4,front:'forge_front',tiles:{top:'forge_top',side:'forge_side',bottom:'obsidian'},hardness:5,mineWith:'pickaxe',lightEmission:10 },
    { key:'sign',name:'Sign',tiles:all('sign'),variants:4,wall:true,shape:'boxes',boxes:v=>DECOR_PANEL[v]!,layer:'cutout',solid:false,blocksSky:false,supports:false,hardness:.5,...wood },
    { key:'item_frame',name:'Item Frame',tiles:all('frame_empty'),variants:4,wall:true,shape:'boxes',boxes:v=>DECOR_PANEL[v]!,layer:'cutout',solid:false,blocksSky:false,supports:false,hardness:.5,...wood },
    item('trade_coin','Trade Coin'),
    item('gel', 'Gel', { fuel: 20 }),
    item('slime_crown', 'Gel Crown', { maxStack: 1 }),
    item('life_crystal', 'Life Crystal', { maxStack: 16 }),
    item('moth_lure', 'Moth Lure', { maxStack: 1 }),
    item('frost_shard', 'Frost Shard'),
    item('stinger', 'Stinger'),
    item('dune_fang', 'Dune Fang'),
    item('crystal_shard', 'Crystal shard'),
    item('treasure_map', 'Treasure map'),
    item('heart_of_embers', 'Heart of Embers', { maxStack: 1 }),
    item('sand_totem', 'Sand Totem', { maxStack: 1 }),
    item('royal_bait', 'Royal Bait', { maxStack: 1 }),
    item('frost_sigil', 'Frost Sigil', { maxStack: 1 }),
    item('spark_wand', 'Spark Wand', { maxStack: 1, spell: { damage: 3.5, mana: 2, cooldown: 0.3, speed: 22 } }),
    item('ember_staff', 'Ember Staff', { maxStack: 1, spell: { damage: 8, mana: 4, cooldown: 0.4, speed: 26 } }),
    item('star_staff', 'Star Staff', { maxStack: 1, spell: { damage: 12, mana: 5, cooldown: 0.35, speed: 30 } }),
    item('meteor_shard', 'Meteor Shard'),
    item('stick', 'Stick', { fuel: 5 }),
    item('coal', 'Coal', { fuel: 80 }),
    item('iron_ingot', 'Iron ingot'),
    item('gold_ingot', 'Gold ingot'),
    item('diamond', 'Diamond'),
    item('jade', 'Verdant jade'),
    item('emberite_ingot', 'Emberite ingot'),
    item('lapis', 'Lapis'),
    item('ember_crystal', 'Ember crystal'),
    item('beacon_shard', 'Beacon shard'),
    // The beacon: lit on a mountaintop under open sky it is the end of the journey.
    { key: 'beacon', name: 'Beacon', tiles: { top: 'beacon_top', side: 'beacon_side', bottom: 'obsidian' }, hardness: 5,
      density: 2600, mineWith: 'pickaxe', layer: 'cutout', blocksSky: false, opaque: false },
    { key: 'lit_beacon', name: 'Lit beacon', tiles: { top: 'beacon_top', side: 'beacon_side', bottom: 'obsidian' }, hardness: 5,
      density: 2600, mineWith: 'pickaxe', drops: 'beacon', layer: 'cutout', blocksSky: false, opaque: false, lightEmission: 15 },
    item('leather', 'Leather'),
    item('feather', 'Feather'),
    item('wool', 'Wool'),
    item('raw_fish', 'Raw fish', { food: 2, smeltsTo: 'cooked_fish' }),
    item('cooked_fish', 'Cooked fish', { food: 5 }),
    item('fishing_rod', 'Fishing rod', { maxStack: 1, fuel: 10 }),
    item('boat', 'Boat', { maxStack: 1, fuel: 20 }),
    item('string', 'String'),
    item('bone', 'Bone'),
    item('bone_meal', 'Bone meal'),
    item('arrow', 'Arrow'),
    item('bow', 'Bow', { maxStack: 1, fuel: 10 }),
    item('paper', 'Paper'),
    item('compass', 'Compass', { maxStack: 1 }),
    item('map', 'Map', { maxStack: 1 }),
    // A lantern hangs from the cell above or stands on the one below, and gives the brightest light there is.
    { key: 'lantern', name: 'Lantern', tiles: all('lantern'), shape: 'boxes', boxes: () => [[5, 0, 5, 11, 8, 11]], solid: false,
      layer: 'cutout', lightEmission: 15, hardness: 0.5, supports: false, blocksSky: false, mineWith: 'pickaxe' },
    ...Object.entries(ARMOUR_MATERIALS).flatMap(([m, a]) => ARMOUR_PIECES.map((piece, slot) => item(`${m}_${piece}`,
      `${m[0]!.toUpperCase()}${m.slice(1)} ${piece}`, {
        maxStack: 1, armour: { slot, protection: a.protection[slot]!, warmth: a.warmth[slot]!, durability: a.durability },
      }))),
    ...ACCESSORIES.map(([key, name, accessory]) => item(key, name, { maxStack: 1, accessory })),
    item('glass_bottle', 'Glass Bottle'),
    item('grappling_hook', 'Grappling Hook', { maxStack: 1 }),
    ...BOSSES.map(([key, name]) => item(`${key}_bag`, `Treasure Bag (${name})`, { maxStack: 8, bag: key })),
    ...POTIONS.map(([key, name, potion]) => item(key, name, { maxStack: 8, potion })),
    item('bucket', 'Bucket', { maxStack: 16 }),
    item('water_bucket', 'Water bucket', { maxStack: 1, emptiesTo: 'bucket' }),
    item('lava_bucket', 'Lava bucket', { maxStack: 1, emptiesTo: 'bucket', fuel: 200 }),
    item('baked_potato', 'Baked potato', { food: 5 }),
    item('raw_meat', 'Raw meat', { food: 2, smeltsTo: 'cooked_meat' }),
    item('cooked_meat', 'Cooked meat', { food: 6 }),
    item('throwing_knife', 'Throwing Knife', { maxStack: 32 }),
    item('boomerang', 'Boomerang', { maxStack: 1 }),
    ...['iron_arrow', 'ember_arrow', 'jade_arrow'].map((k) => item(k, k === 'iron_arrow' ? 'Iron arrow' : k === 'ember_arrow' ? 'Ember arrow' : 'Jade arrow')),
    ...TOOL_TIERS.flatMap((tier, t) => [...TOOL_KINDS, ...WEAPON_KINDS].map((kind) => item(`${tier}_${kind}`, `${tier[0]!.toUpperCase()}${tier.slice(1)} ${kind}`, {
      maxStack: 1, tool: { kind, tier: t, durability: DURABILITY[t]! }, fuel: tier === 'wooden' ? 10 : undefined,
    }))),
  ];
}
/** Slabs of every full solid cube: variant 0 is the bottom half, 1 the top half. */
const SLABS: BlockSpec[] = BASE.filter((s) => (s.solid ?? true) && (s.layer ?? 'opaque') === 'opaque' && !s.falls && s.key !== 'bedrock' && !s.lightEmission)
  .map((s) => ({ ...s, key: `${s.key}_slab`, name: `${s.name} slab`, shape: 'slab', variants: 2, variantFaces: undefined, slabOf: s.key, opaque: false, blocksSky: false,
    drops: undefined, smeltsTo: undefined }));

export const BLOCKS = new BlockRegistry([...BASE, ...SLABS, ...gameplay()]);

/** Exposed fluid height in sixteenths; a cell covered by the same fluid is full height. */
export function fluidHeight16(state: number): number {
  const type = BLOCKS.type(state), variant = BLOCKS.variant(state);
  if (type.flows && variant >= FLUID_LEVELS) return 16;
  const level = type.flows ? variant + 1 : FLUID_LEVELS;
  return Math.max(2, Math.round(14 * level / FLUID_LEVELS));
}
export const AIR = 0;
