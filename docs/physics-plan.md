# Physics plan

Written 2026-12-22 for 0.14.0. The aim: everything with a body obeys the same few rules (gravity, drag, buoyancy, grip,
momentum), in real units, and the player always has a way out. Every number is in `src/config.ts`.

Where realism and play pull apart, play wins: gravity stays at 28 m/s² with a 1.35 m jump, because true gravity feels
floaty with 0.6 m blocks.

## Done in 0.14.0

| Part | Was | Now |
|------|-----|-----|
| Diving | No way down: the crouch key and the view did nothing in water | Crouch sinks, jump rises, and under water you swim where you look |
| Leaving water | A bank could only be climbed with the feet on the bottom | Swimming against a bank pulls you out, up to one block above the water |
| Shallow water | One block of water counted as swimming: no walking, no jump | You wade, slower the deeper it is, and jump |
| Floating | Bobbed for a long time; shot up from below | Settles at the surface; nearly weightless under it |
| Currents | A constant push, almost too strong to swim against | Water carries you at its own speed; you can swim up a river |
| Lava | Fell through it like air | Thick: you float high and move slowly |
| Ladders under water | Did not work | Climb as in air |
| Falling | Any 60 cm of water cancelled all damage | Only water deep enough to slow you does. Air drag up to 50 m/s |
| Jumping | Letting go of the keys stopped you in mid-air | Momentum carries on; keys bend it |
| Ice | Same grip as stone | Slippery |
| Blows | Threw creatures back but never the player | Bites and arrows throw the player back too |
| Creatures | No fall damage; stood inside each other; trapped in water | Falls hurt them, bodies push apart, currents carry them, they climb out of water |
| Dropped items | Fell through water like air | Float or sink by density and drift downstream |
| Arrows | Hit the empty half of a slab's cell; ignored water | Hit the real shape; water stops them in a few metres |
| Block debris | Fell through the floor | Bounces and rests |
| Fire | A saved fire stopped burning for ever after loading | Goes on burning |

Pets, bosses, and creatures that fly, hop or climb take no fall damage.

## Next, in this order

1. **Tune by play (S).** Only the owner can judge feel. The numbers to try first: `SWIM_THRUST_M_S2`, `AIR_ACCEL`,
   `ICE_GRIP`, `PLAYER_KNOCK_M_S`.
2. **Falling sand that speeds up (M).** Sand and gravel fall one cell per tick at a steady 12 m/s. Make them smooth
   moving bodies that accelerate, splash, and hurt what they land on.
   *Done when:* a column falls together, lands as blocks, and survives a save in mid-air.
3. **Boats with weight (M).** Bobbing, turning with momentum, damage on a hard hit, and an empty boat that stays in the
   world. *Done when:* a boat left on a river drifts away and can be boarded again.
4. **Creatures on ice and in lava (S).** They keep full grip on ice and fall through lava as through air.
5. **Items burn in lava (S, decide).** Realistic, but dying in lava would then destroy the player's things.

## Big changes the owner decides

- **Loose ground slides (M).** Sand and gravel piles collapse sideways to a slope. Natural dunes and cave gravel would
  start to move when dug.
- **Buildings and trees can collapse (L).** The old engine had this: unsupported blocks broke off and tumbled. It makes
  building harder, and floating builds in existing worlds would fall.
- **Water with volume (L).** Water that runs out instead of refilling itself. It costs the most speed and changes farms,
  buckets and rivers.

## How it is checked

`src/tests/swimming.test.ts` (player) and `src/tests/bodies.test.ts` (items, arrows, debris, creatures), next to the
older `physics.test.ts`. They cover most of the table; ladders under water and the feel of it all still need a person.
