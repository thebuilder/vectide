# Game loop

A design for how a jump, a race, a cup and the next visit feed each other. Nothing here is built yet. Numbers are starting values to tune in play.

## Where the game is today

- **The ride is strong.** Launch, flip, land and dive all work without a reward.
- **The reward skips the decision.** A landed flip starts a boost by itself. Nothing is saved, risked or spent.
- **Nothing carries over.** Only best times, a ghost and settings are stored. A cup is six races that end in a table.
- **Rivals cancel progress.** They hold a set distance to the player. In simulation, 20% more engine power on Normal made Palm 5.0 s faster but widened the gap by only 1.1 s, and Storm 5.1 s against 0.9 s. Any upgrade would be a treadmill until this changes.
- **Jumps are uneven.** Chances to flip on the rivals' line, which skips the trick ramps in Port and Storm:

| Course    | Per lap | Per minute | Longest wait |
| --------- | ------- | ---------- | ------------ |
| Palm      | 4.9     | 7.0        | 18 s         |
| Spillway  | 5.8     | 6.3        | 20 s         |
| Storm     | 3.8     | 5.4        | 36 s         |
| Ice Floes | 3.8     | 4.1        | 45 s         |
| Port      | 1.4     | 1.8        | 48 s         |
| Estuary   | 2.0     | 1.6        | 52 s         |

So flips alone cannot carry the loop on Port and Estuary.

## 1. Core loop

**Launch off the water and land it (action), bank pressure in the tank (reward), burn it when you choose (reinvestment), and reach the next wave faster, for a bigger jump that is harder to land (escalation).**

The primary verb is **land**. It feels good alone because the danger is visible: the rider picks how far to rotate, sees the water coming, and gets a hard answer in under two seconds.

**Test in isolation:** five minutes of free ride with no tank, rivals, crates, times or score. It passes if people keep jumping without being asked. If not, fix the jump before building anything below.

## 2. Session loop

A cup becomes **four races, about 12 minutes** (races take 2 to 3 minutes).

1. **Start:** pick a league, a nozzle and a keel. The next pennant to win is on the screen.
2. **Race, then pit, three times.** The pit is one screen: spend credits, then pick one of two courses.
3. **Final:** the course is known from the start, so the three races before it are preparation.
4. **End:** the table, pennants won, and what they can open. A cup always ends here.

The cup is saved after every race, so one race on the bus is also a session.

## 3. Meta loop

Stored between visits: pennants, owned parts, open leagues, terms, and an unfinished cup.

Parts change what the buttons do and which water is worth riding. None of them raises top speed or grip.

## 4. Economy

| Resource     | Kind              | Faucets                                           | Sinks                                                               | Lost when           |
| ------------ | ----------------- | ------------------------------------------------- | ------------------------------------------------------------------- | ------------------- |
| **Pressure** | Soft, in a race   | Landed flips, drifts, slipstream, clean dives     | A burn, getting up at once after a crash, or credits at the finish  | The race ends       |
| **Credits**  | Soft, in a cup    | Finishing place, full segments left at the finish | Rent a part for this cup, start with a full tank, ride a race again | The cup ends        |
| **Pennants** | Scarce, permanent | First podium with each part in each league        | Parts, leagues, terms                                               | Never. There are 24 |

**Pressure.** The tank holds two segments. A clean flip fills about half of one, a double more than one. The same move twice in a row fills half as much, so a mixed ride beats one repeated trick.

**Credits.** Places pay 4, 3, 2, 2, 2, 2. Each full segment at the finish pays 1. The final pays none, because nothing is left to buy.

| Pit offer                             | Price |
| ------------------------------------- | ----- |
| Rent one of three parts, owned or not | 2     |
| One segment at the next start         | 1     |
| Ride the last race again, once a cup  | 4     |

**Pennants.** A pennant can only be won once, so there is nothing to farm.

| Buy                                 | Price  | Total |
| ----------------------------------- | ------ | ----- |
| Six parts                           | 1 each | 6     |
| Second league                       | 2      | 2     |
| Third league                        | 4      | 4     |
| Six terms, once every part is owned | 2 each | 12    |

I checked every possible order of buying. If each podium can be reached, nobody gets stuck, and all 24 are spent at the end.

## 5. Progression

**Options.** One nozzle and one keel, which makes 16 builds. No new button: USE fires a crate item if you hold one, and otherwise spends a segment through the nozzle.

| Nozzle       | A segment gives you                                     |
| ------------ | ------------------------------------------------------- |
| BURN (owned) | Speed                                                   |
| HOP          | A jump anywhere, just high enough for one flip          |
| SLIDE        | A dash sideways that shoves a rival or dodges a torpedo |
| WASH         | A wave behind you that throws whoever follows           |

| Keel          | Where pressure comes from                             |
| ------------- | ----------------------------------------------------- |
| TRICK (owned) | Flips do not lose value when repeated                 |
| CARVE         | Drifts fill double, flips half                        |
| DEEP          | The leap out of a dive is high enough to flip         |
| DRAFT         | A full slipstream takes pressure from the rider ahead |

**Power.** One step only: the second league comes with a third segment.

| Stage | What the player thinks about                                                              |
| ----- | ----------------------------------------------------------------------------------------- |
| Early | "Do I burn now or keep one for a crash?" One build, open water.                           |
| Mid   | "Which build suits these courses?" Rivals have builds too, and can be read and countered. |
| Late  | "What can I give up and still win?" Terms, knockout, and a third segment to plan with.    |

## 6. Escalation

Each league changes the rules, not the rivals' engines.

| League | New rule                                                                                     |
| ------ | -------------------------------------------------------------------------------------------- |
| First  | Six riders, points over four races                                                           |
| Second | Rivals carry a nozzle and a keel, shown on the grid and in the pit                           |
| Third  | Knockout: the last rider of each race is out. If it is you, ride it again or the cup is over |

**Terms** are handicaps the player switches on in the third league: no crates, one segment, no getting up at once, course picked for you, rivals start ahead, no slipstream. Up to three count at a time, and the best result is kept.

**In a race,** a burn escalates by itself: more speed means longer flights, room for a second turn, and a harder landing.

**In cups, rivals ride their own pace.** They keep a set lap time with small swings instead of following the player. Without this, nothing above matters. Single races keep today's close rivals.

## 7. Choices

| Cycle     | Choice                                               | What it changes                                |
| --------- | ---------------------------------------------------- | ---------------------------------------------- |
| Jump      | One safe turn, or two for much more pressure         | The tank, or a crash                           |
| Straight  | Burn now, or keep a segment in case of a crash       | The next jump, or the next mistake             |
| Crate     | Keep the shield, or fire it to free USE for the tank | Safety or speed                                |
| Last bend | Burn for the place, or finish with a full tank       | Points now, or credits for the pit             |
| Pit       | Rent, fill up, or save for riding one again          | The next race                                  |
| Course    | One of two                                           | Which build pays off, and what the final needs |
| Cup       | Win with a new part, or the one you know             | A new pennant, or a safer podium               |

## 8. Feedback for landing

- **Launch:** engine note rises and water noise drops away within one frame.
- **In the air:** the button and stick already say when a flip fits. Add nothing to the HUD.
- **Clean landing:** short dip, spray to both sides, low thump, a 0.3 s kick forward, and the segment fills on the same frame.
- **Crooked landing:** one-sided spray, a scrape, a small fill. The difference must be clear with the sound off, and with the picture covered.
- **Full segment:** one tone, and the ring around USE closes. It is the only new HUD element.
- **Burn:** field of view, exhaust and sound react within 50 ms.
- **Reduced motion:** no camera kick. Sound, spray and the ring carry it.

## 9. Return hooks

- **An unfinished cup** waits in the pit where you left it.
- **The next pennant** is always named, for example "Podium with HOP in the second league".
- **A rented part** you liked but do not own.
- **Daily cup:** the same courses and pit offers for everyone that day, with your best result kept. No streaks and no reward for logging in.

## Treadmills and dead ends

| Risk                                     | Answer                                                                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Rivals that follow the player            | Own pace in cups. Step 2, before any unlock                                                                          |
| Credits piling up                        | They end with the cup. The last pit says so, and a full start tank is always for sale                                |
| Pennants after the last purchase         | They run out on purpose. After that it is terms, the daily cup and ghosts. This is an end, not a grind               |
| One best build                           | Halved repeats, different courses, and simulated cups with all 16 builds. No build may win more than twice its share |
| Jumps too rare on Port and Estuary       | Drifts and slipstream fill the tank there, and HOP makes its own jump                                                |
| HOP skipping gates or land               | Checked on all six courses before it ships                                                                           |
| WASH too close to the WAKE EMITTER crate | Remove the crate item in cups if players mix them up                                                                 |
| Losing early in a cup                    | Every place pays at least 2, enough to rent a part                                                                   |

**Left out on purpose:** experience points, engine levels, loot boxes, daily streaks, a shop for colors, and a second permanent currency.

## Building it

Each step can be played on its own, and has to pass its check before the next one starts.

| Step                 | Change                                                                        | Passes when                                                                                  |
| -------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 0. Verb test         | Nothing. Five minutes of free ride                                            | People keep jumping without being asked                                                      |
| 1. Tank              | Landings, drifts, tow and dives fill it. USE burns. Solo races only           | Most burns are chosen, not pressed the moment a segment is full. Laps are within 2% of today |
| 2. Own pace          | Cup rivals keep a lap time per league                                         | At least 80% of the time a player gains shows up in the gap                                  |
| 3. Cup and pit       | Four races, credits, course choice, saved after each race                     | A cup takes 10 to 14 minutes and credits are spent                                           |
| 4. Nozzles and keels | HOP and CARVE first, to prove that a part changes how you ride. Then the rest | No build wins more than twice its share in simulated cups                                    |
| 5. Pennants, leagues | Permanent unlocks, rivals with builds, knockout                               | First pennant in the first or second cup                                                     |
| 6. Terms, daily cup  | Handicaps and a cup from the date                                             | The same date gives the same cup                                                             |
| 7. Online            | Tank and parts in the shared physics. Needs a new online version              | Both players see the same burns and hops                                                     |

Until step 7, online races keep today's automatic boost. The riding school gets one lesson for the tank in step 1.

### Data

```ts
// src/game/pressure.ts. Pure and stepped with the physics.
type Source = 'flip' | 'drift' | 'tow' | 'dive';
interface Tank {
  /** Segments, from 0 to size. A burn takes one whole segment. */
  level: number;
  size: 2 | 3;
  /** The same source twice in a row fills half as much. */
  last?: Source;
}

// src/game/parts.ts. A part is a rule, never a multiplier on speed.
type NozzleId = 'burn' | 'hop' | 'slide' | 'wash';
type KeelId = 'trick' | 'carve' | 'deep' | 'draft';
type PartId = NozzleId | KeelId;
interface Build {
  nozzle: NozzleId;
  keel: KeelId;
}

// src/cup.ts. Replaces championship.ts. Everything needed to come back to the pit.
interface Cup {
  /** Decides courses and offers, so a daily cup is only a seed made from the date. */
  seed: number;
  league: 1 | 2 | 3;
  terms: TermId[];
  phase: 'grid' | 'pit' | 'done';
  round: 0 | 1 | 2 | 3;
  courses: string[];
  final: string;
  build: Build;
  rented: PartId[];
  credits: number;
  /** Segments paid for at the next start. */
  prefill: number;
  rerideUsed: boolean;
  riders: { id: number; build: Build; points: number; out: boolean }[];
}

// src/progress.ts. Saved as vectide:progress, checked field by field when read.
interface Progress {
  version: 1;
  /** `${league}:${part}`. Pennants held are this count minus what the purchases cost. */
  won: string[];
  parts: PartId[];
  leagues: 1 | 2 | 3;
  terms: TermId[];
  cup?: Cup;
  daily?: { date: string; place: number; points: number };
}
type TermId = 'no-crates' | 'one-segment' | 'no-rescue' | 'fixed-course' | 'late-start' | 'no-tow';
```

Pennants are worked out from what was won and bought, never stored as a number that can drift. Every change to a cup is a plain function from one `Cup` to the next, so tests can play thousands of cups without a browser.

### Files it touches

- `src/game/aerial.ts`: a landing fills the tank and keeps a 0.3 s kick, instead of a full boost.
- `src/game/physics.ts`: tank and build on `Racer`, and the crash rescue.
- `src/game/pickups.ts`: USE falls through to the nozzle when no item is held.
- `src/game/rival-pace.ts`: a second plan with fixed lap times for cups.
- `src/championship.ts`, `src/results.ts`, `src/main.ts`: the cup, the pit screen and what follows a race.
- `src/pickup-hud.ts`, `src/touch.ts`: the ring around USE.
