# Course review and three new courses

Status: all three are in the game. The numbers below are measured in the real physics, with six rivals. No person has raced Estuary Run yet.

## The first three courses

|                | Lap length | Lap, normal | km/h slowest 10% / median / fastest 10% | Longest straight | Flights over 1 s in 3 laps | Ramps |
| -------------- | ---------- | ----------- | --------------------------------------- | ---------------- | -------------------------- | ----- |
| Palm Circuit   | 978 m      | 49 s        | 54 / 82 / 89                            | 180 m            | 15                         | 3     |
| Port Afterdark | 1066 m     | 50 s        | 65 / 81 / 88                            | 60 m             | 3                          | 0     |
| Storm Signal   | 889 m      | 45 s        | 52 / 76 / 89                            | 160 m            | 13                         | 0     |

- They look different but ride alike: 45 to 50 s laps at nearly the same speeds. None is a fast course, and none is about tricks.
- Palm is the best of the three. It has a wave section, a rest, and two linked jumps.
- Port has almost no air. A player who learned to flip on Palm has nowhere to do it. Add one ramp in the west basin, 8 m inside the racing line, so it is a choice. (Done, and Storm has one too.)
- Storm has the best waves, but its long flights start in different places each lap because the swell moves. Keep that. Add a turn board before the west wave train so the big set is announced.

## Two things the prototypes taught us

**Straights do not make a course fast.** The longest straight went from 60 m to 374 m and the median rose from 81 to 89 km/h, but the fastest 10% only moved from 88 to 91. Everyone is already at the engine's limit. A fast course needs something that lifts the limit: slipstream, or water that carries you.

**Slope sets airtime, not height.** Four ramps between 5.4 and 7 m tall, all sloped alike, gave 1.8 to 1.9 s each. Changing the slope gave three clearly different jumps at 90 km/h:

| Ramp, length x height | Air   | What fits                                                      |
| --------------------- | ----- | -------------------------------------------------------------- |
| 24 x 5.1 m            | 1.1 s | A 180 or a clean landing. A flip needs all of it.              |
| 20 x 6.0 m            | 1.7 s | One flip or a 360, with time to level out                      |
| 18 x 7.7 m            | 2.1 s | A flip and a half turn, or a double if you start it at the lip |

## 1. Estuary Run: speed

![Estuary Run](course-maps/estuary.svg)

A river mouth at first light, with a road bridge over the main channel. Long low water, wide bends you can hold flat out, and two currents.

**Built.** The map and the numbers show the finished course.

- 1824 m lap, 74 s for a rival riding alone on normal, 83 s on easy. 82 / 94 / 107 km/h on normal. A race is two laps and takes about two and a half minutes.
- The first layout was one long oval and mostly straight racing. The course now leaves the river after the mouth and winds into a tidal creek: right, a tight left around the tongue of marsh, right again. The marina has a quay, a pontoon and a slipway to thread, left and then right.
- The ebb runs at 4.5 m/s along the outside of the first leg, under the far opening of the bridge. The flood runs at 5.5 m/s from the creek back to the marina.
- One ramp stands in the ebb, off the line rivals ride. The second stands in the flood beside the reed island, the fastest jump on the course.
- One bridge pier stands in the water and splits the channel in two. Both openings count for the gate behind them.
- Every gate reaches from bank to bank, so nobody misses one by riding close to the shore.
- Turn boards stand at every bend where the next gate is out of sight. The one at the creek hairpin shows a U-turn.
- 510 legs of simulated six-rider races without a rider losing more than four seconds, and no falls on any difficulty.
- The first version of the marsh and sky was too realistic next to the other courses. It now has flat colors and lit edges, and the bridge cables glow with the music.

## 2. Spillway: tricks

![Spillway](course-maps/spillway.svg)

A hydro dam at night, sodium lamps on concrete, spray in the light. Three steps down the spillway, each longer than the last.

**Built.** The map and the numbers show the finished course.

- 1390 m lap, 55 s for a rival riding alone on normal, 59 s on easy. In a race, where they draft and keep up with you, about 50 s. 80 / 94 / 96 km/h on normal.
- Ramps one to three give 1.2, 1.7 and 2.1 s, about 90 and 100 m apart. The fourth, on the way back, gives 2.0 s.
- The ramps are 12 m wide in a 46 m channel, so there is flat water on both sides for anyone who wants to skip them.
- The turbine pool boils upward. A rival spends over a second in the air five or six times a lap.
- The last bend changed. A training wall now stands inside it, and everyone rides around. It used to have a sluice gate to dive under, with a jump in front. That jump stood in the checkpoint, across the direction of travel, so riders crashed into it and could only use it after a right-angle turn. If a way under comes back, it has to lie along the riding line, right after the Outflow gate.
- After the first real rides, the layout changed twice: walls and a gate now close the corner that could be cut, and gates stand at both ends of the last bend, because the way home was hard to find. `tests/shortcuts.test.ts` checks every course for the first problem.
- 18 simulated races on all three difficulties ended without a single fall, and the first three riders stay close on Normal and Expert.
- The trick reward is speed on landing, as everywhere. No points and no combo counter.

## 3. Ice Floes: precision

![Ice Floes](course-maps/floes.svg)

A glacier lagoon under an aurora. Three hairpins between flat floes, then open sea with a slow, heavy swell.

**Built.** The map and the numbers show the finished course.

- 1250 m lap, 52 s for a rival riding alone on normal, 57 s on easy. In a race, 49 to 51 s. 77 / 92 / 95 km/h on normal.
- The first hairpin used to face open water, with the third hairpin's board straight ahead, so it read as a plain right turn. A wall of ice now closes that side, and the boards at the hairpins show a U-turn. Signs of other legs are in plain view here, so a sign rises out of the water only for riders on the way to it, and sinks again behind them.
- The floes join at the ends, so no hairpin can be skipped. The Needle gate is 24 m, the narrowest in the game.
- The swell is 62 m between crests, twice as long as anywhere else. It lifts you slowly and hides the next gate in the trough.
- There used to be a ramp where the course leaves the open water. Its lip stood 1.8 m above the sea and the swell there reaches 3.9 m, so it was under water at times. It is gone. The swell itself gives a hop of up to a second there now and then.
- The last bend goes around the home floe, or under a bridge of ice in it. A low jump gives the height for the dive. It saves about 1.5 s and skips a pickup row.
- Every 26 seconds or so a piece of the glacier breaks off. The crack comes 2.5 s before the ice hits the water, then one wave rolls across the hairpins at 15 m/s, up to 2 m high and lower the further it gets.
- No sun or moon. The aurora is the light, and it shows in the water and on the ice.
- 11 simulated races on all three difficulties, with the wave, ended without a single fall.

## What they needed first

Done:

1. Light, scenery, music, pickup rows and the record version of each course sit in one record in `src/game/course-style.ts`. Its map is in `course-layout.ts`.
2. Courses over 1066 m get a route point every 1.11 m, so rivals look the same distance ahead on all of them.
3. The multiplayer packet accepts the pickup counts of the courses that exist.
4. The course picker shows six cards in a row, or two rows of three on a tablet. Phones show them as a strip of small pictures below an open view of the course.
5. Each course sets its own number of laps in `course-style.ts`. Estuary Run has two, the others three.

Each course is done when: six rivals finish a race on every difficulty with no more than one fall between them, a race on it renders in budget on a real phone, and someone who has not seen the map finds every gate on their first lap.

## Track review, December 2026

All six courses were ridden in simulation, six riders at a time. These changes came out of it.

- **Palm:** the outer bend is wider and its checkpoint stands earlier, so the first of the two linked jumps comes after a straight. The row on the long diagonal is split to both sides.
- **Port:** the ramp moved from the west basin to the straight in the south basin. The old spot cost 1.6 s. The new one costs about 0.1 s without a trick. The next gate is 8 m wider.
- **Storm:** the ramp moved from just behind the big waves to the outside of the home sweep. Riding it is about 0.3 s faster than riding past. The Cross-swell reef gate is 56 m wide, the kink before the finish is gone, and the row there moved to the start straight, too far from the grid to stand in front of the first gate. The waterspout churns a turning ring of foam under it and leaves a trail that fades in 9 s.
- **Ice Floes:** the ramp in the big swell is gone. The tipped floe before the tunnel stands 3 m further back, because riders now arrive faster. The camera rises over the ice bridge during the dive instead of flying through it.
- **Estuary Run:** some rivals ride the ebb, and a sixth row closes the gap at the creek mouth.
- **Everywhere:** crates return after 4 s, rivals at the back steer for them, and a clean straight adds up to 8 km/h.

Two things that did not work: crates back after 2.5 s with every rival steering for one spread the field out and cost up to half of the passes, and a build-up that replaced the slipstream instead of adding to it cut passing on Estuary Run by almost half.
