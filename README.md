# Voxel Game

A voxel sandbox that runs in the browser, built with TypeScript, Vite, three.js and Preact. Blocks are 0.6 m; the
world is made of 16×16×16 chunks (9.6 m) with no height limit.

- **World:** biomes from climate fields; rock strata, caves, groundwater and lava below; ores by volume; trees,
  flowers, boulders and fallen logs; rivers and lakes from one world-wide drainage network, with waterfalls; far
  terrain out to 2 km.
- **Living world:** water and lava flow; sand and gravel fall; grass spreads; leaves decay; crops and saplings grow;
  snow settles and ice forms in the cold.
- **Sky:** seasons, day and night, moon phases, clouds, rain, snow and thunderstorms whose lightning strikes the ground.
- **Survival with a goal:** find three beacon shards in ember shrines deep underground, craft a beacon with ember
  crystals, and light it on a mountaintop above 150 m. On the way: ruins, watchtowers, camps, old mines and dark
  vaults with loot; skulkers, cave crawlers and frost brutes; an Ember Warden guarding each shrine; body temperature,
  armour, bows, boats, farming and fishing; a map that remembers where you have been; a journal of 21 milestones.
- **Play:** creative and survival; inventory, crafting, furnaces, tools that wear out, health, hunger and breath;
  torches, doors, beds, stairs, slabs and chests; dropped items; 20 creature/NPC types, including three biome monsters and Traveling Traders.
- **Saves:** automatic, in the browser (IndexedDB). Worlds can be exported and imported as files from the pause menu.

The Woodland & Ember [world and equipment rework](assets/woodland-ember/rework/README.md) supplies separated 32×32
textures for terrain, ores, tree species, plants, furniture and inventory items, with active station/fluid loops.
Grass covers all six block faces. Cube, slab, stair and assembled-door bindings are checked on the actual models. Creature
skins use the authored [mob refinement pack](assets/woodland-ember/refinement/README.md); sounds are generated in code. All artwork is bundled for offline play. See
[`assets/woodland-ember/README.md`](assets/woodland-ember/README.md) for sources and rebuilding. The [expansion library](assets/woodland-ember/expansion/README.md) adds creature skins,
material variations, animated fluid textures and prepared artwork for trees, effects, UI and future content.

## Run

Requires Node.js 22.

    npm install
    npm run dev        # then open http://localhost:5173

The title screen continues the last world or starts a new one: survival or creative, with a difficulty (peaceful,
normal or hard). New players get short hints in survival; the recipe list in the crafting screens fills the grid for
you.

A production build (`npm run build`, then `npm run preview`) can be installed from the browser and played offline.

## Controls

| Input | Action |
|-------|--------|
| Mouse, W A S D | Look, move |
| Space | Jump; swim up; fly up |
| W in water | Swim; under water, or looking well down, you swim where you look. Against a bank it climbs out |
| Shift | Dive; fly down; crouch (stops you walking off edges); climb down a ladder; step out of a boat |
| Ctrl | Sprint; swim or fly faster |
| Left click | Break (takes time in survival), hit a creature, or take back an empty boat |
| Right click | Place, use (doors, beds, chests, furnaces, crafting tables, campfires), eat, wear armour, fill or empty a bucket, bone meal on crops, till with a hoe, feed animals (they follow their food and breed), put a boat on water or get into one, cast a fishing rod; hold with a bow to draw, let go to shoot |
| Middle click | Pick the building material you look at; survival selects it from your inventory |
| 1–9, mouse wheel | Choose a hotbar slot |
| E | Inventory and crafting |
| Q | Throw one of the held item |
| H | Hide the current hint |
| F | Toggle flying |
| T | Skip an hour |
| + / − | View distance |
| B / G | Creative: mark corners and fill / clear a box with the held block |
| C / V | Creative: mark two corners to copy a box / paste it against the face you aim at |
| Ctrl+Z / Ctrl+Y | Creative: undo / redo |
| F3 | Toggle debug text and frame-time graph (hidden by default) |
| Esc | Pause menu: difficulty, settings (keys, volume, shadows, invert Y, menu size), worlds, export and import |

Every key above except the hotbar numbers, Ctrl+Z/Y and Esc can be changed in the settings.

A gamepad works too: in menus and inventory screens the d-pad or left stick moves between buttons and slots, A clicks,
X right-clicks a slot, B goes back and Start pauses or resumes. Touch screens get on-screen controls (`?touch=1`
forces them).

## Trading, forging and decorations

Right click a Traveling Trader or a trading post to trade. Posts can be crafted from planks and a gold ingot,
and also appear in camps. Sell wheat, wool or iron for coins; buy supplies, maps and lanterns.

An ember forge takes obsidian, iron and an ember crystal (see the recipe list). Right click it with equipment in
your inventory to buy up to three upgrades: faster digging, greater durability, and more armour protection/warmth.
Each level costs 3, 6 or 9 ember crystals plus two iron ingots.

Craft signs from planks and a stick, and frames from sticks and leather. Place them against a wall and right click
to write a sign or choose a displayed item. Taking/replacing a frame's item returns it to your inventory.

## URL parameters

Without any, the title screen opens. With any, the game skips it and opens a world directly.

| Parameter | Effect |
|-----------|--------|
| `seed=N` | World seed for a new world |
| `world=name` | Open (or create) the named world |
| `new=1` | Start the named world afresh |
| `mode=creative` | Creative instead of survival |
| `difficulty=peaceful\|normal\|hard` | Difficulty of a new world (default normal) |
| `view=N` | View distance in chunks (default 12, 115 m) |
| `x=…&y=…&z=…`, `yaw=…`, `pitch=…`, `fly=1` | Start position (in cells) and view |
| `time=0..1`, `year=0..1` | Time of day and of year |

## Development

    npm run check      # typecheck + unit tests + production build
    npm run benchmark  # per-chunk generation, meshing and light times (--assert applies the CI budgets)
    npm run smoke      # headless Chromium: views, UI, edit latency, saving; screenshots go to screenshots/

`npm run smoke` needs a Chromium for Playwright; run `npx playwright install chromium` once if it is missing.
CI runs `npm run check`, the benchmark budgets and the smoke test on every pull request and push to `main`.

The architecture is described in [`docs/specs/54-engine-rewrite.md`](docs/specs/54-engine-rewrite.md).

| Folder | Contents |
|--------|----------|
| `src/config.ts` | Every tunable number, in meters and seconds |
| `src/core` | Chunk keys, queues, random numbers, math, the fixed-step loop |
| `src/engine` | Blocks, chunks, the world store, light, meshing, streaming, cave culling |
| `src/worldgen` | Climate, biomes, terrain, rivers, caves, ores, trees (runs in workers) |
| `src/sim` | Block updates, calendar, weather |
| `src/game` | Player physics, input, inventory, crafting, survival, drops, `Play` |
| `src/creatures` | Species, behaviour, path-finding |
| `src/render` | Renderer, terrain material, sky, clouds, far terrain |
| `src/storage`, `src/ui`, `src/audio`, `src/workers` | Saves and settings, HUD and menus, sounds, the worker pool |
| `src/tests` | Vitest unit tests |

## Inventory shortcuts

- Shift-click a stack (or focus it and press Shift+Enter) to move it between a chest/furnace and your inventory.
  In the normal inventory it moves between the hotbar and backpack. Items that do not fit stay in their source slot.
- Shift-click the crafting result to craft complete batches into your inventory while ingredients and room remain.
- Left-click furnace output to take what fits on the cursor; right-click takes one. Deposits into output are blocked.
- Search the creative palette by item or tree species name, and filter the recipe list by result name.
- Hotbar numbers and reachable-target prompts show the relevant controls during play.

## Smoother movement and building

Jumps have a short timing allowance after walking off a ledge and before landing. Hold right click to keep placing
blocks; an exhausted stack refills from the same material in your backpack. Other hotbar slots stay where you put them.

Hold your crouch key (Shift by default) while right-clicking to place against a chest, door or workshop. The target
prompt shows the placement control. Without crouching, right click uses the block as usual.

Middle click picks a material. In survival it selects a matching hotbar slot or swaps a backpack stack into your
selected slot; you must already own it. Creative picking preserves tree species. Returning after a pause or lost
focus starts with released controls. Escape closes inventory and workshop screens.
