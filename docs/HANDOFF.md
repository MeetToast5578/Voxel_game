# Handoff: Voxel Game (MeetToast5578/Voxel_game)

Latest work: 0.16.0 (boss arenas, trophies, doors on red nights, furniture), on 2026-12-24. **Start with the last
entry in this file.** Versions 0.7.0 to 0.12.5 have no entry here; `CHANGELOG.md` covers them.

## Current state (2026-10-31, `main` at 463450a)

- **The game:** the 0.6 m rewrite (spec 54) is the only game. Both PRs are merged: #58 (phases 1–11 and polish) and #59
  (switch-over).
- **Running it:** `npm run dev`, then open http://localhost:5173/. The README has the controls and URL options.
- **Checks:** `npm run check` (119 tests), `npm run benchmark -- --assert`, `npm run smoke`. CI runs all three and was
  green on #59.
- **Benchmark, per chunk:** generation about 1.1 ms, meshing about 0.5 ms, worker light about 0.2 ms, stitching
  about 0.3 ms.
- **Headless smoke at view 12:** about 2,900 chunks and 8–14 draw calls. Each edit costs 0.3–1.9 ms of main-thread
  work and is on screen within 2 frames. Steady play costs about 4 ms of main thread per frame.
- **Owner check still open (T-C3):** nobody has measured frame rate on real hardware yet. Press F3 in game for the
  frame-time graph; its darker part of each bar is the main thread's share.
- **Known shortcuts** are listed in spec 54. In short:
  - stairs and closed doors collide as whole cells;
  - only hunting creatures path-find;
  - rivers have no stony shores or sandbars;
  - `ChunkMeshes` relies on three's private `BatchedMesh` table (three is pinned at 0.186.0; a test guards it).
- **Candidates for next work** (none chosen by the owner yet):
  - a higher default view distance, once frame rate is measured on real hardware;
  - per-box collision for stairs and doors;
  - path-finding for all creatures;
  - stony shores and sandbars.
- **Docs:** ROADMAP, OPEN-TASKS, REFERENCE-GAPS, the plans and specs 1–53 describe the removed 0.3 m game; they are
  a feature reference only and now live in `docs/history/`. Older entries below name them by their old paths. `docs/tasks.md` is the new task list for the rewrite (2026-10-31): a survival game with goals, in
  milestones 0–10, with the owner decisions it needs listed at the end.

## 2026-10-31 — milestone 11 and task 9.5, version 0.3.0 (Claude)

The owner asked to keep building and add new things. Same PR (#61), version 0.3.0.
- **Done:** 9.5 per-box collision (open doors stay passable); milestone 11 in `docs/tasks.md`: a saved map atlas,
  falling fittings, boats, the Ember Warden at each shrine, thunderstorm strikes.
- **Shortcuts:** a boat is never left in the world (stepping out puts it back in the inventory); lightning scorches
  instead of setting fires (there is no fire block); the warden respawns at full health if the player leaves and
  comes back before opening the chest.
- **Checks:** 186 tests, benchmark budgets and smoke pass locally.

## 2026-10-31 — survival game with a goal, milestones 1–10 (Claude)

The owner asked to build the game from `docs/tasks.md` autonomously. Version 0.2.0 (`CHANGELOG.md`), PR #61.
- **Done:** milestones 1–9 except 9.5 (per-box collision for stairs and doors); 10.4–10.6. Each task's state and
  shortcut is in `docs/tasks.md`. Owner defaults used: the ore uses, ember ore as the deep material, the three new
  monsters, the beacon end goal, wool or wheat in beds, GitHub Pages hosting.
- **Open for the owner:** milestone 0 (playtest, frame rate on real hardware), 10.1 balance, 10.2 default view
  distance, turning on GitHub Pages (Settings → Pages → Source: GitHub Actions).
- **Known limits:** generated rivers do not push; catch-up covers crops only; old placed chests that were never opened roll loot once; save migration has no hook yet.
- **Checks:** 175 tests, benchmark budgets and smoke pass locally and in CI. Audio is not tested headless.

## 2026-10-31 — switch-over: the rewrite is the game (Claude)

The owner merged the rewrite (PR #58) and asked for the old game to go (spec 54, phase 12). Merged as PR #59.
- **Removed:** the old 0.3 m game: `src/`, `tests/` and its scripts (`smoke`, `render-smoke`, `platform-smoke`,
  `world-transfer-smoke`, `terrain-review`, the old `benchmark`).
- **Moved:** `next/` is now `src/` (tests in `src/tests`), and `next.html` is now `index.html`.
- **Renamed:** `scripts/next-smoke.mjs` is `scripts/smoke.mjs` (`npm run smoke`), and `scripts/next-benchmark.mjs` is
  `scripts/benchmark.mjs` (`npm run benchmark`). The browser test hook is `window.__game`.
- **CI:** two jobs. `check` runs `npm run check` and `benchmark --assert`; `smoke` runs `npm run smoke`.
- **Kept:** the offline service worker (`scripts/offline-shell.mjs`) is now registered by the new game.
- **Saves:** old saves are not migrated; worlds made in the new game keep working (database `voxel-next`).
- **Docs:** README rewritten for the new game. ROADMAP, tasks, OPEN-TASKS, REFERENCE-GAPS and specs 1–53 carry a note
  that they describe the old code. Entries below this one use the old names (`next/`, `next.html`).
- **Ice** grows from the banks inward: water freezes only beside solid ground or ice, instead of in random cells.
- **Drops:** in survival, broken blocks (and broken chests, furnaces and hunted creatures) pop their items out into
  the world, as the old game did; walk within 1.5 m to pick them up.

## 2026-10-30 — engine rewrite, phase 1 (Claude)

The owner chose a full rewrite at 0.6 m blocks (16³ chunks, 9.6 m). It is built in `next/` beside the old game, which
stays in `src/` and keeps working until the switch-over phase. Plan: engine review findings and 12 phases (core,
generation and meshing, stored lighting, player, saves, simulation, worldgen, atmosphere, gameplay, creatures, UI,
switch-over). Phase 1 adds `next/config.ts` (meters only; cell counts come from `cells()`), packed integer chunk keys,
a growable `IntQueue`, a name-based block registry (`next/engine/blocks.ts`), palette-compressed chunks with nibble
light (`next/engine/chunk.ts`) and the `World` store. Tests are in `next/tests`.

Phase 2 makes `next.html` playable as a fly camera (WASD, space/shift, ctrl fast, +/- view distance; URL `seed`, `view`,
`x`, `y`, `z`, `yaw`, `pitch`). Climate fields and density terrain are ported without rivers, caves or features
(`next/worldgen`). Workers are picked by column hash so their column caches hit (`next/workers/pool.ts`). The mesher
merges cube faces greedily and packs a vertex into two uint32 words (`next/engine/mesher.ts`); tiles are a texture
array so merged faces repeat them (`next/render/tilePixels.ts`). Four passes: opaque (no discard), cutout, water, ice.
Streaming (`next/engine/streaming.ts`) never discards a mesh result; a chunk changed meanwhile is meshed again.
`node scripts/next-benchmark.mjs --assert` gates generation under 2 ms and meshing under 1 ms per chunk (here 0.42 and
0.79 ms). `node scripts/next-smoke.mjs` (after a build) loads the page headless and screenshots it; at 12 chunks
(115 m) SwiftShader showed 2,422 chunks, 762 meshes and 192 draw calls.

Phase 3 stores light (`next/engine/light.ts`). Sky light is 15 above each column's sky top (the highest cell that stops
sunlight; kept on the `Column`) and both channels fall by one per cell. Workers compute a chunk's own light
(`chunkLight`); the main thread joins it to loaded neighbours (`LightEngine.stitch`, only where light can cross) and
keeps it exact through edits with remove/add flood fills (`onBlockChanged`). `drainChanged` names the chunks to
remesh: the changed chunk plus neighbours across a changed border cell, not all 26. A test checks the result equals
a full recompute after random edits. Shortcut: when the sky top drops below the loaded chunks, the generated sky top
is assumed (edits stored in unloaded chunks are not seen). Day and night: `T` skips an hour; `time` URL parameter.
Benchmark gates now also cover worker light and stitching (here 0.6 ms and 0.3 ms per chunk). Hot modules copy
imported constants into locals, because the benchmark's module loader turns each into a getter call.

Phases 4 to 6 (same PR):
- **Player** (`next/game`): swept-box physics in cells (`physics.ts`). Stepping is one step per move, also right
  after landing, and steps down so stairs and slabs are walked, not fallen down. A body stuck in solid is pushed to
  the nearest free spot. Swimming uses buoyancy from how much of the body is in water. Raycast with exact slab and
  snow boxes. Keyboard, mouse and gamepad (`input.ts`); touch controls wait for the UI phase. Break and place with
  a 9-slot hotbar; F flies.
- **Edits**: `setBlock` in `next/main.ts` is the one path. Player edits remesh first (urgent). In the browser smoke
  test a typical edit took 0.5 to 1.1 ms on the main thread, and every edit was on screen within 2 frames. An
  opaque block next to glowstone, which removes a lot of light, took up to 5.7 ms under software rendering.
- **Saves** (`next/storage`, IndexedDB database `voxel-next`):
  - Whole chunks that differ from generation are saved, with their light, deflated and with states stored by
    name. Their columns' sky tops and a meta record are saved too.
  - Unloading chunks are encoded at once.
  - A revision check refuses to overwrite a save from another tab.
  - World backups export and import as JSON (`archive.ts`). Settings live in localStorage.
  - URL: `world=name`, `new=1`.
  - Saves from 0.3 m blocks are not read; the old game keeps its own database.
- **Simulation** (`next/sim`):
  - Scheduled ticks (fluids, falling sand and gravel, plants losing their ground) at 20 Hz. Ticks of unloaded
    chunks wait with their remaining delay and are saved.
  - Water and lava spread with levels (lava loses two per cell) and harden into obsidian or cobblestone where
    they meet. Fluid speeds are set in m/s.
  - Random ticks (grass spread and dieback, leaf decay; placed leaves are variant 1) run at a fixed rate per chunk
    within `SIM_RADIUS_CHUNKS` of the player, so their speed does not depend on the view distance.
  - Snow, ice, crops and saplings come with weather (phase 8) and gameplay (phase 9).

Phase 7a: world generation without water bodies (`next/worldgen`).
- **Biomes** (`biomes.ts`): the old table, with temperature and precipitation per cell; surface and soil come from
  the biome. Steep ground is bare rock. Shortcut: no dithering between neighbouring biomes' surfaces yet.
- **Underground** (`underground.ts`):
  - bent rock strata, and deepslate below -100 m;
  - the four cave systems, with sizes in meters, and a 5 m roof under ground near sea level so the sea cannot drain
    into caves;
  - ore veins placed at a rate per 1000 m³.
- **Trees** (`trees.ts`): every species in meters. Each tree is built whole and clipped per column. Canopies count
  in the column's sky top, so the ground under them is shaded.
- **Ground cover and features:** grass, ferns, flowers and mushrooms weighted per biome; boulders and fallen logs.
- **Leaves:**
  - Faces between leaves are hidden ("fast leaves"). That took the forest views in software rendering from 3-8
    fps to 15-17.
  - Generated leaves only check for decay when a log near them is removed. A random tick per leaf (a flood fill
    each) cost about 100 ms a second.
- **Cave culling** (`engine/visibility.ts`): workers record which pairs of a chunk's faces connect. A walk from the
  camera hides chunks it cannot reach (sealed caves); unloaded space above a column's top counts as open sky.
- **Streaming:** never-meshed chunks go before remeshes, so block updates near the player cannot starve the view.
  `idle` means loaded and meshed once.
- **Smoke test** adds forest and cave views.
- **Measurements:**
  - Generation is about 1.1 ms per surface chunk.
  - A column with trees takes 1.6 ms to prepare when its neighbours are cached, and 7.4 ms when they are not.
  - Draw calls rose to about 520 at the spawn view, because chunks now also need a cutout pass for trees and
    plants.
- **Still to do in phase 7b:** rivers, lakes, coasts and reeds. Caves out of sight under ground show the sky colour
  until phase 8's dark underground fog.

Phase 8: atmosphere.
- **Calendar** (`next/sim/clock.ts`): days and seasons (7 days each), moon phases, and the sun's path, which stands
  higher at noon in summer. `yearTime` is saved.
- **Weather** (`next/sim/weather.ts`): ported. Pressure and humidity fields drift east and give cloud cover, rain,
  snow or sleet by temperature, and storms. `Environment` (`next/sim/environment.ts`) samples it at the player every
  2 s and eases cloud cover. Storms flash lightning, with thunder a few seconds later. The F3 line shows the season,
  day, time and weather.
- **Sky** (`next/render/sky.ts`):
  - The sky is a gradient dome, warm around the sun at dusk. Sun and moon are drawn as square discs, and the moon's
    lit part follows its phase. Stars turn with the night.
  - Fog takes the sky's horizon colour and reaches all the way to the far terrain.
  - Under ground (from the sky light where the camera is) the fog turns dark and closes in to 30 m; the dome, stars
    and clouds go dark or hide too. Under water the fog is blue and 9 m.
- **Clouds and precipitation** (`clouds.ts`, `precipitation.ts`): clouds are a blocky layer at 100 m that thickens
  with cover. Rain falls as streaks at 9 m/s and snow at 1.5 m/s, never under a roof.
- **Seasons in the world:**
  - Leaves turn orange and red in autumn and grass browns in high summer (terrain shader). Water ripples.
  - Snow settles in layers while it snows below freezing, still water freezes, and both melt when warm (random
    ticks at the top of columns near the player, `Simulation.weatherTicks`).
- **Far terrain** (`render/horizon.ts`, worker job `horizon`):
  - 48 rings × 128 samples of the climate surface out to 2 km, coloured by biome; rebuilt every 40 m the player
    moves.
  - It writes depth, sits behind the real chunks (polygon offset), and is cut out where they are drawn.
- **Sounds** (`next/audio/sounds.ts`): the old procedural noise bursts for breaking, placing, footsteps, splashes
  and thunder.
- **Cave culling fix:** the walk is now bounded by the highest generated terrain and 64 chunks down, not by the view
  radius vertically. That radius had hidden water and ponds below sea level when seen from high up.

Phase 7b: rivers and lakes (`next/worldgen/rivers.ts`). This closes T-C6 by design.
- **Network:** a drainage network over the whole world, with no regions. There are three levels of jittered nodes:
  every 200 m (35% carry streams, 2.4 m wide), every 420 m (60%, 4.8 m) and every 900 m (all, 9.6 m).
  - A node drains to its lowest neighbour on the same grid.
  - The water falls linearly along each segment, and never stands above the land.
  - A node lower than all its neighbours holds a lake.
  - Paths meander through a domain warp.
- **No seams:** every decision reads only nearby nodes, so places agree whatever order they are generated in.
  Tests follow one river across more than 8 chunks and swap the generation order.
- **Carving:** channels and banks cut into the surface and calm its 3D detail. Beds are sand, gravel and clay.
  Reeds grow on the edge, lily pads on lakes. Trees, boulders and logs keep out of the water. Caves keep a roof
  under rivers and lakes as they do under the sea. Rivers also show on the far terrain.
- **Still missing:** waterfalls are just steps of still water; there are no stony shores or sandbars.

Phase 9 with the UI part of phase 11: play.
- **New blocks and items** (`next/engine/blocks.ts`): torch (light 14), crafting table, furnace and lit furnace
  (facing fronts), doors (4 cells, 2.4 m), beds (2 cells), stairs of five materials, wheat, carrots and potatoes (4
  growth stages), saplings of 8 species, sticks, coal, iron ingots, food, and wooden, stone and iron tools.
  - Block types now carry: tool kind and tier, drops, fuel, smelting result, food, `needsSupport` and per-variant
    tiles.
  - The mesher draws any list of boxes per state.
  - Shortcut: stairs and closed doors collide as whole cells, as in the old game.
- **Rules** (`next/game`), all tested:
  - inventory stacks with tool wear (`inventory.ts`);
  - shaped recipes ported by name (`crafting.ts`);
  - furnaces that burn fuel and light up (`furnace.ts`);
  - break times by tool and tier, with drops (`mining.ts`);
  - health, hunger, breath, fall damage, drowning and lava (`survival.ts`).
- **`Play`** (`game/play.ts`) ties it together:
  - creative breaks at once and places freely; survival digs over time, drops into the inventory and uses items up;
  - right click opens tables and furnaces, toggles doors, sleeps in beds (skips the night, sets the spawn) and eats;
  - furnaces keep running; everything is saved in the meta record's `play` field;
  - death clears the inventory and respawns at the bed or the first spawn.
- **Growth:** crops grow and saplings become trees on random ticks.
- **UI** (`next/ui/app.tsx`, Preact):
  - hotbar with icons drawn from the tile textures, plus health, hunger and air bars;
  - the inventory screen (E) with 2×2 crafting, 3×3 at a table, a furnace screen, and a block palette in creative;
  - a pause menu whenever the pointer is free: settings sliders, the world list (open, export, delete), a new world
    form (name, seed, mode) and import from a file;
  - a death screen; F3 hides the debug text; a crack overlay while digging.
- **URL `mode`:** `creative` or `survival` for a new world. Worlds made from the URL default to creative, worlds made
  from the menu to the mode picked there.

Phase 10: creatures (`next/creatures`, `next/render/creatureMeshes.ts`).
- **Species:** the old twelve, with sizes and speeds now in meters.
- **Spawning:** groups appear 24–64 m from the player by biome. Fish appear in water, and zombies in the dark or at
  night. At most 48 creatures and 12 monsters; they leave beyond 110 m, and monsters slip away by day.
- **Behaviour:**
  - grazers flee the player and predators; herds keep together; predators hunt their prey;
  - in survival, monsters hunt and bite the player;
  - creatures sleep by their day or night;
  - they wander without walking into water, off drops over 3 m, or into walls too high to step;
  - physics is the player's own.
  - Shortcut: no path-finding, only steering.
- **Combat:** the player hits the nearest creature under the crosshair (axes hit hardest). Hits knock creatures back;
  dead animals leave raw meat in survival.
- **Drawing:** boxes in one instanced mesh, posed per frame, lit by the light where each creature stands and
  flashing red when hit. Only the used part of the instance buffers is uploaded.
- **Saving:** creatures go in the meta record.

Phase 11, the rest:
- **Touch controls** (`next/ui/touch.ts`): on coarse-pointer devices or with `?touch=1`. A stick moves, dragging on
  the right looks, and buttons cover jump, down, break, place, fly, inventory, slots and pause. `Input.playing` and
  `start()`/`stop()` stand in for pointer lock.
- **Creative building** (`Play.build`):
  - B marks a corner; B again fills the box (up to 19.2 m a side) with the held block. G does the same to clear.
  - Boxes are applied 1,500 cells per tick.
  - Every player edit goes into a 32-step undo history: Ctrl+Z to undo, Ctrl+Y to redo.
- **Chests:** 27 slots, crafted from eight planks. They face the player, are saved in `play`, and empty into the
  inventory when broken in survival.
- **Biome borders** dither: each cell's temperature and rainfall get a small nudge before its biome is chosen.
- **Groundwater:** caves fill with water below a water table at about -42 m ± 30 m (old tuning), and with lava below
  -100 m.
- **Fix:** block updates scheduled across the edge of the loaded area now wait for their chunk (`TickScheduler.defer`)
  instead of being lost when due.

Polish:
- **Draw calls** (`next/render/chunkMeshes.ts`): chunks are drawn from pools of 131,072 quads, one multi-draw per pool
  and pass (three's `BatchedMesh`), with space handed out first-fit. At view 12 the terrain takes 10 draw calls instead
  of about 500. The vertex shader finds each chunk's origin from `gl_DrawID`. SwiftShader frame rates do not change,
  because software rasterising dominates there; the saving is CPU time per frame on real GPUs.
- **Dropped items** (`next/game/drops.ts`, `next/render/dropMeshes.ts`): what does not fit in the inventory drops into
  the world. Q throws one of the held item, and death scatters the inventory. Drops fall, slide to a stop, are picked
  up within 1.5 m, vanish after 5 minutes (at most 256 at once) and are saved with `play`.
- **Waterfalls** (`Generator.column`): where a neighbour's water stands higher, a curtain of flowing water spills
  over the step. The top cell is full level and the rest are falling cells, which is exactly what the block updates
  settle on, so a test can tick every waterfall cell and see nothing change. A one-cell step gets a source instead,
  because water between two sources becomes one. Real falls are rare: 2 in a 768 m square of seed 1, with one at
  (-591, 32, -468) in cells.
- **F3 frame graph** (`next/ui/frameGraph.ts`): the last 120 frames as bars (time since the previous frame, with the
  main thread's own share darker; lines at 60 and 30 fps), and a line with averages and maxima. In headless
  SwiftShader at view 8 the main thread takes about 4 ms per frame, at most 19 ms while flying at 22 m/s through new
  terrain; the rest of each frame is software rasterising.
- **Path-finding for hunters** (`next/creatures/pathfinding.ts`, ported A* with integer keys): a hunting land
  creature plans a path to its target every second and walks it cell by cell, so a zombie goes round a wall instead
  of pressing against it.
- **Worker light 3.6× faster** (`chunkLight`): open cells are marked once, neighbours are stepped to by index, and
  all-solid or all-sky chunks return at once. 0.70 → 0.19 ms per chunk; CI had failed the 1 ms gate at 1.03 ms.
- **Cave mouths** no longer show the sky: the generator reports each column's cave floor under surface openings
  (`ColumnData.caveFloor`), and streaming meshes a column down to the lowest floor of itself and its 8 neighbours.
  Cost in seed 1: 16% more meshed chunks at view 12 (926 → 1,075) and about 8 s more loading in SwiftShader.
- **Far terrain:** coloured by the generated surface instead of painting everything below -6 °C as snow, which
  made green taiga turn white in the distance. Banks beside a channel count as water, so thin rivers don't break into
  dashes. Fog is now haze that thickens quickly and levels off (exponential, reaching the fog colour exactly at 2 km)
  in both the terrain and far-terrain shaders, so the seam still matches.

## 2026-10-24 — performance (Claude)

T-J13: an edit remeshes at once only the chunks the changed cell faces (at most 4, was 8). T-J6: chunk budgets
shrink to half on slow frames, and a memory cap (`MAX_LOADED_CHUNKS`) steps the render distance down while it is
exceeded (`src/world/budgets.ts`). T-J14 re-measured: both forest fixtures pass. T-J2 to T-J5 wait for the owner's
hardware measurements (T-C3). The steepness shortcut in `generator.ts` is left as is: its own note says to change it
only if bare ground looks wrong, and changing it would reshape every world. This branch builds on the input branch.

## 2026-10-24 — gamepad and touch (Claude)

T-K6 code part. A gamepad drives movement, look, break, place, slots, flying, the inventory and pause. On touch
screens (or with `?touch=1`) on-screen controls appear. Both play without pointer capture. This branch builds on the
rivers branch.

## 2026-10-24 — rivers and waterfalls (Claude)

T-G10, T-G11 and the water part of T-G15. River water now has a current. Rivers that drop 0.6 m or more between
columns get waterfalls of falling water. Water ripples are animated in the water shader along each cell's flow,
which the mesher writes per vertex (it reuses the season slot, which water does not use). This branch builds on
the creatures branch. Lava is not animated yet.

## 2026-10-24 — creatures (Claude)

Phase 6 (T-H1..T-H10). Wildlife spawns per column by biome, flees, grazes, herds, hunts, sleeps and follows wheat;
zombies come out at night and in dark caves and bite survival players; left click hits creatures. Code is in
`src/creatures/` and `src/render/creatureMeshes.ts`. New states: raw meat 1659, cooked meat 1660. Optional meta
fields `creatures` and `creatureColumns`. This branch builds on the stairs-and-doors branch.

## 2026-10-24 — stairs and doors (Claude)

T-K5 is done. Stairs exist for every cube block and climb away from the placer. Doors are 2 × 7 cells (0.6 × 2.1 m,
so the player fits) and are placed, opened and broken as a whole (`src/player/doors.ts`). Both draw through a new
box path in the mesher (`blockBoxes`). New states append after the furnace states: door 1519, open door 1523, then
the stairs. Shortcuts: a closed door and stairs collide as whole cells. This branch builds on the furnaces branch.

## 2026-10-24 — furnaces (Claude)

T-I7 furnaces and iron tools, plus cooking for T-I8. Craft a furnace from eight cobblestone; right click opens input,
fuel and output. Smelting runs in `src/player/furnace.ts` and keeps going while the chunk is unloaded. Coal ore now
drops coal. New states append after the tools: the iron tool states, then furnace 1508, lit furnace 1512, iron ingot
1516, coal 1517, baked potato 1518. The optional `furnaces` meta field is written only when there are some; save
version unchanged. Survival now runs through to iron tools.

## Latest session — 2026-10-23, second batch (Claude)

This section supersedes the priorities below. Branch `claude/zen-goodall-129e55`, one PR for the batch.

**Done:** eating crops, the farming slice of T-I8 (right click with a crop in survival eats it unless aimed at grass
or dirt, where it is planted; `FOOD_HUNGER`); respawn with an empty inventory (owner decision); T-G7 catch-up on
reload (`catchUpChunk` in `ecology.ts`, chunk ages saved as `chunkAges`); T-G6 leaf litter (`leaf_litter`, state 178);
T-I9 beds (`bed`, state 179, half height; saved as `bed`); T-J8 frame-time graph in F3; T-G12 currents (`flowVector`
in `flow.ts`, `CURRENT_ACCEL`).

**Save compatibility:** new states append after 177: LEAF_LITTER 178, BED 179, CRAFTING_TABLE 180, STICK 181, then the tool states; tests pin the BlockIds. `chunkAges` and `bed` are written only
when set, so older saves and backups round-trip unchanged. Save version unchanged.

**Third batch (same PR):** T-I6 crafting (`src/player/crafting.ts`: 2×2 in the inventory, 3×3 at `crafting_table`),
T-I5 tools (`src/player/tools.ts`: wooden and stone pickaxe, axe and shovel; wear is the state variant, so tools are
states 182 onward), T-I4 body temperature (`src/player/bodyTemperature.ts`), T-G5 plant succession (`sprout` and
`seedSapling` in `ecology.ts`), T-J7 quality presets (`QUALITY_PRESETS`, new `resolution` setting). Survival now runs
log → planks → sticks → crafting table → wooden pickaxe → cobblestone → stone tools; iron needs furnaces (T-I7).

**Known limits:** generated rivers are source blocks and
carry no current until T-G10 (done since); dropped items drift in currents since then too; catch-up uses the weather at reload for the whole
absence, and saplings and litter only change while loaded; sleeping does not advance crops in loaded chunks.

**Next suggested tasks:** T-I7 furnaces (then iron tools), T-H1 wiring entities, T-G10 river flow direction (gives
currents to rivers), clothing for T-I4. CI: the smoke job hits its 15-minute limit (also on `main`); raising it to 30 is proposed on the PR. Owner acceptance (section 1 of OPEN-TASKS.md) is still open, and none of the new
visuals (leaf litter, beds, the F3 graph) have been checked on real hardware.

## Earlier session — 2026-10-23 (Claude, PRs #36–#48)

Everything here was merged to `main` (last merge #49). The task list lives in [OPEN-TASKS.md](OPEN-TASKS.md).

**Merged this session:** CI fix and three frame-rate-independent smoke checks (#38);
survival acquisition rules, T-I11 (#39); lightning and delayed thunder, T-F14 (#40); hunger,
starvation and health regeneration, T-I2/T-I3 (#41); wind, T-F5 (#42); and, unified in #48,
seasonal visuals T-F7, smooth lighting T-F8, snow layers and ice T-G2, saplings T-G3 and
crops T-G4. Docs: #36 (state update) and #37 (OPEN-TASKS.md).

**Owner decisions used:** deciduous vs evergreen leaves are chosen by local climate;
leaves drop saplings; crops are planted on grass or dirt.

**Save compatibility:** new block states are appended after the slab states (77..142):
SNOW 143 (8 layers), ICE 151, SAPLING 152 (14 species), WHEAT 166, CARROTS 170,
POTATOES 174 (4 stages each). `tests/blocks.test.ts` pins these IDs; append any new state
after 177 and never renumber. Save version unchanged.

**Where things live:** wind/season uniforms in `src/render/lightMaterial.ts` and
`renderer.ts` (`setWind`, `setSeason`); per-vertex sway/season/smooth light in
`src/render/mesher.ts`; `foliageSeason` in `src/world/calendar.ts`; climate weights in
`src/world/climateTint.ts`; snow/ice/sapling/crop random ticks in `src/world/ecology.ts`
with `saplings.ts` and `crops.ts`; tunables in `src/config.ts`; debug hooks
`setTimeOfYear` and `growSapling` in `src/debugApi.ts`.

**Validation:** 712 tests / 82 files pass on `main`. #48's last CI run failed once in the
platform smoke (the inventory "Close (E)" click timed out; it passes locally). The
volume-box smoke check also failed intermittently: it snows at the y=8390 test platform, and
snow settled on the cleared floor before the box was placed. The smoke run now turns snow and
ice off with `setWeatherEffects(false)` before each check (#49). Smoke runs against the
production build, so run `npm run build` before `npm run smoke` locally.

**Open owner questions:**
- `claude/serene-brown-4izylj` holds 2 unmerged commits of 15 October handoff notes; keep
  or delete.
- 24 merged branches remain on GitHub. Claude sessions cannot delete branches (the git
  proxy returns 403), so delete them on GitHub's Branches page and turn on Settings →
  General → "Automatically delete head branches".

**Next suggested tasks:** T-G7 catch-up on reload (crops and snow now exist), T-I8 food, starting with eating crops (so
survival no longer ends in starvation), T-G6 autumn leaf litter, T-H1 wiring entities.
Owner acceptance (section 1 of OPEN-TASKS.md) is still open; none of the new visuals have
been checked on real hardware.

## Latest building/backups batch — 2026-10-22 (spec 53)

This section supersedes the priorities and remaining copy/paste/export/import items in the
spec 52 record below. Branch: `codex/coasts-horizon-flora`; commits/pushes remain authorized.
See [spec 53](specs/53-building-copy-world-backups.md), tasks.md section K and `log.txt`.

**T-K5 advanced:** creative Ctrl/Cmd+C selects two aimed corners; Ctrl/Cmd+V pastes against
the aimed face; X cancels the selection. Session snapshots preserve states after source edits,
omit air, reject unloaded/oversized selections (32 blocks per edge), preserve occupied solid
cells and use the existing player-volume exclusions, edit budgets and undo/redo history.
No cut, rotation, replacement paste or operating-system clipboard integration.

**World files implemented:** start/pause menu exports live metadata and all edits, including
unloaded cells and explicit air removals. Generated terrain regenerates from the seed/current
generator. Import requires a persistent saved world, strictly validates before confirmation,
pauses old simulation/autosaves, drains pending writes and replaces metadata/chunks in one
IndexedDB transaction. Synchronous put failures now abort earlier clears/writes. Failure
preserves the old save and resumes the session. New-world deletion also drains saves and
checks failure. Files are bounded to 16 MiB / 100,000 chunks / 500,000 edits; unknown or
noncanonical states and repaired metadata are rejected rather than silently lost.

A revision key in the existing metadata store increments on replacement/deletion. This
build checks it inside every write transaction, preventing an old session in another tab
from resurrecting the previous save. A stale tab pauses and offers export/reload guidance.
Older client code cannot retroactively honor this guard. Database/save versions, old block
IDs, dependencies, lockfile and terrain generation are unchanged.

Validation: **680 tests / 80 files**, typecheck and production build PASS (2.05 s).
Full gameplay smoke PASS **34 checks**, including actual copy/paste shortcuts, retained slab
snapshot, occupied destination and undo. World-transfer smoke PASS actual download, invalid
input rejection, forced second-chunk write failure/complete rollback, confirmed file-picker
restore and stale second-tab rejection. Final platform suite PASS four sizes, native/modal
inventory and real offline shell/worker reload under a subpath. Inspected captures
`screenshots/building-copy-paste.png` and `screenshots/world-backup-import.png`.
Logs: `/tmp/next-final-check.log`, `/tmp/next-full-browser.log`,
`/tmp/next-final-transfer.log`, `/tmp/next-final-platform.log`. Final gameplay measurement:
10 fps on SwiftShader, 3,136 chunks loaded / 1,773 meshed / 353 draw calls; this is not owner
hardware acceptance. Generator/GPU benchmarks were not rerun for this UI/storage-only batch.
CI now includes the transfer suite; remote CI has not been run.

**Next:** stairs and doors (T-K5), gamepad/in-world touch (T-K6), Pixel Aero (T-K8).
Physical GUI/PWA acceptance, coarse distant coastlines/real river seams and dense-forest
performance remain open. Do not mark these complete from the automated results above.

## Latest building/interface/platform batch — 2026-10-22 (spec 52)

This section supersedes the older implementation priorities below. Work remains on
`codex/coasts-horizon-flora`; commits/pushes remain authorized. See
[spec 52](specs/52-building-interface-platforms.md), section K in tasks.md and `log.txt`.

**T-K1/T-K2 implemented:** every solid cube material has appended bottom/top slab states.
Existing IDs 0..76 and save version 3 remain unchanged; fluids/plants are not slab materials.
Slabs are 0.15 m / half a voxel. Side hit height chooses the half; floor/ceiling placement,
complementary same-material merging and actual body-volume exclusion are handled before edits.
Shared player/item/body collision supports real height intervals, fast sweeps and step-up;
rays detect actual faces and skip empty halves, including the origin cell. Held/dropped
geometry, icons, highlights/cracks, log face orientation, climate tint and emission follow
the shape. Mined/picked top halves normalize to their material's slab item.

Slabs cannot be replaced by fluid/falling plant rules. A falling full block over a bottom
half drops its item rather than floating over the gap. Structural support requires actual
contact, and collapsed slabs drop items rather than incorrect full-cube loose bodies.
Approved conservative shortcut remains: slabs do not occlude neighbours or block sunlight;
no waterlogging. Old saves load; older builds cannot recognize new slab names.

**T-K5 partial:** redo is complete, with expected-state conflicts, changed cells only, bounded
history and the same edit budgets. Ctrl/Cmd+Y and Ctrl/Cmd+Shift+Z redo; Ctrl/Cmd+Z undoes.
Modifier state is captured at keydown so fast chords survive low frame rates, with stale
presses discarded on blur/capture transitions. Panel counts and control hints are wired.
Copy/paste, stairs, doors and world export/import remain open.

**T-K4 partial:** native slot buttons support mouse, Enter, Space and touch without right-click
or repeat activation. Inventory gets modal focus entry/Tab wrap/return and constrained
scrolling for the enlarged block catalogue. Inspected 640×360/1280×720 captures; additional
1920×1080 and 1000×700 captures pass. Physical owner GUI/inventory acceptance stays open.
Pixel Aero (T-K8) remains a separate unimplemented design track.

**T-K6 partial:** production manifest/icon plus a dependency-free, versioned shell service
worker cache index/CSS/main and both terrain workers. Relative scope works under /voxel/;
real offline worker-backed game reload passes. New versions wait for existing tabs to close;
old shell caches are removed. Saves stay in IndexedDB. Requires HTTPS/localhost and a completed
online installation. Gamepad, in-world touch controls and physical installed-browser review
remain open. Native inventory touch is implemented; it is not a full mobile control scheme.

Validation: full **665 tests / 78 files**, typecheck/build PASS (2.13 s); GPU regressions PASS;
strict standard worker guards **1.157/1.128 ms** generation/mesh PASS with unchanged terrain
mesh hash. Final platform suite PASS: four sizes, native touch/keyboard, Enter repeat, Space,
modal Tab and offline worker reload under a subpath. CI now includes this suite after gameplay
smoke, but remote CI has not been run. Dependencies/lockfile unchanged.

Final gameplay smoke PASS all **33 checks**, including slab placement/half-height landing,
merge/ceiling, actual IndexedDB top-slab restore, real Ctrl+Y redo, physics/ticks and inventory
lifecycle. Final software-GPU measurement: 9 fps, 3213 loaded / 1773 meshed / 353 draw calls;
this is not owner hardware acceptance. No browser errors. Physical owner playtest stays open.

Next: finish category K's remaining building/platform tasks above, or return to terrain
LOD land/water separation and vegetation boundaries, real-river seam spike and physical
acceptance from spec 51. No claim that the entire category or all terrain bugs are complete.

Logs: `/tmp/building-release3-check.log`, `/tmp/building-budget.log`, `/tmp/building-gpu.log`,
`/tmp/building-platform-final.log`, `/tmp/building-final-browser.log`. Images:
`screenshots/building-slabs.png` and `screenshots/building-interface-*.png` (ignored artifacts).

## Latest terrain review — 2026-10-22 (spec 51)

This section supersedes the spec-50 visual diagnosis below. Work remains on
`codex/coasts-horizon-flora`; commit/push authorization remains in force.
See [spec 51](specs/51-terrain-visual-acceptance.md) and `log.txt`.

Repaired the main terrain cause: region grids are centred on multiples of 4096 blocks,
but selection used unshifted floor division. Reads in the wrong region clamped beyond
its simulated grid, creating enormous plateaus and rectangular water/cliff edges.
Selection now matches the centred core; 50 synthetic X/Z ownership seams, negative
coordinates and cache clearing are covered through the real sampler.
Also repaired lakes filled with solid drainage heights: retain basin beds and bound
lake detail below quantized water. Generated lake/source-water tests pass.

Saved structures use sparse edit bands, independent of generated ground/canopy bands.
A whole-column high roof no longer displaces ground; glass outside the immediate vertical
cylinder remains visible. Keep active generation neighbours on vertical moves, reload edits
after horizontal unloading, and exclude high air-only cleanup without filling empty gaps.

Voxel silhouettes now fade before the loaded circle ends, after the proxy becomes opaque.
Texture cutout alpha runs before distance hashing. Underwater/voxel-only paths disable the
transition; held items stay fully visible. Stitched rings have 29,575 vertices over the
same 2.46 km range, slope shading and stable world-space detail. Debug proxy-only hiding
preserves camera/fog range; `scripts/terrain-review.mjs` captures reproducible views.

Verified: **647 tests / 76 files**, typecheck/build PASS (2.05 s); GPU regressions PASS,
including true ground below an intentionally raised proxy and near/mid/far voxel fading.
Strict idle worker generation/mesh: origin **1.193/1.137 ms**; previous forest (240,-108)
**2.268/1.926 ms**; actual forest (216,-140) **2.471/1.268 ms**. All pass unchanged 3 ms
limits. Coordinate correction changes geometry hashes; this is not an isolated mesher
optimization. T-J14 is partial pending representative hardware/current CI review.

Full browser suite PASS: all **32 checks**, including tick save/reload, fall/flow/collapse,
lava and real generated feature fixtures. Final steady measurement: 12 fps on SwiftShader,
3213 loaded / 1773 meshed / 353 draw calls; this is not owner hardware. The first browser
attempt exposed a volume fixture that assumed its slot still held bricks after pick-block
and reused uncleared blocks. It now stocks bricks, clears/anchors its area and waits for
the exact floor target; all placement/undo assertions remain.

Final five-view capture PASS with zero pending jobs and no browser errors. Inspected ground
and forest images as well as elevated/recenter/ridge views. Ground/trunks are present and
the original straight cliff is gone. **Visual quality remains partial:** the forest/ridge
views expose coarse green/blue triangles and distant coastline aliasing; faded crowns can
still appear separate at the perimeter. Treat these captures as follow-up evidence, not
owner acceptance. Next visual work should separate land/water geometry and handle vegetation
at the LOD boundary instead of relying only on interpolated vertex colour/fades.

Unedited terrain regenerates differently; existing saved edits remain and can float.
Dependencies, block IDs, save version and mountain-height limits are unchanged.

Resume with coarse far-coastline approximation and near/far visual quality. Physical owner
acceptance (T-C5/T-C7/T-C9/T-E11b) remains open. T-C6 requires 50 **real river** seams on
the debug map: synthetic slope seams prove coordinate correctness, not hydrological
continuity between independently simulated basins. The horizon still omits far vegetation
and saved structures. Do not mark all terrain/visual acceptance complete from readiness.

Logs: `/tmp/terrain-release-check.log`, `/tmp/terrain-gpu-release.log`,
`/tmp/terrain-budget.log`, `/tmp/terrain-forest-release.log`,
`/tmp/terrain-forest-current.log`, `/tmp/terrain-release-smoke2.log`,
`/tmp/terrain-review-release.log`.

## Latest implementation — 2026-10-21 (spec 50 bug audit)

This section supersedes the older checkpoints below. Continue correctness/terrain review
before decorative features. Implementation and evidence: [spec 50](specs/50-engine-bug-audit.md).

Repaired dense-canopy ground bounds in synchronous/worker loading, incomplete perimeter
meshes, horizon/voxel height-model divergence and proxy depth ordering. Every horizon
sample now uses shared exact coast/density parameters and remains independent of the
camera. Coarse geometry between samples remains an approximation.
**Visual acceptance is still open:** the exact elevated reproduction still shows broad
flat proxy surfaces and partial-looking distant vegetation. Do not claim the owner's
terrain complaint is fully resolved merely because sampling/occlusion tests pass.
The final reproduction screenshot is `screenshots/terrain-regression.png` (ignored local artifact).

**T-G1 complete:** pending scheduled work (all current reasons), remaining delays and
simulation tick survive unload/save/reload. Unloaded queues pause. Optional save-v3 fields
keep old saves compatible; legacy scans skip restored cells. Fixed worker failure stalls,
random-tick sorting overhead, restored leaf support and collapse/border notifications.
The clock remains 20 Hz for blocks and 60 Hz for bodies.
Also repaired high-altitude skyline removal: a known-empty gap no longer exhausts the
64-chunk downward scan and falsely discards the actual ground height. Fluid smoke fixtures
now use sufficiently wide anchored floors and clean their sources before terrain review.

Validation: final functional check **642 tests / 76 files**, typecheck/build PASS; GPU
regressions PASS, including real terrain below a deliberately raised proxy. Full browser
acceptance PASS: all **32 checks** after containing/cleaning fluid fixtures. It includes an actual IndexedDB
pending-sand save/reload and the exact elevated terrain reproduction. No dependency,
block-ID or save-version changes. No palette-cache experiments were retained.

Standard worker guards PASS **1.556 ms generation / 1.692 ms mesh**. Extra forest fixture
at chunk (240,-108): generation PASS **2.081 ms**, mesh **FAIL 3.057 ms** against 3 ms.
This remains open **T-J14**; thresholds and geometry hashes are unchanged. Profiling and
failed/reverted optimization attempts are logged; do not claim all performance checks pass.

Resume priorities:
1. Inspect `screenshots/terrain-regression.png` from the final browser run and review near/far
   LOD transitions/river seams. Do not mistake geometry readiness for visual acceptance.
2. Resolve T-J14 with measured changes. Keep generation/mesh hashes and strict budgets.
3. Review saved edits/large structures outside the immediate surface band and remaining
   manual acceptance; distant LOD still omits saved structures and vegetation.
4. Only then resume visual/ecology/creature tasks from tasks.md. No claim of an exhaustive
   proof that every game bug is fixed; physical-browser acceptance/current CI remain unrun.

Logs: `/tmp/voxel-audit2-release-check.log`, `voxel-audit2-budget-final.log`,
`voxel-audit2-forest-final.log`, `voxel-audit2-gpu-final.log`,
`voxel-audit2-release-smoke.log` (all under `/tmp`). Use this checkout and branch
`codex/coasts-horizon-flora`; commits/pushes remain authorized. Do not create a worktree.

## Archived stop checkpoint — before spec 50

Owner stopped this audit due to remaining session usage. Opened actual game in Chromium.
**Terrain is NOT visually fixed:** fully loaded seed 1 at (101.5,245,-26.5), yaw -0.8,
pitch -0.35 still shows giant flat green horizon surfaces, rectangular water strips and
floating-looking tree silhouettes. Screenshot: `screenshots/terrain-audit.png` (local ignored).
No pending generation/meshing/jobs remained, so this is not merely startup streaming.
First follow-up: fix/replace inaccurate horizon sampling and near/far integration; compare
this exact view before/after and add a visual regression. Avoid claiming geometry-ready
smoke means visually correct terrain. A partial correction now uses circular camera fade
at the voxel radius and fills the old snapped geometry hole, but is insufficient.

Validation: full check PASS **622 tests / 74 files**, build, all **31 gameplay smoke checks**
for physics/render-invalidation fixes. Subsequent horizon-only change: typecheck/build,
**5 horizon tests**, focused distant-terrain browser smoke PASS, plus direct fully loaded
visual inspection revealing the remaining defect above. No full-suite rerun after that
small horizon change. Logs: `/tmp/voxel-bug-audit-{check-final,smoke-final,horizon,horizon-smoke,visual}.log`.
Then complete T-G1 durable pending tick persistence; do not resume decorative features yet.

## Latest bug audit — 2026-10-21

Owner reported broken-looking terrain and physics and asked for a quick audit.
Fixed missing remesh notifications for scheduled/random world writes, independently
of save dirtiness. ChunkManager drains/coalesces changed chunks and top spans after
each block tick and invalidates padded neighbours/lighting through the existing batch path.
Fixed world-wide tick budgeting, rotating scheduled/random chunk fairness, duplicate
cell/reason updates (earliest due wins), complete-volume collision sweeps at high speed,
and retrying falls/flows at unloaded streaming interfaces. Falls also wake adjacent fluids.
The existing 20 Hz block clock / 60 Hz body loop remain; this is not a new clock implementation.

Regression coverage: high-speed floor and both-direction X/Z wall collisions; tick-driven
remeshing independent of save dirty flags; shared budget/fairness; duplicate coalescing;
fall/fluid continuation when neighbours arrive. Final results are in log.txt.

**Still open:** pending ticks are not serialized (T-G1); chunk-load scans only recover
some physics. This audit does not establish full Minecraft parity or resolve every
terrain artifact in the owner's save. Reproduce the owner's exact scene, review LOD/near
terrain overlap and startup streaming, and finish durable updates before more visual features.
Keep this priority override above the older spec 49 queue below. No dependencies or
save format changed. Commit/push is authorized. Use the existing checkout/branch.

## Latest local batch — 2026-10-21 (spec 49)

Completed T-E5/T-E6/T-E7/T-E8/T-E10 and procedural art T-E9: fully supported
boulders, horizontal forest logs, thin unfrozen lake pads, damp moss and true per-cell
surface biomes with world-coordinate boundary blending. New states 73..76 append;
old IDs, saved edits, dependency versions and save format remain intact. Tree geometry
and cell climate caches preserve generated bytes through eviction.

Validation: typecheck/build, **613 tests / 74 files**, standard and forest worker budgets,
GPU regressions, **all 31 gameplay smoke checks** and four inspected feature screenshots.
Warm generation/mesh: origin 1.100/1.346 ms; forest 1.784/2.706 ms (3 ms guards).
The forest initially exceeded generation budget at 3.902 ms; deterministic caching fixed it.
Reproduce with BENCHMARK_CHUNK_X=240 BENCHMARK_CHUNK_Z=-108 and scripts/benchmark.mjs.

Next five: T-G1 pending falls, T-F5 wind, T-F7 seasonal visuals, T-F8 smooth lighting,
T-F14 lightning/thunder. Owner playtests/river seam acceptance and current CI remain
unrun. Dynamic plant ecology stays separate. Horizon LOD still omits distant saved
structures and workers=0; mountain heights remain capped. The owner authorized
commits/pushes. Implementation commit **0cd1097** and validation/push record **6c39418**
are pushed on **codex/coasts-horizon-flora**; local and remote HEAD matched and the working
tree was clean at completion. No merge or PR was created. Use this existing checkout for
continuation; preserve dependencies and saved edits. Historical notes below predate this batch.

### Resume from here

Read `docs/tasks.md` and spec 49, then start **T-G1 — Save pending falls**. Inspect the
current chunk-load scan and tick/save interfaces before changing persistence. Continue
with T-F5, T-F7, T-F8 and T-F14 after that. Log decisions, failures and verification in
`log.txt`; update task status only after checks pass. Commit and push completed batches
to the existing feature branch under the owner's authorization.

Required regression commands (run worker/browser checks sequentially):

```sh
npm run check
node scripts/benchmark.mjs --assert-generation-budget --assert-mesh-budget
BENCHMARK_CHUNK_X=240 BENCHMARK_CHUNK_Z=-108 node scripts/benchmark.mjs --assert-generation-budget --assert-mesh-budget
CHROMIUM_PATH=/usr/bin/chromium node scripts/render-smoke.mjs
CHROMIUM_PATH=/usr/bin/chromium npm run smoke
```

Seed-1 generated fixtures, in world block coordinates:

| Feature | x | y | z | State |
|---|---:|---:|---:|---:|
| Boulder | 3129 | 152 | -2168 | 14 |
| Moss | 3517 | 161 | -2163 | 76 |
| Fallen log (X) | 3873 | 186 | -1690 | 73 |
| Lily pad | 4240 | 223 | -3020 | 75 |

Screenshots: `screenshots/surface-{boulder,moss,fallen-log,lily-pad}.png` (local generated
artifacts). Latest raw validation logs: `/tmp/voxel-b4-final-check2.log`,
`/tmp/voxel-b4-final-{default,forest}-budget.log`, `/tmp/voxel-b4-final-render.log`,
`/tmp/voxel-b4-final-smoke.log`. These local artifacts may not survive a fresh environment;
the tracked tests and commands reproduce the checks.

## Archived checkpoint — 2026-10-21 (specs 46–47)

Earlier work completed T-A6/T-D3 and T-D4/T-G8/T-G9/T-G13/T-G14: mining fixture,
aquifers, underground pools, lava/cooling, cushioned falls and survival fire. That
checkpoint passed 584 tests / 68 files and all 28 gameplay smoke checks. It was later
committed and pushed as 2396e91; specs 48/49 and the latest validation above supersede
its former local/uncommitted status and next-task queue.

## Session note — 2026-10-19 (reference gap map, PR #25)

Worked on branch `claude/zealous-allen-odrdj5`. Merged into `main` as `d8bd22d`.

- **Added `docs/REFERENCE-GAPS.md`.** Every open roadmap item is mapped against `nrz/Voxels`, a Java sandbox from 2016–17, with citations to its files. Three earlier claims in the doc were corrected: the reference's water flow is dormant, its dropped items are never picked up, and its jump and impact sounds are not played.
- **Ideas only.** The reference is GPL. The repo has no licence file, and no reference code is copied. Copying code would need a licence decision first.
- **Licence added, then removed.** `LICENSE` (GPL-3), the `package.json` licence field and a README section were added, then removed on the owner's request (`5833712`). Their commits remain in history, since the branch is not force-pushed.
- **Dropped items were not kept.** A spec 23 dropped-items feature was built on this branch. `main` already had the same feature as spec 24 (`docs/specs/24-inventory-and-items.md`, `src/items/itemEntities.ts`), so the branch's copy was removed. Spec 23 on `main` is grass blocks.
- **Local smoke is unreliable here.** On the merged tree, `npm run smoke` failed at different checks on two runs, at about 33 fps, while the code matched `main`. Treat local smoke results in this sandbox as weak evidence. GitHub CI is the real check.
- **Open question for the owner.** Which of the remaining gaps should get a spec first: water levels, greedy meshing, or mobs. Dropped items are done on `main` (spec 24). The gap doc notes that greedy meshing needs measuring first, because per-vertex AO and light limit how many quads can merge.

## Current handoff — 2026-10-19

The user authorized autonomous implementation, testing, logging, task-list updates and pushes to `main`. This session is pinned to the branch `arena/f70f1800-voxel-game`, so work is committed there and offered to `main` through a pull request.

**CI is green on the current batch.** PR #31 (`98706b2`, the CI repair) was merged into `main` as `697f926`. PR #32 carries `58ae409` (T-D2 plus the smoke-chain fixes); run 39259305015 on that commit passed both jobs — `check` 1m5s (meshing 1.243 ms, generation 1.256 ms, hash unchanged) and `smoke` 6m58s, all 25 checks. The earlier repair, kept for the record:

The checkout was the one-commit snapshot `49bc873`. Both CI jobs were red at that commit, and both failures reproduced locally:

- `check`: `npm run check` passed (533 tests), but the worker benchmark failed at a **mesh mean of 3.555 ms** against the strict 3 ms guard. The 2.787 ms figure in the previous handoff had only ~7 % headroom, so a slower runner tipped it. Fixed by real optimisation rather than a looser budget: per-state tables, precomputed face/AO/UV/region offsets, growable typed-array vertex buffers, reusable region/light scratch, and 32-bit row copies in `buildRegion`. Node 22 now measures **1.715 ms** (passes 2.114 / 1.502 / 1.529) with the mesh hash byte-identical (`803974a7770501157d9409fc8622d26838a45e03e5c06ed3661d8989843715ae`). The benchmark step now publishes its numbers as Actions notices/annotations; the 3 ms assertion is unchanged.
- `smoke`: "no crack stage shown while breaking Grass" was a polling race (a 0.5 s block leaves stage 0 between two Playwright round trips on software rendering). The render loop now records `breakStageSeen`, exposed in `state()`, and the check reads it. Two further sequence-dependent failures were fixed: auxiliary pages now load while the primary game is `setIdle(true)` (a debug hook that pauses simulation and rendering only), and the smoke browser disables Chromium's background-tab `requestAnimationFrame` throttling, which had starved the mining check after tab switches. Full smoke passes all 25 checks locally; see `log.txt` for the timeline evidence.

**Verification after the repair batch:** `npm run check` PASS (542 tests / 63 files, typecheck, build); Node-22 benchmark PASS with the hash above; full gameplay smoke PASS, 25 checks, 4,012 chunks loaded / 2,063 meshed / 340 draw calls / 20 fps on SwiftShader (software rendering, not owner hardware). The Playwright CDN is blocked here; smoke ran on Chromium 138 from the `@sparticuz/chromium` npm artifact with its AL2023 NSS libraries, unpacked under `/tmp` outside the repository, so no dependency or lockfile changed.

**The slab work described in the previous handoff is not in this checkout.** There is no `stash@{0}` and no `/tmp/voxel-slab-before-ci.patch` here, and no slab code exists in `src/` (`BlockShape` is still `'cube' | 'cross'`, and `src/player/placementTarget.ts` does not exist). Treat `docs/plans/slabs-inventory-gui.md` as the source if that batch is restarted; the `?nosave=1` settings-persistence failure it mentions cannot be reproduced because the code is not present.

**T-D2 (caves beyond noise) is done and verified on CI** in `58ae409`: four systems in `src/world/caves.ts` with tuning in `src/config.ts` (cheese caverns ~6 % of the underground, spaghetti ~3 %, noodles ~1 %, ravines ~1 %), a fading 4–24-block surface roof, cave mouths only from the cheese field, the spec 14 shore/river/lake roof still applied, and `TerrainGenerator` delegating to `caveKind`. Spec 45 documents the rules; tests cover per-system volume bands, the roof, ravine taper, determinism and the forced-open river/lake roof. The smoke suite also stopped depending on spawn history: see the T-D2 entry in `log.txt` for the five test-side fixes.

The next intended work is engine-first, in this order: terrain generation (aquifers next, then lava pools), world physics, then gameplay. `docs/tasks.md` remains the live backlog and the recorded evidence of what is actually done.

Baseline audited 2026-10-17 against `main` (`adf5aba`, eleven commits after `0322d20`); follow-up verification updated 2026-10-18 on the working branch. Baseline status below is supplemented by the dated task-batch results, checked in code, tests and smoke rather than only commit messages.

## Latest autonomous batch (2026-10-18)

Tree implementation committed and pushed to `main` as `bef031a`: all 16 species, habitat wiring, cactus blocks, conifer/palm/umbrella/wetland silhouettes, 515 passing tests and all 25 gameplay smoke checks. T-E11a and existing inventory-backed hotbar T-I10 are done. T-E11 remains partial for owner visual review.

The follow-on rendering batch fixes sun/daylight alignment, clipped and position-dependent sky, precipitation altitude/units/roof culling, seasonal weather timing, and wetness overshoot. Moon phases (T-F1), wet tops (T-F3), humidity/dawn valley fog (T-F4) and their regression checks are implemented. `npm run check`: 527 tests / 62 files, typecheck and build PASS. Full gameplay smoke PASS; GPU regression script PASS with a cold Vite cache. An earlier concurrent-validation run failed at a HUD inventory state wait; diagnostics and auxiliary-page error collection were strengthened, with focused retest tracked in `log.txt`. Physical-browser acceptance remains open. Lightning flash/thunder wiring is still missing (T-F14).

The riverbed batch completes T-D1 and T-D5: seeded sand/gravel/clay sediment, stable old block IDs, local-water-level cave roofs and no underwater terrestrial plants. Generation/registry/atlas tests and the full 25-check gameplay smoke pass.

Performance follow-on completes T-A3/T-J1 and measurements T-J10–T-J12. A profiled three-line bulk region-copy change preserves all mesh bytes and brings the Node-22 reference fixture from 4.011 ms to 2.787 ms; isolated 3 ms guards are added to CI. Warm generation is 1.365 ms, while cold preparation remains outside that budget (T-J9 partial). Full checks: 533 tests / 63 files, GPU and all 25 gameplay checks PASS.

The older phase summary below contains historical details; use `docs/tasks.md` and `log.txt` for the latest per-task evidence.

## Where things stand

Status key: **done** = in code and tested; **partial** = some of the item is in code; **not started** = no code.

- **Phase 0 (groundwork):** CI (spec 1) done. The hand playtest is not done (owner).
- **Phase 1 (foundation):** done in code, specs 2–8. The manual checks in "Waiting on the owner" are open.
- **Phase 1b (meter scale):** blocks are 0.3 m (spec 10), and the save is version 3. Trees are 8–12 m (see "Decided" 1).
- **Phase 2 (terrain):**
  - done: debug map (spec 11), climate and shape fields (12), terrain from the fields (13), 3D density (14), strata, bare rock and deepslate (15, 20), ores (26), mountains capped at 60 m (22)
  - done: region simulation (41), which sets the surface offset, carves river channels and lake basins, and sets moisture for the biome table. Whether rivers run without breaks at region seams is not yet checked by eye.
  - partial: caves (basic noise caves only, no aquifers, lava pools or ravines); the riverbed gravel and clay wait for the rivers
  - not started: coasts beyond the beach band (7), horizon LOD (8)
- **Phase 3 (biomes and flora):**
  - done: climate at block resolution (31), biome table (32), feature system (30, with trees as its only feature), tree species (37), tall grass, poppies, ferns, dandelions and mushrooms (18, 19, 21)
  - partial: biome integration (35, 39): the generator uses the biome for surface and soil blocks, and for trees. Blending across biome borders is **not wired**: `blendSurfaceBlocks` exists in `src/world/biome.ts` and has no caller or test.
  - not started: flowers by biome, reeds, boulders, fallen logs, lily pads, moss
- **Phase 4 (sky, seasons, weather):**
  - done: calendar and seasons with seasonal day length (29), sky dome with sun, moon and stars (33), weather model (32), weather particles and lightning (34)
  - not started: moon phases; stars do not rotate; the wetness value is computed but nothing uses it, so wet darkening is missing; no morning valley fog (only the static distance fog); seasonal foliage colours; smooth lighting
- **Phase 5 (living world):**
  - done: tick queue (25, slice 1), random ticks with a time budget (38), grass spreading (36), leaf decay (40), player buoyancy and quadratic drag (16), wading and splash (17)
  - **Sandbox physics (spec 25), all six slices are in code and tested:**
    - slice 1, tick queue: fixed in this pass. A tick scheduled while the queue runs could be dropped or run twice.
    - slice 2, rule fields: `falls`, `flows`, `supports` and `density` on every block type.
    - slice 3, falling sand and gravel: one cell per tick into air, water or plants, and across chunk borders. Pending falls are not saved; a scan on chunk load resumes them (shortcut, spec says save the ticks).
    - slice 4, flowing water: 8 levels with a falling flag, drains without a feed, the mesh stands at its level. Lava is not in the game, so water meeting lava is not built.
    - slice 5, structural collapse: a removed block's neighbours check their support within 4 blocks. Terrain and long roofs are held up by the edge of the check. Leaves never collapse.
    - block updates run at 20 game ticks a second, as in Minecraft: water moves one block every 5 ticks and falling blocks every 2 (`WATER_TICK_DELAY`, `GRAVITY_TICK_DELAY` in `src/config.ts`). They were running every frame, so a flow finished in a few frames.
    - slice 6, loose bodies: a collapse of 2 or more blocks tumbles as bodies that float or sink by density, and settle back into blocks or items. Bodies are saved as items.
  - not started: snow, crops and saplings; catch-up after reload; currents (flowing water pushing the player); fall damage from water; waterfalls and river flow
- **Phase 6 (creatures):** partial. `src/world/entity.ts` is a pure entity system (spec 42) with gravity and collision, and the game does not use it yet. No animals, AI or pathfinding.
- **Build tools and block menu (this pass):** the build tool panel on screen always shows every setting, including in single-block mode. The inventory's Blocks (creative) tab puts any block into the selected hotbar slot. A solid shell with no cavity left becomes solid, and roofs are a horizontal layer built upward.
- **Phase 7 (survival):**
  - done: survival and creative modes, health, fall damage, drowning, death and respawn with the inventory dropped (34); mining hardness and crack stages (24)
  - partial: hunger is saved and shown, but nothing changes it (no food, no starvation)
  - not started: tools, crafting, food, beds, healing
- **Phase 8 (performance):** not started as a phase. Mesh time is 4.1 ms per surface chunk when run alone (target 3 ms; spec 28 is open).

**Current follow-up batch (2026-10-18):** calendar advancement is wired into the fixed simulation update (T-F9), dead snags are leafless (T-E15), and the planned HUD Inventory button works through the shared toggle (T-K3). Start/pause menu inventory closes back to its originating menu; only inventory opened from play requests capture on close. Code review checked clock readiness/pause/save behaviour, deterministic connected tree bounds, and HUD/menu/inventory stacking. `npm run check` passes: typecheck, **487 tests in 58 files**, build. Full local browser smoke **passes all 25 checks** on Chromium 153, including pointer-free HUD access, pause-overlay clicks, visible keyboard focus and native Tab/Enter/Space activation. Final measurement: 3,967 loaded chunks, 340 draw calls, 6 fps on SwiftShader (not owner hardware). T-F9 and T-E15 are closed. T-K3 remains partial until the owner's physical-browser check; biome plants, wet-surface rendering and slabs are not part of this batch.

**Previous task-batch verification (2026-10-18):** `npm run check` passes locally: typecheck, **476 tests in 57 files**, production build. The inventory smoke failure was isolated to ~20 s GPU readback while creating an uncached icon; CPU-backed atlas/icon canvases reduce the same call to ~3 ms. After fixing later screenshot/mining/water timing races, **both CI jobs pass at `615c101`** ([run 39075601314](https://github.com/MeetToast5578/Voxel_game/actions/runs/39075601314)): `check` 55 s and full `smoke` 6m30s. The full local smoke also passed on Chromium 153 (4,012 loaded chunks, 339 draw calls, 7 fps on SwiftShader). T-A2a is closed; this does not substitute for the owner-only playtests. Stars now rotate (T-F2), and shrubland/steppe now generate their named bushes (T-E14). T-E11 is still partial: 13 of 16 tree species, with willow, mangrove, saguaro and silhouette review remaining.

**Verification on 2026-10-17 (after the physics and tool pass):** `npm run check` passes: typecheck, **464 tests in 55 files**, and the build. The CI `check` job is green on `ubuntu-latest`. The CI `smoke` job, however, **fails** — see the "Known gaps" list. `npm run smoke` passes its checks in headless Chromium at about 8 fps (SwiftShader, so this number is not the owner's). The smoke test has an intermittent failure at the pick-block check: the player is standing above a cell that reads as air, and it is not yet explained. It also failed in the original code in one run.

## Waiting on the owner (not code)

- **Playtest.** 5–10 minutes with a real mouse and keyboard. Everything so far has only been tested headless.
  - Check pointer lock, mouse look, audio, and stepping up 0.6 m ledges (2 blocks).
  - Check that a 2 m high tunnel fits the player (1.75 m tall) and a 1.5 m high one doesn't.
  - Anything broken here jumps the queue.
- **Frame rate on the owner's machine.** Cubic chunks mean more draw calls. The smoke run loads about 3,900 chunks and draws 249 calls. The owner's machine has a slow CPU.
- **Manual checks from the phase 1 PRs:**
  - Dig a shaft 30 m (100 blocks) down: chunks keep appearing below and the sky shows above.
  - From a valley, hills are visible to the full render distance.
  - Pick a new block into the hotbar, dig 9 m (30 blocks) down, wait 10 s and reload: the hotbar, the hole and roughly the same time of day come back.
- **Terrain after spec 22 and region simulation (spec 41).** Peaks are at most about 232 m. Check rivers, lakes and seams from a valley and from a ridge. Edits made in an existing save may float, because unedited ground regenerates.
- **Look of the new rock and plants.** The limestone, slate, basalt, deepslate and mushroom textures were checked only as atlas code and in headless smoke, not by eye.

## Decided (owner approved, 2026-10-17)

1. **Tree size.** Every species now sits inside the documented 8–12 m (27–40 blocks). Oak 27–40, spruce 30–40, birch 27–35, pine 30–40, jungle giant 36–40, acacia 27–32, dead snag 27–33. Bushes stay small. This changes the trees in every world.
2. **Spec numbers.** The duplicates are renumbered: entity system is 42, weather model is 43, survival is 44. Specs 29 (calendar) and 30 (feature system) are written to match the code.
3. **Biome borders.** Surface blocks dither into the neighbouring biome over `BIOME_BLEND_BLOCKS` (3) blocks from the border, with a weight that falls off with distance. Beaches and soil stay as they are.
4. **F3 overlay.** Shows the biome, temperature, rain, season, day and weather at the player.

Resolved by spec 49 (2026-10-21): surface biomes now classify each block cell and blend at actual biome boundaries.

## Decisions so far

- **Scale.** 1 block = 0.3 m (spec 10). The player is 1.75 m: about 5.8 blocks tall and 1.6 blocks wide.
- **Step-up.** Physics step-up, not auto-jump. Its height is 0.6 m (2 blocks).
- **Height.** Cubic chunks with unlimited height. Terrain lives in the band −400 m to +2,600 m (spec 13). The surface stays under 232 m: mountains add at most 60 m (spec 22). Taller peaks would read as infinite walls until horizon LOD exists (phase 2 item 8).
- **Sea level.** y = 0 m (spec 13).
- **Terrain.** The shape fields set the large scale (spec 12). A 3D density gives the surface its shape (spec 14). Region simulation (spec 41) sets the surface offset, river channels and lakes.
- **Water.** The player floats at about 80% under water (`PLAYER_DENSITY` 800 kg/m³ against 1000 for water). Swim speed comes from quadratic drag and a stroke: about 2.6 m/s (spec 16). Wading slows the walk by half the submerged fraction (spec 17).
- **Plants.** Tall grass, ferns, poppies, dandelions and mushrooms grow on grass surfaces only, one per cell above the surface, by one hash per column (specs 18, 19, 21). Plants are walk-through and do not block the sun.
- **Biomes.** Each column's biome comes from real temperature (°C, lapse rate applied) and precipitation (mm/year, from the region moisture). Trees grow only where the biome names a species and the surface is grass.
- **Scope.** Everything on the roadmap: ecology, fluids, creatures and survival. Multiplayer is parked.
- **Saves.** IndexedDB, block states stored by name. Save version 3 (spec 10). A save of another version is not loaded, and its chunk records are cleared on load. `voxel-game-save-v1` (the 128-high world) is never read, written or deleted.

## Stack (versions pinned on purpose)

TypeScript 5.9.3, Vite 7.3.6, Vitest 4.0.18, three 0.186.0, simplex-noise 4.0.3, Playwright 1.56.1, preact 10.29.8.
- Do NOT upgrade Vitest to 4.1.x: `npm install` crashes ("Cannot read properties of null (reading 'edgesOut')").
- Node 20+ works; the dev container runs Node 22, and CI uses Node 22.

## Commands

- `npm run dev`: opens http://localhost:5173; click Play.
- `npm run check`: typecheck, the unit tests (542 in 63 files; 2026-10-19 verification), then the build.
- `npm run smoke`:
  - Builds, then opens `/?seed=1&autostart=1&nosave=1` in headless Chromium (SwiftShader WebGL).
  - Runs 24 checks through `window.__game` and writes `screenshots/*.png`.
  - Then logs a measurement: the time until everything is loaded, the FPS, and the chunk and draw-call counts.
  - Needs `npx playwright install chromium`, or set `CHROMIUM_PATH`. In cloud sessions, use `CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome`.

## Architecture

- `src/config.ts`: every tunable constant (world size, physics, render, storage keys, tree species, weather, survival).
- `src/core`: math (`floorDiv`/`mod`), seeded random (`mulberry32`, `hash2`), coords, fixed-timestep loop (1/60 s steps, frames clamped to 0.25 s).
- `src/world`:
  - `blocks.ts`: `BlockId`/`Tile` are objects, not enums. Ids run AIR 0, STONE 1, DIRT 2, GRASS 3, SAND 4, WATER 5, LOG 6, LEAVES 7, PLANKS 8, GLASS 9, BEDROCK 10, COBBLESTONE 11, BRICK 12, GLOWSTONE 13, GRANITE 14, DIORITE 15, ANDESITE 16, SANDSTONE 17, TALL_GRASS 18, POPPY 19, FERN 20, DANDELION 21, LIMESTONE 22, SLATE 23, BASALT 24, DEEPSLATE 25, BROWN_MUSHROOM 26, RED_MUSHROOM 27, COAL_ORE 28, IRON_ORE 29, GOLD_ORE 30, REDSTONE_ORE 31, DIAMOND_ORE 32, EMERALD_ORE 33, LAPIS_ORE 34 (35 types including air). Each type has a `shape`: `'cube'` (default) or `'cross'` for plants.
  - `chunk.ts`: 16×16×16 `Uint16Array` of block states, indexed `(ly*16+lz)*16+lx`, addressed by `(cx, cy, cz)`. No height limit.
  - `world.ts`: the chunk map, the `edits` map (what gets saved), per-column **tops** (world y of the highest sky-blocking block per cell), kept exact on every edit, `tickStep` and `randomTickStep`.
  - `shape.ts`: the climate fields and `heightMeters` (a spline of continentalness, plus mountains up to `MOUNTAIN_M` = 60 m), and `detailAmpMeters`.
  - `climate.ts`: `blockTemperature` and `blockPrecipitation` at block resolution (spec 31).
  - `biome.ts`: the Whittaker table `biomeAt`, `surfaceBlock`, `soilBlock`, `treeSpecies` (spec 32, 35). `blendSurfaceBlocks` dithers the surface across biome borders.
  - `density.ts`: `TerrainDensity`. A block is solid where `offset − y + amp × noise > 0`, with two octaves of 3D simplex noise.
  - `region.ts`: region simulation (spec 41). Regions of 128 cells of 32 blocks, with a margin on each side. Drainage, lakes, river cells, moisture.
  - `generator.ts`:
    - the surface is the highest solid block of each column (`getHeight`), found by scanning the density down from above the offset
    - the region sample sets the column offset, damps the detail noise inside river channels and lakes, and gives the water level
    - sea level 0: air at or below it becomes water
    - caves carved below the surface; trees (`trees.ts`) from anchors within reach through the feature registry
    - rock: below the soil, a block's rock comes from its strata layer, bent by a 2D warp noise (spec 15). Below −100 m the rock is deepslate. Ores by depth and rock type (spec 26). Columns with a detail amplitude of at least 12 m are bare rock.
    - plants: `plantAt` picks one plant per grass column from one hash, in bands (specs 18, 19, 21)
    - `treeSpeciesAt` and `biomeKeyAt` are the accessors tools and tests use
    - per-column data cached, `COLUMN_CACHE_LIMIT` = 2048 columns
  - `trees.ts`: `treeBlocks(seed, ax, ground, az, species)`, pure. Heights come from the species table, inside 8–12 m.
  - `feature.ts`: `FeatureRegistry`, the anchor system that keeps multi-chunk features seamless (spec 30). Trees are its only feature.
  - `calendar.ts`: seasons, day of season, solar declination, day length by latitude (spec 29).
  - `weather.ts`: the pure `WeatherModel` (spec 43).
  - `tick.ts`, `randomTick.ts`, `ecology.ts`, `leafDecay.ts`: scheduled ticks, random ticks, grass spreading, and leaf decay (specs 25, 38, 36, 40).
  - `entity.ts`: the pure entity system (spec 42). Not used by the game yet.
  - `debugMap.ts`: the colouring for `?map=1`.
  - Also: `chunkManager.ts`, `light.ts`, `spawn.ts`, `time.ts`, `editQueue.ts`.
- `src/render`:
  - `mesher.ts`: pure. Face culling, per-vertex AO and lighting, takes 27 neighbour chunks plus 9 column-top arrays. Cube blocks give faces; `shape: 'cross'` blocks (plants) give two diagonal quads.
  - `sky.ts`, `skyMaterial.ts`: the sky dome with sun, moon and stars (spec 33).
  - `weather.ts`: `WeatherRenderer`, particles and lightning (spec 34).
  - Also: `faces.ts`, `tiles.ts`, `atlasPixels.ts` (procedural textures), `renderer.ts`, `chunkMeshes.ts`, `lightMaterial.ts`, `highlight.ts`, `clouds.ts`, `heldBlock.ts`, `itemMeshes.ts`, `blockGeometry.ts`.
- `src/player`:
  - `physics.ts`: AABB sweep in the order Y → X → Z.
  - `player.ts`: walk, sprint, jump, fly, swim. Buoyancy and quadratic drag (spec 16); `submergedFraction`; wading (spec 17); `splashSpeed`.
  - `raycast.ts`: Amanatides–Woo.
  - Also: `interaction.ts`, `inventory.ts` (36 slots, the hotbar is the first 9, spec 24), `breaking.ts` (timed breaking with crack stages), `buildTool.ts` and `volumes.ts` (volume tools and undo).
- `src/items`: `itemEntities.ts`, dropped items: gravity, friction, lifetime, the cap of 256, pick-up (spec 24).
- `src/ui`: HUD, menu, F3 overlay (`debugText.ts`).
- `src/input`, `src/audio`: procedural noise SFX.
- `src/storage`:
  - settings in `localStorage`
  - the world save in IndexedDB (`voxel-game`): one meta record (seed, player, hotbar, block states by name, time of day, game mode, health, hunger, air, dropped items) plus one record per edited chunk. Only chunks edited since the last write are written; `WorldSaver` never runs two writes at once.
  - `main.ts` opens and loads the save before creating the `Game`; without IndexedDB the game runs on a memory store and the menu says so.
- `src/workers`: `WorkerPool`, which implements `ChunkJobs`.
- `src/game.ts` wires everything together, including survival (`updateSurvival`, `die`). `src/debugApi.ts` exposes `window.__game`.

### Key mechanics

- **Pure modules.** `core`, `world`, `player`, the mesher, `storage` and `ui/debugText` must not import three or touch the DOM. They are unit-tested in Node.
- **ChunkManager.**
  - Loads column tops within renderDistance + 2, then chunks; one list sorted by distance from the eye.
  - Meshes the near cylinder (renderDistance horizontally, `VERTICAL_RENDER_DISTANCE` = 4 up and down) plus each column's surface band, once all 26 neighbours and 9 column tops exist.
  - Unloads with hysteresis (meshes beyond +1, blocks beyond +3; surface bands are kept).
  - Time budgets apply on the main thread. With workers, at most 16 jobs are in flight, and a per-chunk version counter drops stale results.
- **Lighting.**
  - Sky light and block light are computed fresh for each mesh from the 3×3×3 chunk region. This is exact because light reaches at most 14 blocks. Sunlight is seeded from the column tops.
  - An edit remeshes its chunk (and any neighbour whose padded volume holds the block) immediately and marks the rest of the 3×3×3 dirty.
- **Day/night.**
  - A shader patch (`onBeforeCompile`) multiplies colour by `max(aLight.sky * uDaylight, aLight.block)`.
  - Every chunk geometry MUST have an `aLight` attribute, or it renders black.
- **Survival.** Fall damage uses `GRAVITY_M_S2` (config) for the impact speed. Drowning costs air, and damage starts when the air runs out. Death drops the inventory and respawns at the spawn point.
- **Conventions.**
  - Y is up.
  - Yaw 0 looks toward −Z, and moving the mouse right decreases yaw.
  - Camera rotation order is `'YXZ'`.
  - Player position is the centre of the feet.
- **URL params.**
  - `?seed=N` also disables saving.
  - `?nosave=1`, `?autostart=1`, `?workers=0`, `?map=1`.
- **Debug API.**
  - Methods: `ready`, `state()`, `teleport`, `look`, `setFlying`, `getBlock`, `setBlock`, `breakTarget`, `placeTarget`, `pickTarget`, `selectSlot`, `setHotbarSlot`, `holdButton` (presses a mouse button, for timed breaking), `save()` (returns a promise), `setTimeOfDay`, `setGameMode`, `setHealth`, `damage`, `setHunger`, `setAir`.
  - `state()` also includes `hotbar`, `inventory`, `areaMeshed` (the 3×3×3 around the feet is meshed), `drawCalls`, the chunk and tick stats, and the survival fields.

### Gotchas

- TS 5.9 needs `Uint8ClampedArray<ArrayBuffer>` for `new ImageData`.
- `toEqual` treats −0 and 0 as different.
- Catch `requestPointerLock()` rejections.
- Create the worker as `new Worker(new URL('./chunkWorker.ts', import.meta.url), { type: 'module' })`.
- `getHeight` is the highest **solid** block, not the top of the water. For the sky-blocking top (water counts), use `columnTops`.
- The surface is not one height per column any more (spec 14), so do not assume the blocks under `getHeight` are all solid.
- A plant is not solid and does not block the sky, so `solid`, `opaque` and `blocksSky` must all be checked for it, not one of them.
- Changing a plant, rock or tree chance in `config.ts` changes every generated world, not only new ones.
- `getHeight(x, z)` takes **block** coordinates, and `heightMeters` takes **meters**. A scan that mixes them looks at the wrong place (this caused a wrong 2.4 km reading during spec 22). Multiply blocks by `BLOCK_SIZE_M` to get meters.
- Tests that need a mountain use `PEAK` in `tests/generator.test.ts`, a rugged point found by a field scan. If the shape changes, find a new point and update `PEAK` rather than loosening the assertion.
- Tests that time the generator or mesher take the fastest of several runs, and the slow ones have explicit timeouts (spec 39 and `tests/spawn.test.ts`). Do not make them tighter to pass.

## Known gaps and backlog

See `docs/ROADMAP.md` for the phase list, and the "Decided (owner approved)" above for choices the owner has already made.
- **Testing.** No real mouse-and-keyboard playtest yet.
- **Mesh time.** 4.1 ms per surface chunk when run alone (target 3 ms, spec 28).
- **Cold column generation.** About 8.4 ms median in Node (last measured before region simulation; not re-measured).
- **Spawn search.** `tests/spawn.test.ts` takes about 6 s for 30 seeds (about 200 ms per seed), so it needs its explicit timeout.
- **Region simulation.** About 162 ms per region on seed 1337 (spec 41). Not re-measured.
- **Biomes.** Spec 49 resolves cell biomes; specs 48/49 add biome flowers, reeds, boulders, fallen logs, lake pads and moss. Dynamic plant ecology remains open.
- **Sky and weather.** No moon phases; stars do not rotate; no wet darkening; no morning valley fog; no seasonal foliage.
- **Living world.** Snow layers, saplings, crops, catch-up on reload and lava are open. Fluid levels and currents exist but are not wired to bodies. Sandbox physics (spec 25) is complete: all six slices, see the phase 5 list above.
- **Entities.** Not used by the game yet. No creatures.
- **Survival.** Hunger does not change; no food, tools, crafting or beds.
- **Edits.** An edit remeshes up to 8 chunks on the main thread at once, about 3 ms each.

## 2026-11-01 — Woodland & Ember artwork (Codex)

Owner requested creation and integration of all existing game textures/assets after approving the Woodland & Ember
sample direction. Version 0.4.0 adds 146 authored 32×32 tiles, 10 connected breaking overlays and 48 creature skin
tiles. Existing terrain, blocks, crops, inventory, held/dropped items, boat and creatures use the pack. Sources and
repacking instructions: `assets/woodland-ember/README.md`. No save or gameplay changes. UI redesign remains separate.

Validation: `npm run check` passes (191 tests, typecheck and production build); benchmark `--assert` passes
(generation mean 1.59 ms, meshing mean 0.42 ms). Chromium smoke passes at `--view 4`, including all seven scene
views, inventory and held/drop rendering, edit latency (0.2–0.4 ms, two frames) and save/reload. Scene runs report
zero chunk failures and the suite reports no browser errors. The default-view run was stopped for software-rendering
cost; these figures are not owner-hardware performance measurements. Screenshots and packed-art contact sheet are
in the ignored `screenshots/` folder. The smoke script now accepts `CHROMIUM_PATH` for system Chromium.

## 2026-11-02 — expanded artwork library (Codex)

Owner asked for all textures from the proposed next-asset list. Version 0.5.0 creates 336 additional named images:
64 trees, 48 creature skins, 48 material variations, 64 effect frames, 64 UI sprites, 16 hands/saplings, 32 future
content assets. Sources, exported PNGs, previews, animations and activation status are in
`assets/woodland-ember/expansion/`. Rebuild with `node scripts/pack-expansion.mjs`; validate PNGs with
`node scripts/validate-expansion.mjs`.

Active: full-colour creature skins on the existing meshes; deterministic shader-level material alternatives;
eight-frame water/lava loops; bare idle hand image. No save/block-state changes. Tile names are kept separate from
pixel data so workers do not bundle the extra artwork. Tree-specific rendering, remaining effect playback, Pixel
Aero UI and future-content gameplay are not implemented by the artwork delivery. See expansion README for details.

Validation for 0.5.0: `npm run check` passes (194 tests, typecheck, production build); the standalone asset validator
passes all 336 PNGs and packed indices; benchmark `--assert` passes (generation mean 1.21 ms, meshing mean 0.29 ms,
mesh hash unchanged from 0.4.0). System Chromium smoke passes at view 4 with all seven scenes, inventory, drops,
edit latency and save/reload, no browser errors or chunk failures. Screenshots remain in ignored `screenshots/`.
These software-rendered checks do not replace the owner's hardware playtest.

## 2026-11-02 — integration, mobs and workshops (Codex, 0.6.0)

Owner requested integration and mobs, then explicitly included trading, forge, signs and frames. Implemented:
- Twenty rendered types: original sixteen with distinct rigs, Dune Stalker, Mire Hollow, Snow Prowler and trader.
  Walking/idle/sleep/attack poses, front-only faces, horns/tusks/antlers, tails/ears/fins, humanoid arms and accessories.
  Single instanced draw, bounded at 32 parts per creature. New monsters obey biome/darkness/peaceful rules.
- Species-specific log, leaf and plank variants and eight saplings; old log/leaves state names preserve their meanings.
  Natural leaves use even variants, placed leaves odd; leaf decay, drops and wood crafting handle all species.
  Low, wet coastal terrain can classify as swamp, with mangroves/willows and Mire Hollows.
- Traveling Traders and craftable/camp trading posts. Atomic exchanges use coins and check inventory space.
- Craftable ember forge: increasing costs, up to three saved upgrades; mining, combat, armour, warmth and wear use them.
- Wall signs and item frames: editing UI, text/item rendering, optional saved metadata, item recovery on replacement,
  breakage or support loss. New UI text fields suppress gameplay hotkeys while typing.
- Nine-slice Pixel Aero theme on the existing responsive CSS UI, plus icons/reticle, upgrade art and hand/glove poses.
  This does not replace the UI with the older proposal's fixed 640×360 canvas.
- Instanced sprite effects for fire, smoke, sparks, splash, lightning and impacts; fluid loops remain active.

Source/rebuild scripts: `pack-expansion.mjs`, `export-runtime-art.mjs`, and `pack-stations.mjs`. The six new station
faces are retained in `assets/woodland-ember/stations-source.png`. Runtime subsets do not bundle artwork in workers.
`mob-gallery.mjs` renders actual rigs; `features-smoke.mjs` exercises new UI exchanges, typing and persistence.
Villages, world-age danger scaling, additional NPC roles and unused lore/dye assets remain future work.

Final validation: `npm run check` passes (202 tests in 30 files, typecheck and production build), including atomic
trade/forge checks, decoration/upgrade persistence, tree species crafting and named chunk round-trip, natural versus
placed leaf decay, rig bounds/poses and biome-specific monster spawning/peaceful safety. Asset validator passes all
336 exported source assets. Benchmark `--assert` passes (generation mean 1.48 ms, meshing mean 0.28 ms).

Regular system-Chromium smoke at view 4 passes every scene, inventory, edit latency and save/reload, with no browser
errors or chunk failures. The separate feature smoke passes two-way trade, forge upgrades, keyboard-entered signs,
framed items, persistent reload and frame-break item recovery (also in creative). The actual model gallery renders
without shader/browser errors. Screenshots are in ignored `screenshots/`. These are software-rendered browser checks;
owner hardware frame rate/balance acceptance remains open. Changes remain local, not deployed.

## 2026-11-02 — core playability / QoL (0.6.1)

Owner chose inventory shortcuts, clearer interactions and easier building. Work is isolated on local
`codex/gameplay-qol`, based on the asset PR commit; it has not been pushed into that PR.

Added capacity-safe Shift-click/Shift+Enter transfers, including chest, furnace and hotbar/backpack routing;
Shift-click output crafts complete batches directly into inventory. Cursor-held items block quick transfers.
Fixed furnace output cursor overflow and prevented output deposits; right-click takes one. Added creative palette
and recipe searches (species-specific saplings are named), hotbar numbers, and reachable-target interaction prompts.

`npm run check` passes: 209 tests, typecheck and production build. New tests cover capacity/remainders, equipment
metadata, container routing, furnace withdrawal and atomic bulk crafting. `scripts/qol-smoke.mjs` exercises the UI
shortcuts/searches, keyboard transfer, bulk craft and a pointer-locked reachable interaction hint in system Chromium.

QoL browser verification completed successfully: creative/recipe searches, mouse and keyboard quick transfers,
upgraded/worn equipment metadata, capacity-safe furnace output, bulk crafting, all nine hotbar numbers and the
reachable forge interaction prompt with real pointer lock. No browser errors. Screenshot: `screenshots/qol-search.png`.

## 2026-11-02 — movement and building flow (0.6.2)

Owner requested further gameplay improvements. Continued the local `codex/gameplay-qol` branch, preserving the
previous QoL work. Added 100 ms of jump grace after leaving a ledge and 120 ms of jump buffering before landing;
buffered taps survive release, without granting another jump in flight. Swimming, flying, boats and ladders clear
land-jump timing. Existing held jumping is retained.

Crouch + right click with a placeable block bypasses chest/door/workshop use and places against the targeted face,
using the existing support, reach and player collision checks. Target prompts reflect this action and the rebound
crouch key. When placing exhausts a block stack, an exact matching backpack stack moves into the selected slot;
other hotbar slots, different species and consumed food remain untouched.

Middle click in survival selects an owned material or swaps a backpack stack into the selected hotbar slot, preserving
the displaced item's wear/upgrades. Missing materials never spawn. Creative picking reuses hotbar matches and keeps
wood species; orientation, leaf placement, lit furnaces and lit beacons resolve to their building material. Escape is
now wired to the existing pause/close-screen action. Focus loss, pointer release and stopping play clear held controls
and pending actions; disconnected gamepad triggers no longer stick.

Added `src/tests/building.test.ts`, jump timing cases in the physics tests and `scripts/building-smoke.mjs` for actual
mouse/keyboard checks. No saved-world format changes. Work is local and has not been pushed or deployed.

Validation: `npm run check` passes all 219 tests in 32 files, typecheck and production build. Benchmark budgets pass
when run alone (generation mean 0.83 ms, mesh mean 0.27 ms; unchanged mesh hash). The first benchmark overlapped the
test suite and was discarded after exceeding the mesh budget; no engine timing code or thresholds were changed.

System-Chromium `building-smoke.mjs` passes real creative/survival middle clicks, equipment-preserving swaps, normal
chest use, Escape closing the chest, crouch placement prompts, held repeat across stack refill, body collision and
focus-loss recovery, with no browser errors. Regular `smoke.mjs --view 4` passes title creation, seven scenes,
inventory/drops/held map and compass, edit latency (0.1–0.5 ms, two frames) and save/reload, with no browser errors or
chunk failures. These software-rendered checks do not replace an owner hardware/balance playtest.

## 2026-11-02 — asset and mob refinement (0.6.3)

Owner asked to revisit assets and mobs and improve them. Reviewed the existing source sheets and actual twenty-mob
gallery. Main issues were small-scale skin noise, repeated pictures of multiple legs on individual cuboids, shared
animal proportions, a trader borrowing monster clothing, and separately rotating feet/hands/accessories.

Created a new authored 8×8 skin atlas with sixty body/face/single-limb skins and four shared cloth/leather/bone/brass
surfaces. Source, exact manifest, individual PNGs and packed data live in `assets/woodland-ember/refinement/`.
`pack-mob-refinement.mjs` performs mechanical export and updates runtime aliases; the original expansion export now
preserves these overrides. Original terrain/item art and the 336-asset library remain intact.

Refined all rigs: bear bulk, rabbit haunches/ears and paired hopping gait, branching antlers, goat beard, fox tail,
dune-stalker shell/stinger, brute ice spikes, framed Warden core with minimum dark-scene brightness, and trader coat,
hat, backpack, leather belt and brass fittings. Model limbs/feet, hands/bow, head details and tails share pivots;
rotations account for actual height-to-width ratios. Feet and limbs sample separate vertical texture intervals, atlas
coordinates clamp by half a texel, and sleep moves a connected folded rig onto the ground. No AI, hitbox, loot,
registry or save-format changes. One creature instanced draw, at most 27 actual parts (32-part cap).

The gallery now supports idle/walk/attack/sleep and front/side/three-quarter inspection, fits full rig bounds and checks
browser/shader errors and draw/part budgets. New tests verify active skin coverage, trader identity, connected foot
joints in all poses, accessory inheritance for every species, resting bounds, instancing and dark-scene core colour.

Validation so far: `npm run check` passes 224 tests in 33 files, typecheck and production build. After the final
fish/crawler head-joint consistency fix, typecheck and the 11 focused rig/workshop tests pass again. Benchmark budgets
pass (generation 0.77 ms mean, mesh 0.27 ms mean, unchanged mesh hash); original 336-asset PNG validation passes.
Gallery inspections pass with twenty species, max 27 parts, one creature draw plus its presentation shadow, and no
browser/shader errors. Work remains local on `codex/gameplay-qol`, alongside the earlier QoL changes; not pushed.

Regular Chromium `smoke.mjs --view 4` completed successfully: title creation, all seven scenes, inventory/drops,
held map/compass, edit latency (0.1–0.4 ms, two frames) and save/reload; no browser errors or chunk failures. Final
source gallery also passes. Screenshots are in ignored `screenshots/`, with the original saved as
`mob-gallery-before.png`. These are software-rendered checks, not owner-hardware frame-rate measurements.

## 2026-11-03 — visual consistency review (0.6.4)

Owner asked for a visual check and corrections. Reviewed existing terrain/forest/river/night/cave captures, the actual
mob models, menus, icons and wall decorations, then exercised the live game at desktop, phone and tablet sizes.
Findings and fixes: `docs/visual-review.md`.

Fixed default-on debug clutter (F3 remains available), menu leakage of the HUD/reticle/map/compass, cramped item art,
GUI-scale/layout overflow, faint reticle, stretched framed items and low-contrast sign text. Added proper component
outlines/cracks for partial and thin blocks. Non-terrain objects previously bypassed fog: mobs, drops, boats,
decorations and effects now share the terrain's live uniforms, horizontal distance and exponential haze curve.
Atmosphere updates precede world-object lighting so both use the same frame. Source texture art, saves, world
registry, creature hitboxes and survival balance are unchanged. Changes remain local on `codex/gameplay-qol`.

Validation: `npm run check` passes 227 tests in 34 files, typecheck and production build. After the final overlay/layout
adjustments, typecheck and production build pass again. Benchmark budgets pass (generation 0.99 ms mean, meshing
0.33 ms mean; unchanged mesh hash). `visual-review.mjs` checks six actual GPU-rendered object types both before and
beyond the fog limit, F3 toggling, normal gameplay and modal overlays, readable icons, plus 336 combinations of seven
screens × three viewport widths × sixteen GUI scales. No browser/shader errors or horizontal overflow. Actual target
shape/breaking-overlay fixtures and production wall-sign/frame captures were visually inspected.

Regular system-Chromium `smoke.mjs --view 4` passes title creation, all seven scenes, inventory, dropped items,
held map/compass during active play, editing (0.1–0.3 ms, two frames) and save/reload, with no chunk failures or browser
errors. The production `decorations-gallery.mjs` also passes. Screenshots and measured layout bounds are in ignored
`screenshots/visual-*`; refreshed regular views are in `screenshots/`. Software-rendered checks do not substitute
for owner hardware performance/balance acceptance. Work has not been pushed.

## 2026-11-04 — texture audit and first core rework batch (0.6.5)

Owner requested a complete list of texture/image/animation work, then explicitly authorised starting the rework
with properly separated textures checked on their 3D models. `docs/texture-asset-audit.md` records all 164 visible
registered types and specific material, item, mob, animation and UI needs. Existing coverage is complete; the work
is mostly better art, missing states and integration, rather than untextured blocks. Milestone 19 tracks the backlog.

Integrated eight independent image-generated masters: stone, dirt, grass top, grass side, sand, gravel, cobblestone
and brick. `assets/woodland-ember/core-rework/` preserves one complete texture per source, explicit face bindings,
36 individual 32×32 exports (eight base tiles plus 28 generated alternatives), exact output index and portable
packed pixels. `pack-core-rework.mjs` mechanically resamples full sources, quantizes and matches declared repeat
edges; no atlas-cell guessing. Runtime overrides apply after earlier variant providers, retaining names/IDs and
the 297-layer array. Remaining terrain, ores, foliage, trees, items and animations stay open.

The owner reported grass appearing green on every side. Grass now has a distinct sod edge over brown soil, dirt
underneath, vegetation-only biome tint and top-aligned side UV cropping for lower slabs. Other slab/stair materials
retain world-unit texture scale. The UV flag uses the previously unused packed vertex bit 31; no save changes.

`core-texture-gallery.mjs` renders 78 actual-game cases: seven cubes, 42 individual faces, ten slab halves,
twelve stair facings and seven 4×4 fields. GPU pixel probes verify green cube/slab edges and soil colours matching
the selected source variation without biome tint. All four gallery captures were visually inspected. File size,
source separation, decoded hashes, runtime overrides, repeat boundaries, alpha, face bindings and slab UV flags
are covered by `check-core-textures.mjs` and `coreRework.test.ts`.

Validation: `npm run check` passes 231 tests in 35 files, typecheck and production build. Gallery checks pass with no
browser/shader errors. Isolated benchmark budgets pass (generation 0.91 ms mean, meshing 0.32 ms mean; unchanged mesh
hash). First production smoke completed all scenes, inventory/held tools and save/reload without browser errors or
chunk failures, but one edit took three frames against a two-frame limit (0.1–0.4 ms main-thread edit work). The
unchanged smoke test passed on repeat: every measured edit completed in two frames (0.2–0.4 ms), with all scenes,
inventory/held tools and save/reload passing again. The initial timing outlier remains recorded rather than changing
the test budget. These software-rendered checks do not replace owner hardware measurements. Work remains local on
`codex/gameplay-qol`; not pushed.

## 2026-11-04 — full base texture rework and all-face grass (0.6.6)

The owner clarified that grass blocks are grass on every face, not grass over soil, and that the eight-material
sample was much too narrow. Corrected grass cube/slab tops, sides and undersides, with identical vegetation
sources/variations. Removed the soil-only tint branch and special slab UV flag introduced by the earlier
misinterpretation. Dirt remains a separate material; gameplay drops and saves are unchanged.

Expanded production across the entire registered base-art surface. `assets/woodland-ember/rework/` has 81 source
images, 213 base tiles and 83 derived exports (296 individual 32×32 PNGs). Alongside the 36 core exports, the live
array uses 332 reworked layers out of 344. The preserved twelve are ten connected breaking stages and two existing
ember-upgrade images. All 164 visible registered block/item types have their declared base face/state art covered.
`coverage.json` records exact names/types; these counts do not imply the remaining animation/UI/mob states are done.

The pass includes every rock/ore type, all fifteen bark/end sets and fourteen leaf/plank sets, cactus, plants,
crop stages, saplings, all twenty tool and twelve armour icons, normal resources/food/containers/navigation/ranged
gear, furniture/workshop faces, signs/frames and six active eight-frame loops (water/lava, furnace, forge, torch,
lantern). Harvested crops use independent icons. Flames are composited into fixed station openings; whole-frame
stone/metal does not flicker. Fluid motion is a coherent periodic phase sequence, not unrelated frame paintings.

Export contracts are explicit: transparent source-cell separation, measured crop rectangles, alpha/repeat axes,
per-file hashes, icon proportions and world UV placement. The packer rejects overlap/non-square material faces;
the carrot sheet was regenerated after a cell overlap, and four leaf panels were replaced after the alpha check
found white painted gaps. Source processing is batched to keep Chromium image memory bounded. Original images
remain in `sources/`, skipped panels are explicit, and generated derived variants are not called new authored art.

Model integration fixes: doors select four continuous vertical segments in every facing/open state, even across
chunk boundaries; beds select oriented pillow/head art; torch/lantern world surfaces fill their partial-box UVs and
use separate padded inventory sprites; item frames display linen backing; upright plant feet align to ground.
No collision, recipe, AI or save-format changes. Runtime array names remain within the 10-bit packed vertex limit.

`core-texture-gallery.mjs` now covers 386 actual mesh/icon/animation cases. GPU probes verify all six faces of the
grass cube and both slab halves; animation renders must change. Unit checks cover source separation, live provider
coverage, alpha, seams, growth scale/ground contact, stable animation surroundings, cross-chunk door segments and
bed-head direction. All source/packed previews, real world spawn and representative model captures were inspected.

Validation: after the final plant ground-alignment adjustment, `npm run check` passes 237 tests in 37 files,
typecheck and production build; the 386-case actual-render gallery passes again. Isolated benchmark passes (generation 0.88 ms mean, mesh
0.29 ms mean, unchanged mesh hash). Production `smoke.mjs --view 4` passes title creation, seven scenes,
inventory/held tools, 0.2–0.4 ms edits in two frames and save/reload without browser errors or chunk failures.
Production decoration review also passes. These software-rendered checks do not measure owner hardware frame rate.

Open art work is now concentrated on mob head/hand/facial states and matching trader portrait, first-person grips
and action poses, tier-preserving ember upgrades, projectile/drop geometry, directional falling fluids/foam, beacon
activation, seasonal/weathered surfaces, UI state integration and illustrations. See updated milestone 19 and the
full `texture-asset-audit.md`; existing creature rigs/sixty refined skins remain active. Work remains local; not pushed.

## 2026-11-04 — restrained texture depth and larger details (0.6.7)

Owner said the replacement materials were flat and too finely detailed, preferred the original defined grass blades,
and explicitly asked not to overdo the relief. Compared original grass pixels, the 0.6.6 replacements, packed
material sheets and real model/world captures. The issue was lost form shading/readability, not the use of 2D art.

Repainted 58 materials: grass top/side, stone/dirt/sand/gravel, twelve further ground/rock surfaces, eight ores,
fourteen plank species, fourteen leaf species, water/lava and two bedding surfaces. Primary forms are larger, with
restrained edge/plane highlights and tucked shadows. Snow/sand/clay, water and fabric stay quieter than rock.
Grass now has independent overhead tufts and upright side blades, with vegetation on every face; undersides use
grass_top. Successful equipment, furniture/frame, bark/end, plant and other existing shading is retained.

Rebuilt affected alternatives/aliases, bed orientations and fluid frames: decoded hashes show 124 changed runtime
exports and 208 retained exports across the active core/world packs. Tile names, 344 layers, 164 visible types,
geometry, saves and renderer lighting remain compatible. World source layout now has 107 images; separate plank
and leaf masters explicitly replace skipped original sheet panels. All 296 world and 36 core output files remain
separated. White/checker matte in four foliage sources was removed with image generation; the alpha test now also
rejects white background pixels left in partially transparent foliage.

Art standard and family review: `docs/texture-depth-review.md`. Exact primary-material list, before/after decoded
hashes and retained exports: `assets/woodland-ember/depth-review/`. `grass-definition.png` compares original,
previous and updated actual 32px pixels; `depth-preview.mjs` and `depth-review.mjs` reproduce the inspection output.
The actual model gallery accepts optional view names for targeted reviews. Before captures are retained in ignored
`screenshots/depth-before-*`; final material/model and normal-world captures were inspected, including day/night.

Validation: `npm run check` passes 237 tests in 37 files, typecheck and production build. All 386 actual-render
gallery cases pass, including six-face grass cube/slab probes and animated material playback. Isolated benchmark
passes (generation 0.77 ms mean, meshing 0.28 ms mean, unchanged mesh hash). Production `smoke.mjs --view 4` passes
title creation, seven scenes, inventory/held tools, edits (0.1–1.4 ms, two frames) and save/reload with no browser
errors or chunk failures. Work remains local on `codex/gameplay-qol`; not pushed.

## 2026-11-05 — resolve PR #69 conflicts with main

Merged main at `82fcac2` into `codex/gameplay-qol`. Preserved the newer movement, camera interpolation, mining,
UI background and cutout-halo fixes alongside the texture/visual rework. Resolved the terrain shader by retaining
smooth water/lava frame blending with per-material animation rates; station/cutout animations keep their discrete
authored frames. GPU midpoint probes verify both behaviors. Retained both task lists: the RPG plan keeps milestone
18, art stays 19, and the completed visual consistency review is now 20.

Validation: 239 tests in 37 files, typecheck and production build pass. All 386 actual-render gallery cases pass,
including fluid blend/station timing probes. Isolated benchmark budgets pass with unchanged mesh hash. Production
smoke passes seven scenes, inventory/held tools, two-frame edits (0.1–0.4 ms) and save/reload with no browser errors
or chunk failures.

## 2026-11-05 — fluid artifacts and menu reinvention (0.6.8)

Owner asked for visual artifacts to be found, especially striped water/lava and the menu interface. Repainted the
water/lava masters and replaced the fixed-border/interior-translation animation with periodic whole-tile warping.
All eight frames have moving, matching opposite edges; terrain retains smooth frame blending and discrete station
animation. Separate PNG exports, decoded hashes, runtime art and fluid previews are refreshed.

Actual joined fields exposed a second issue: double-sided transparent water blended far walls/bottoms through the
surface into a dark inset rectangle. Water now renders the outside boundary above water and the inside boundary
while submerged, in one pass. Immersion follows the visible source/flow/falling height through a calculation shared
with the mesher, rather than changing prematurely at the top of the containing voxel.

The full river capture still showed thin brown stripes: same-fluid culling discarded the whole shared side even
when neighboring surfaces had different heights. Greedy masks now retain the exposed strip, closing river/flow
cracks without drawing submerged shared faces. Tests cover water/lava source, flow, falling and chunk-edge joins.

Rebuilt title/pause around distinct navigation sections with persistent Continue/Resume actions. World creation,
saved worlds, settings and controls have their own views; changing views retains creation drafts. Grouped settings,
world cards and an ink/sage/brass interface replace the old panel treatment. Inventory activities and supplies have
separate panes; recipe cards show ingredients and preparation status, and trades show received items, cost and owned
quantity. Dialogs have close buttons, focus outlines, responsive layouts and reduced-motion treatment. Controller
navigation skips disabled trade offers. Existing equipment, recipes, workshop rules and save data are preserved.

Validation: `npm run check` passes 241 tests in 37 files, typecheck, source/PNG/runtime checks and production build.
The full GPU gallery passes 396 cases, including six-face grass, station/fluid timing, stepped fields and above/below
water against single-boundary references. Browser review passes six fog renderers, modal/HUD behavior, keyboard
section activation, creation-draft persistence and 672 screen/viewport/GUI-scale combinations. Production inventory
and workshop smoke scripts pass recipe preparation/collection, transfers, furnace withdrawal, trading, upgrades,
sign/frame editing and saved reload. Isolated benchmark passes: generation 0.78 ms, meshing 0.34 ms mean. Production
world smoke passes title creation, seven scenes, held navigation tools, two-frame edits (0.2–0.4 ms) and save/reload
without browser errors or chunk failures. Software rendering does not establish player-hardware frame rate.

Inspection report, exact captures and remaining issues: `docs/visual-artifact-review.md`. In particular, coarse
far-terrain triangles are visible at short view distances; direction-aware fluid art/foam, mob head/hand/facial
states, beacon states, held-item actions and authored illustrations remain open. Grass remains green on all six
faces. Changes remain local on `codex/gameplay-qol`.

## 2026-11-05 — verify the reported spaces between fluid blocks (0.6.8 follow-up)

Owner supplied the river capture with exposed brown lines between water levels and requested the issue be checked
for all fluids. Confirmed that the local height-aware shared-face correction closes those openings for both water
and lava. Expanded coverage beyond the initial +X/source examples: every source/flow/falling state pair, all four
side directions, both sides of horizontal chunk borders, intersecting vertical chunk borders and greedy joins over
an entire chunk width. Six new tests cover 2,754 pair configurations plus two full-width joins.

Added an actual GPU coverage fixture with an independent union of filled boxes as the reference. It assembles
flat, river-step, flowing and waterfall fields across X/Y/Z chunk boundaries, then checks four camera directions
for both water and lava (32 views). It also deliberately removes the joining strips to reproduce the original
bug: the negative controls expose 18,752 hole pixels, while corrected meshes have no continuous openings across
811,184 checked pixels. Isolated one/two-pixel differences from independent triangle rasterization are recorded
separately. The ordinary gallery now includes representative assembled fluid captures.

Validation: `npm run check` passes 247 tests in 38 files, typecheck and production build. Fluid gallery and all
32 coverage probes pass. The benchmark passes (generation 0.72 ms and meshing 0.34 ms mean). Production smoke at
view 4 passes title creation, seven scenes, held tools/inventory, two-frame edits (0.1–0.3 ms) and save/reload,
with no browser errors or chunk failures. The production river close-up, `screenshots/river-fluid-seams.png`, was
visually checked and has none of the reported exposed brown cross-river lines. This remains part of the local,
unpushed 0.6.8 work on `codex/gameplay-qol`.

## 2026-11-05 — 0.6.8 pushed and merged into main

Pushed commit [`826ebff`](https://github.com/MeetToast5578/Voxel_game/commit/826ebff19596966b1cdd11035e1d9128ad50b373)
on `codex/fluid-seams-menu`, based on main after PR #69 (`a77b824`). Opened
[PR #70: Fix fluid gaps and rebuild game menus](https://github.com/MeetToast5578/Voxel_game/pull/70).
GitHub confirms it merged into `main` at `47456f5cf2148ce4fb4da8b54adff2d46e66f574` on 2026-11-05.
This supersedes the earlier entries describing the 0.6.8 work as local/unpushed.

The merged batch includes separated water/lava masters and frames, moving seamless animation borders, corrected
water transparency/immersion, closed fluid joins at differing heights and chunk borders, and the title/pause,
inventory, recipe and workshop interface rework. Grass remains vegetation on all six faces.

Validation before push: 247 tests in 38 files, typecheck/build, 396 rendered gallery cases, 32 additional fluid gap
views with a deliberately broken comparison, 672 responsive layouts, inventory/workshop transactions, benchmark
and production world/save smoke all passed. The corrected river close-up is `screenshots/river-fluid-seams.png`;
captures are ignored by Git and can be regenerated with the review/smoke scripts.

Next visual work: coarse distant-terrain triangles at short view distances; direction-aware flowing/falling fluid
art and shore foam; mob head sides/back, hands and facial states; beacon states, held-item actions and authored
illustrations. Full findings: `docs/visual-artifact-review.md`; production backlog: `docs/texture-asset-audit.md` and
milestone 19 in `docs/tasks.md`. No further changes have been made to gameplay or assets in this handoff update.

## 2026-12-23 — visual pass and physics pass (0.13.0 and 0.14.0, Claude)

**State:** both are merged, [PR #76](https://github.com/MeetToast5578/Voxel_game/pull/76) (0.13.0) and
[PR #77](https://github.com/MeetToast5578/Voxel_game/pull/77) (0.14.0, `main` at `24c36dc`). Nothing the owner asked for is
unfinished. What changed for the player is in `CHANGELOG.md`; the physics plan, with what is done and what is
left, is `docs/physics-plan.md`.

**The deploy fails:** `check` and `smoke` pass on `24c36dc`, but `deploy` gets a 404 because GitHub Pages is off for this
repository, so the game is not published there. Only the owner can fix it: Settings → Pages → Source: GitHub Actions, then
re-run the Deploy workflow.

**Where the physics lives** (all tuning numbers are in `src/config.ts`):

| Part | Code | Tests in `src/tests/` |
|------|------|-------|
| Player: swimming, wading, lava, ice, momentum | `src/game/player.ts`, `src/game/physics.ts` | `swimming.test.ts`, `physics.test.ts` |
| Boats | `src/game/boats.ts`, `src/render/boatMesh.ts`; getting in and out in `src/game/play.ts` | `boats.test.ts` |
| Falling sand and gravel | `src/sim/falling.ts`, `fall()` in `src/sim/simulation.ts`, `src/render/dropMeshes.ts` | `falling.test.ts` |
| Creatures, items, arrows, debris | `move()` in `src/creatures/creatures.ts` for creatures | `bodies.test.ts` |

**Checked before the merge:** `npm run check` (361 tests), the benchmark budgets, and sand, boats, ice and lava each played
in headless Chromium without errors.

**Not checked:** how it feels to play (boat steering and sand damage above all), and frame rate on a real graphics card.

**Known limits:** animals do not avoid lava, and empty boats are not solid.

**Waiting on the owner:**
- Should dropped items burn in lava? They are safe now. Burning is realistic, but dying in lava would then destroy the
  player's things.
- Tuning by play. The numbers to try first are listed in `docs/physics-plan.md`.
- The big ones, none chosen: loose ground that slides, buildings and trees that collapse, water with volume.

**Tips for the next session:**
- Run the benchmark on its own; other work at the same time makes it fail.
- In a cloud session, set `CHROMIUM_PATH=/opt/pw-browsers/chromium` for the smoke and playthrough scripts.
- `smoke` can fail on a slow CI runner with "edit latency over budget": it did on `main` at `6e19143` (one edit took 3
  frames instead of 2) and passed on `24c36dc`.
- A release needs the same version in `package.json`, `package-lock.json` (twice) and the top of `CHANGELOG.md`.

## 2026-12-23 — light, life and feel (0.15.0, Claude)

The owner asked to go on with the plan and make the game realistic, fun and polished. What the player sees is in
`CHANGELOG.md`; how the light works is in `docs/visual-review.md`. The two known limits above are gone: animals avoid
lava and fire, and empty boats push and are pushed.

| Part | Code |
|------|------|
| Sun, moon and shadows | `src/render/sunlight.ts`, `src/render/terrainMaterial.ts` |
| Water | `src/render/waterReflection.ts` |
| Turning, looking, avoiding lava | `turn()`, `deadly()` in `src/creatures/creatures.ts`; eyes in `src/render/shapeMobs.ts` |
| Hit-stop, kick, landing, lean, red edge, leaves | `src/main.ts` |

Tests are in `src/tests/polish.test.ts`.

**Not checked:** frame rate on a real graphics card (shadows are the thing to watch; the headless browser draws in
software, where they are slow), and how the hits and landings feel.

**Waiting on the owner:** everything listed in the entry above still holds, GitHub Pages included. The numbers to try for
this pass are `SUN_SHARE`, `SHADOW_RADIUS_M`, `HIT_STOP_S` and `LOW_HEALTH` in `src/config.ts`.

## 2026-12-24 — arenas, trophies, doors and furniture (0.16.0, Claude)

**State:** merged, [PR #81](https://github.com/MeetToast5578/Voxel_game/pull/81) (`main` at `7876e2d`). No work is half done.

The owner asked to go on with the game. This closes the roadmap items that were half done and need no decision: R3.1,
R3.2, R3.4 and R5.5. What the player sees is in `CHANGELOG.md`.

| Part | Code |
|------|------|
| The ring round an altar | `arena`, `holdArena()` and `altarHere()` in `src/game/play.ts`; its flames in `src/main.ts` |
| Zombies and doors | `breach()` in `src/creatures/creatures.ts`; `openDoor` is passed only on a red night |
| Trophies, furniture | `src/engine/blocks.ts` (`wall: true` hangs a block on a wall), art in `src/render/paintedArt.ts` |

Furniture comes in plain planks only; the roadmap's set for each wood is not made.

Tests are in `src/tests/arena.test.ts`. The ring is not saved on its own: the altar's place is saved with the boss.

**Not checked:** how the arena fight feels, and zombies at a door in the browser (tested in code only). The numbers to try
are `ARENA_RADIUS_M` and `DOOR_BREACH_S` in `src/config.ts`.

**Checked before the merge:** `npm run check` (374 tests), the benchmark budgets, smoke, the playthrough, and an arena fight
and a furnished room in headless Chromium. CI was green on the pull request; its run on
`main` after the merge had not finished when this was written.

**The deploy still fails:** the build is fine, but publishing `7876e2d` got the same 404, "Ensure GitHub Pages has been
enabled".

**Known limit:** the flames stand on the ring, so someone at its edge who looks outward sees none, only the message.

**Waiting on the owner:**
- GitHub Pages: Settings → Pages → Source: GitHub Actions, then re-run the Deploy workflow.
- Everything else in the two entries above, and the list "Decisions for the owner" in `docs/roadmap.md`.

**Next without a decision:** R8.5 (controller play), R8.7 (the Guide leads the tutorial), R10.1 (faces on creatures), R10.4
(sky) and R11.1 (split the large files), all in `docs/roadmap.md`.
