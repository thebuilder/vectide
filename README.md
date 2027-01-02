# Vectide

A desktop and mobile water racer built with Three.js, TypeScript, and Vite. Race five AI riders over three laps on six courses, ride a cup across all courses, or ride a one-lap time trial.

## Run

```sh
pnpm install
pnpm dev
```

Open the local address printed by Vite. Enable hardware acceleration in your browser.

The logo comes in as outlines, then a tide rises in the letters and settles, and the cuts through the V calm from waves to straight lines. With reduced motion it is simply there. The title waits for any key, tap or gamepad button. Browsers only allow sound after a press, so music starts there. Mute with the sound button on the main menu or the speaker button elsewhere, and the game stays muted next time. Pick a course, how hard the rivals ride, pickups, and your craft color on the setup screen. Color and rivals are remembered, and an online room starts with the same color if nobody there uses it.

A keyboard rider can switch on AUTO THROTTLE on the setup screen, under CONTROLS or with T while riding: W and S then lean and Space drifts. On phones the throttle is automatic. Slide the stick left and right to steer, up and down to lean. During a stunt the stick either flips or spins, whichever way it is pushed the most, so a crooked thumb does not do both. Hold DRIFT in a bend to slide. It does not brake, because the throttle stays open. Tap STUNT around a jump and the craft flips by itself; push the stick to choose the flip or spin, and hold it for more turns. The button lights up white in a jump with room for a stunt. RESET appears in amber after a missed gate or when you are stuck, and says which. The pause menu has separate volumes for sounds and music.

```sh
pnpm check
pnpm build
```

## Ride

| Control                            | Action                                                   |
| ---------------------------------- | -------------------------------------------------------- |
| W / Up                             | Throttle                                                 |
| A, D / Left, Right                 | Steer                                                    |
| S / Down / Space                   | Drift in a bend with the throttle open, brake without it |
| Shift / C                          | Shift weight back / forward                              |
| T                                  | Auto throttle on or off                                  |
| W / S with AUTO THROTTLE on        | Shift weight forward / back; Space drifts                |
| E                                  | Stunt, before a jump or in the air; then lean or steer   |
| Gamepad RB / STUNT (touch)         | Stunt, before a jump or in the air; then use the stick   |
| DRIFT (touch)                      | Drift in a bend                                          |
| Q / gamepad LB / USE (touch)       | Use the held pickup                                      |
| R                                  | Reset to the last passed checkpoint; resume immediately  |
| Escape                             | Pause or resume                                          |
| Gamepad left stick                 | Steer; pull back to lift the nose                        |
| Gamepad right / left trigger       | Throttle / drift and brake                               |
| Gamepad X (west face button)       | Reset to the last checkpoint                             |
| Gamepad Start / Menu               | Pause or resume                                          |
| Arrows / WASD / D-pad / left stick | Navigate menus                                           |
| Enter / Space / gamepad A          | Select focused control                                   |
| Gamepad B                          | Back or close dialog                                     |

Pass between both buoys at each gate, in order and in the forward direction. Camera-facing amber double chevrons mark the next gate. Its HUD badge follows the gate and stays within the screen edges when the gate is outside the view, with explicit turn-back or turn-left/right guidance. The badge stays clear of mobile controls in both orientations; reduced motion disables its directional animation and the chevron bob. Only the next two gates are shown, with the finish gantry also visible on the final approach. Cutting across the course does not advance checkpoints. Manual reset does not advance a checkpoint, and reset runs cannot set a local best. Best laps are stored locally, separately for each course and mode. The finish has a short musical sting and a gentle three-quarter camera beat before results, which show the gap to your saved best lap. Ride Again restarts immediately. Reduced motion keeps the normal chase view.

## Multiplayer

Choose **Host online** or **Join online** on the title screen. Share the eight-character room
code and let 1–11 friends join. Copy shares a `https://vectide.thebuilder.dk/?join=CODE` invitation that joins the room automatically. Guests can set their name in the lobby. The lobby shows the racers lined up on the water;
everyone can change their name and craft color before starting. The host chooses the course and starts the
race. Everyone loads before the countdown. Rooms close to new racers once loading
starts. Online best laps are stored separately from solo races.

Choose **Free Ride** to practice in a shared lagoon with two ramps and a floating
boundary. It uses the same craft handling as racing, with no checkpoints, laps or
finish line. **Back to Lobby** (Escape, or gamepad B/Start) parks your craft and
restores the room settings. Names and colors stay locked while riding. The host
can change the selected course without moving practice riders; starting the race
loads everyone into a fresh grid and countdown. Floating labels identify other
players, never your own craft.

Keep the host's tab visible. Opening the race menu releases driving controls while
the race continues. A departing guest is marked disconnected. If the host leaves,
hides the tab, or stops sending updates, guests return to the menu with an
explanation. The host can use **Return to lobby** from results or the race menu
to bring everyone back together, preserving the room code, profiles, and settings.
The host can then start another race. There is no host migration or mid-race rejoining. A signaling interruption retries the PeerServer connection while existing
WebRTC racers keep playing; losing the host data connection still ends the room.

The host runs physics and validates checkpoints, collisions and finish times at
120 Hz. Guests batch sequenced controls at 20 Hz, immediately predict their own
craft, then reconcile against snapshots by replaying unacknowledged inputs.
Other racers render from a 100 ms interpolation buffer with at most 100 ms of
extrapolation. Large corrections, including recovery teleports, snap into place.
Snapshots use compact field arrays and four decimal places to stay below PeerJS's
JSON packet limit. Queues are bounded, stale commands are ignored, and stalled
controls brake after 250 ms. The host is trusted; this is private racing with
friends, not a cheat-proof competitive service.

[PeerJS](https://peerjs.com/client/getting-started) loads only when creating or
joining a room. PeerServer Cloud supplies signaling by default; the race simulation
runs in the host browser. A room with twelve racers needs eleven host data connections,
so upload bandwidth, latency and host performance affect play.

Room discovery uses a fixed address prefix so different protocol versions can
reach the join handshake and show a reload message. Bump `VERSION` for incompatible
game changes, but keep `ROOM_PREFIX` unchanged. Updated guests also check the legacy
version-12 address to report its mismatch. A guest still running version 12 must
reload first; its old lookup cannot discover newer hosts.

Deploy over HTTPS. Most players reach each other directly. On mobile data, or on Wi-Fi that
blocks traffic between devices, they need a relay. `api/ice.ts` is a Vercel function that asks
Cloudflare Realtime TURN for credentials that last six hours, and the game fetches them when a
room opens. Set `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` in the Vercel project.
These two are secret, so never give them a `VITE_` name. Open `/api/ice` on the site to check:
`"relay": true` means the relay works. Without the keys, or when Cloudflare does not answer, the
game still tries a direct connection.

To use other services, set these public variables before building:

| Variable               | Purpose                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `VITE_PEER_HOST`       | Custom PeerServer hostname, without a URL scheme                                                                  |
| `VITE_PEER_PORT`       | Custom signaling port, default `443`                                                                              |
| `VITE_PEER_PATH`       | Custom signaling path, default `/`                                                                                |
| `VITE_PEER_SECURE`     | Set to `false` only for local HTTP signaling                                                                      |
| `VITE_ICE_SERVERS_URL` | Endpoint returning `{ "iceServers": [...] }` with STUN servers and temporary TURN credentials. Default `/api/ice` |

Another ICE endpoint must allow the game's origin and return the browser's standard
`RTCIceServer` entries, including `urls` and, for TURN, temporary `username` and `credential`.

Unit tests cover delayed and quantized snapshots, input replay, room authority, timeouts and a
twelve-racer race. The browser suite takes two real pages through a room, a race and back, on a
local PeerServer. These local tests do not verify public PeerServer availability, TURN credentials,
WAN performance, twelve physical devices, or browsers beyond Chromium.

The [web-racing reference](https://github.com/MankyDanky/web-racing/blob/master/frontend/src/modules/multiplayer.js)
uses a host relay and 20 Hz position broadcasts. Vectide uses its own authoritative
input simulation and snapshot interpolation; no reference source was copied.

## Pickups

Race setup and the host lobby have a Pickups toggle, enabled by default. Each course
has five pickup rows. Palm uses five crates per row; the other courses use three, spaced between checkpoints with time to use each item. Rows stay clear of ramp approaches and landings. Distant crates fade in between 100 and 65 meters so later rows do not distract from checkpoints. Collect
one item at a time; a collected crate returns after four seconds. On Palm's long diagonal the row is split, two crates on each side and open water in the middle. Rivals in the rear half of the field steer for a free crate close to their line. On Easy they do not, and on Ice Floes nobody does, because the channels are too narrow. Time trials and
lobby free ride have no items. Best laps with pickups use a separate local record. The course cards show the best lap for the chosen mode and pickups.

Q, gamepad LB or the touch USE button activates the held item. Straight and seeking
torpedoes follow the swell just under the surface and require near-direct hull contact to explode. A direct hit halves the victim's speed, cancels any boost and spins the craft; blast waves push nearby craft but cannot raise their speed. A red marker at the screen edge points to a torpedo on course for you. Rivals aim: they hold an item until a target is in range, or use it after ten seconds. Sea mines toss and grow from
the stern, splash down, then arm. Jet boost gives a short speed increase; wake boost is stronger
and leaves waves behind. Wake emitter builds a wave at the stern that spreads
outward and travels backwards. A shield surrounds the craft for eight seconds. It takes one
torpedo or mine, breaks, and lets wakes and blast waves pass while it lasts. Rivals save theirs
until a torpedo is on its way. Explosions
raise expanding waves. Each crest shoves a craft once while its hull is in water contact;
airborne riders and craft supported by ramps receive no weapon shove. Vertical lift comes
from buoyancy against the displaced water, with no extra launch impulse or height snap.
The same water field drives the ocean mesh, hull buoyancy, camera clearance and spray. The craft are sit-down racers: a V hull with hard chines, a saddle the rider stands over and drops onto in hard landings, and a jet nozzle that turns with the bars. The drawn hull follows the collision outline.

First place receives wake emitters, shields and some mines, never boosts or torpedoes.
The trailing third receives torpedoes and boosts only. Middle positions get a mix.
The host owns collection, random rewards, item use and hits in multiplayer; guests
send only input and receive bounded item snapshots alongside the race state.

## Diving

A dive starts from a jump. Come down from about 1.4 meters or more, push forward in the air and hold it, and the craft goes under for up to 1.7 seconds. A higher fall takes it down faster. Let go to leap out, or pull back on the way up to jump higher. Leaning forward all along does not dive. It keeps the craft level, lowers and shortens jumps, and sharpens a turn. Mines, wakes and shockwaves pass overhead while you are under. A dive costs a little speed, so it is never faster than riding flat on open water. The rules are in `src/game/dive.ts`.

## Floating gates

Every gate buoy, and the finish arch across its two buoys, floats with its own weight: it bobs, sways and drifts on a mooring line, and gives way to craft that pass close or hit it. This is only for show. The gate line that counts stays where it is, so it needs no network traffic. With reduced motion the buoys stay upright. See `src/game/floats.ts`.

## Riding school

LEARN TO RIDE on the main menu teaches eight moves on a calm oval: steering, a drift boost, jumping, a backflip, diving, slipstream, pickups and the start boost. Time slows while a new step is read, and again at the moment a move has to happen. A step repeats until it works, and each one can be skipped. The steps are in `src/game/school.ts` and their wording for keyboard, touch and gamepad is in `src/school-hud.ts`.

## Cup

A cup is one race on each course with the same rivals. Places pay 10, 8, 6, 4, 2 and 1 points, and a tie goes to whoever finished higher in the last race. Leaving partway through ends the cup.

## Time trial ghosts

Every course has three set ghosts to chase: Easy, Fast and Expert, each with its own color. The setup screen picks the next one you have not beaten, or any other you choose. Your fastest clean lap is the fourth: it is stored in the browser, ten poses a second. A ghost is an outline of light that touches nothing and fades when it overlaps your craft. The gap to it appears under the timer at every gate. A reset during the run means it is not saved.

The set ghosts are real laps with the same physics as yours. `pnpm ghosts` rides them again, or `pnpm ghosts storm` for one course, and writes them to `public/ghosts`. Simulated riders try 96 different ways to take a lap: when to slide, how late to flip, which lane. The fastest becomes Expert, and the laps nearest to 5 and 12 percent slower become Fast and Easy. Run it after any change that gives a course a new `records` version in `src/game/course-style.ts`, or the tests fail. The choice of ghost is in `src/ghosts.ts`.

## Courses

- **Palm Circuit**: rolling swells, palm islands, a coastal arch, and a direct return to the checkered finish. A pod of dolphins jumps beside you once a lap, never in the same place twice in a row.
- **Port Afterdark**: choppy water, narrow docks, cranes, and a container carrier. Drones fly over the harbor in formation as a dragon of light. It circles against the race at your own pace, so you meet it at the same places each lap, and a pulse runs down its body on the beat.
- **Storm Signal**: heavy swell, offshore turbines, angular mountains, and a signal platform. A waterspout circles out at sea for two laps and cuts across the course in the last one. Lightning strikes every 7 to 15 seconds, and the thunder follows at the speed of sound.
- **Spillway**: a dam at night, moonlit concrete under sodium lamps. Three jumps, each longer than the last (1.2, 1.7 and 2.1 seconds), run straight at seven falling sheets of water. Behind the turbine hall the water boils and throws you up. A lap is 1390 m.
- **Ice Floes**: a glacier lagoon under an aurora, with no sun or moon. Three hairpins between low floes, each with a U-turn board, then open sea with a big swell, 42 m between crests. It runs the way the riders go, so a crest throws you straight ahead with about 1.5 seconds in the air, enough for a flip. About every 26 seconds a piece of the glacier cracks, falls and sends a wave of up to 2 m across the hairpins. The small loose pieces of ice drift aside when you hit them and rock in your wake, and they never slow you down (`src/game/drift-ice.ts`). A pod of orcas comes up ahead of you once a lap, in another place each time: below the glacier behind the first hairpin, behind the third, or along the pack ice before the fork at the tunnel. The order changes every race. The male leaps on the first lap and every other lap after it (`src/game/orca-pod.ts`). They keep at least 15 m from the riding line, and dive if a craft comes within 12.
- **Estuary Run**: a river mouth at first light, the only course by day. A long run down the river, under a road bridge whose cables glow with the music, over the swell at the river mouth and the breakers on the sandbank, then into a calm, narrow creek with a hairpin between salt marshes. The flood and its bore push you out of it into a fast bend, and behind that a spit of reeds lies across the way home. Jump it, over the bow of a stranded fishing boat and a cloud of egrets, and you are a little quicker, with air for a stunt. Go around its end and you get the crates. Two currents carry you: the ebb out past the bridge and the flood through the creek. Where the ebb runs over a shoal it stands up in waves that hardly move, and the swell on the way home runs with you, so most of the lap has something to jump from. A flock of starlings turns over the water and a lighthouse stands at the mouth. A lap is about 1400 m.

A race opens with a seven second flyover: two views of the course with its name and route, then a move along the grid that ends exactly on the riding camera. Any key, button or tap skips it, and so does a restart. Online everyone sees it on the same clock, so a rider who skips waits on the grid. With reduced motion it is one still picture. The camera moves are in `src/game/flyover.ts`, the name and map in `src/course-intro.ts`. The race clock runs up to zero during the flyover, so nothing in a race happens earlier or later because of it.

Ice Floes has a way under in the last bend: a bridge of ice between two floes that reaches 0.6 m into the water. It is for riders to find, so there are no signs, only a faint glow at the waterline. In front stands a jump that looks like a tipped floe (`src/game/bare-ramp.ts`), because a dive needs the height. Take it, land leaning forward, and you save about a second and a half. The camera rises over the bridge while you are under it. On the surface the bridge is solid, and torpedoes explode against it. The way through skips a pickup row, and rivals always go around. The rules are in `src/game/sluice.ts`, the scenery in `src/game/ice.ts`.

The glacier runs on the race clock alone (`src/game/calving.ts`), so the crack, the fall and the wave are the same for everyone online. The wave is one more pulse on the shared water, which is why it moves craft, buoys and ice the same way. `src/game/aurora.ts` paints the whole sky as a round map, one strip per frame. The sky, the sea and the ice all look their light up in it. The ice is one material in `src/game/ice.ts` that adds melt channels, yearly layers, fractures and snow drifts to a mesh with a broken edge and humps. The waterline of that mesh stays exactly on the collision outline. The clear plates that stand up along the floes come from `src/game/ice-blocks.ts`: the shader follows a ray through each plate from face to face, and the ice takes more red out of it the longer the way is. That idea comes from the ice in [afterimage](https://github.com/thebuilder/afterimage). The plates stay inside the outlines and away from the dive tunnel, so nothing you see is out of step with what you can hit.

A current is a lane of bright turquoise with foam drifting along it. In the middle the ebb runs at 6 m/s and the flood at 5 m/s, and both die away towards the edges. The water pushes everything in it, so a craft gains that much over ground, and a craft going the other way loses it. The ebb starts on the outside of its leg, which makes it a detour that pays back about a second. On Normal about two of the five rivals ride it each lap, on Expert half of them, and they take turns. The jump over the reed spit is shared out the same way. On Easy they stay on the usual line. `src/game/rival-lanes.ts` holds that rule, and the lane itself is part of the map. `src/game/current.ts` is the one place that says how the water moves. The physics reads it directly, and `src/game/current-water.ts` bakes it into the shore texture for the sea shader, so what you see is what pushes you. `src/game/marsh.ts` builds the marsh and its reeds, `src/game/estuary.ts` the bridge, the lighthouse and the starlings.

The course cards show a photo of each course that turns into outlines around the name. On phones they are a strip of small pictures, with the chosen name in large type above, so the course itself stays in view. Both come from the same camera in the game. Run `pnpm pictures` after changing how a course looks, or `pnpm pictures storm` for one course. It starts the game by itself, writes to `public/courses` and saves the finished menu to `artifacts/course-cards-desktop.png` and `-phone.png`. Add `--out=some/folder` to try a shot without replacing anything. A new course needs its own shot in `scripts/course-shots.ts`: where the rider starts, how long they ride, and where the camera looks. Pictures and cards share the 3:2 shape, so the whole shot shows. The same game on the same computer gives the same files, so a changed picture means the course changed.

`src/game/course-style.ts` holds everything else that differs per course: light, scenery, song, laps in a race, pickup rows and the version of its records. `src/game/course-layout.ts` holds the maps.

For two laps the waterspout makes one wide turn out at sea, always moving forward. In the last lap it crosses the course twice, after the west approach and on the way home, timed to be there when you are. Where it crosses changes from race to race, and the map shows it once it comes in. Rivals steer around it, some later than others. A time trial has one lap, so there it stays at sea.

Touch it and it carries you up in a spiral, then throws you back to the course, before your next gate. You get about 3.5 seconds in the air, with flips already armed. Out at sea it waits when you come close, and online everyone sees it in the same place. Under it the sea churns in a turning ring, and a trail of foam shows where it went. `src/game/spout.ts` holds its path and its pull. The dolphins and the dragon never touch the racing water, and rivals ignore them, as they do Spillway's falls. With reduced motion there are no lightning flashes, and the dragon and the waterspout hold their shape.

Palm has five named checkpoints, including the finish, and Storm has six. Spillway, Ice Floes and Estuary Run have seven. On Spillway one stands at each end of the last bend, so the way home is always marked. Port has seven too, with inner-basin and southwest-basin gates that prevent the broad diagonal shortcuts. They guard route choices instead of dividing every straight into equal sections. Islands, reefs and breakwaters block the main cuts, while gate angles follow the water route, with Port’s basin gates facing the incoming leg. Ranking and AI recovery account for the longer sections. Storm's start line faces its first checkpoint across an open launch straight. Palm sweeps toward a reef-entry gate before meeting the main wave train, then settles on calm water before passing the exit gate. Its nearby headlands leave room to line up for the waves. It has a pair of linked optional ramps plus a smaller opening ramp, and turns directly toward the finish after the jump straight. Port has one ramp inside the west basin bend, 7 m off the racing line, and its dock passages lead into a direct final approach. Storm runs counterclockwise, with a west wave train, an open-water weave, and broad sweeps through the east-channel swell. Its one ramp stands inside the home sweep, 10 m off the racing line. Both ramps give about 1.8 seconds, enough for a flip. Taking one costs up to a second or so, and rivals ride past them. Its western reef and shore leave open checkpoint approaches, the weave checkpoint sits before the turn, and the signal platform sits farther offshore. Each buoy follows its own local wave height. Eight-meter masts, bright pink/cyan pennants and larger overhead arrows keep the next opening readable above the swell. Palm's early bends have wider gates and shore clearance for weapon knockback; the eastern channel puts a sustained wave train across the racing line. A three-lap race lasts about two to two and a half minutes, or three on Spillway, Ice Floes and Estuary Run. Rivals pace themselves by you (`src/game/rival-pace.ts`). Each has a place to hold in the race and a limit on how hard it may try, so a fast rider has company and a slow one is not left behind. On Normal the two quickest trade places close behind you, and the rest spread out. On Expert they fight for the lead and never ease off completely. On Easy everyone falls back sooner. Player handling is the same on every setting. Flat-water cruising speed is approximately 95 km/h.

After finishing, AI keeps the craft riding while results appear with a brief headline scramble and panel sweep. Reduced motion uses a fade. The board lists every racer by position and adds their recorded time as they finish; disconnected racers appear last. Finishers cannot collide with racers still competing.

## Water and handling

`src/game/water.ts` owns three directional wave components and a four-meter world-space grid. Localized sheltered bays and directional swell zones modify the shared water field. The water vertex shader uses those same components and zones. The CPU interpolates the same mesh triangles rather than sampling a different smooth surface.

`src/game/physics.ts` advances at 120 fixed steps per second. Four hull contact points apply buoyancy and damping relative to the moving surface. Their force differences drive pitch and roll. Thrust, quadratic drag, lateral resistance, and steering depend on water contact. The hull starts at its resting waterline and rises by up to 12 cm as it planes. Contact shading and broken foam follow the local water height along each side. Full throttle reaches 82 km/h in two seconds on flat water and 95 percent of cruising speed in just over three. Powered turns add lateral grip so the craft follows the bow. Lifting or braking releases that grip for slides. Brief throttle releases preserve momentum; braking still slows the craft firmly, and prolonged coasting settles to a stop. Water-entry losses use impact speed relative to the moving wave face and hull alignment. Following a descending face adds bounded drive while in contact; airborne throttle adds no speed. Engine pitch and volume respond to loss of water contact. The rendered wave slopes also apply a gentle downhill horizontal force and yaw influence while the hull is in the water; cross-swells require small steering corrections. Closed wedge ramps extend their slope four meters below the surface and use rigid deck contact, hold the keel above their surface, and supply slope-based takeoff velocity. Ramp contact does not emit water spray. Swept side and rear wall collisions bounce riders away below deck height, while airborne riders can clear those faces. Airborne craft follow gravity without engine thrust.

`src/game/course-loader.ts` keeps every course that has been built and prepares the others in the menu, a few milliseconds per frame. It compiles their shaders and sends their geometry to the GPU, so choosing a course only swaps the scenery and draws it in as lines. Pressing START before a course is ready builds it on the spot.

`src/game/slipstream.ts` gives a craft within 24 m of a rival, and inside that rival's wake, a tow that removes up to 26 percent of its drag. Top speed rises from 95 to 111 km/h. The tow builds in 0.8 s and fades over 1.1 s, which is what makes a pass possible, and it does not add to a boost. It is measured against the average of the two headings, so it holds through bends. Rivals get it as well, and experts steer for it. Online, the host computes it.

`src/game/glide.ts` rewards a clean straight. After four seconds at full throttle, top speed has risen from 95 to 103 km/h. Small corrections slow the gain, a real bend or the brake takes it away within a second and a half, and a jump keeps it. It adds to a slipstream, so a rider in a wake still gets past, but not to a boost.

`src/game/launch.ts` times the start. Opening the throttle between 0.4 s before GO and 0.3 s after earns 0.6 to 1.6 s of boost, with full marks inside a tenth of a second. A perfect start is worth about 16 m. Only the first press in the last second counts. Each online rider's start is timed on their own machine and sent to the host once.

Above 7 m/s of upward speed, the ramp lip progressively softens the launch so boosted riders can still link the Palm jumps. On ordinary jumps the bow follows the climb and levels for landing. Pull back for a longer arc, lean forward for a lower, shorter one, or bank to prepare a turn. Release before splashdown to level out. A fast, flat landing absorbs part of the downward speed and carries more forward momentum. The impact calculation accounts for pitch and bank relative to the local wave face.

This is an arcade model inspired by Wave Race's feel, not a reconstruction of Nintendo's source or a full fluid solver. The tuning keeps turns responsive while making rough water, landings, and loss of contact affect control.

Racers use equal-mass contact impulses and positional separation. Scenery collision volumes match the broad footprint of the visible objects. AI riders use the same hull simulation, brake into turns, and avoid nearby riders. Only Nova and Echo receive catch-up assistance when behind: up to 12 percent additional engine power. There is no position jump associated with catch-up. A stuck opponent can use the same immediate recovery mechanism.

## Rendering

The world, riders, and jet skis are procedural geometry. Static scenery is batched by material. The detailed water grid follows the rider in whole grid cells; a distant water plane fills the horizon. Two scales of wind ripples bend the sky and sun reflections across the moving wave slopes. The finer ripples fade at a distance to reduce shimmer. A third, finer scale appears close to the camera. Foam drifts in loose patches that hold together as a web of bubbles and thin to threads at the edges, and low sun shines through the tops of waves between it and the camera. These lighting effects leave hull contact unchanged. Each hull carries its rider’s team colors and number on both sides. A ribbed saddle, swept tail lights and metal pump rings define the stern. Animated chevrons follow the ramp decks. Instanced water droplets spray from the hull, fan out during turns, and burst on landings before settling into foam. Bloom, faceted lighting, wire edges, and a striped sun establish the visual style without downloaded textures or model services.

The rider has articulated knees and elbows, a numbered racing vest, a striped full-face helmet with a tinted visor, gloves, and boots. Suit panels are batched per joint so they move with the limbs. Hull acceleration and landing impacts drive leg compression; steering moves the hips and torso into the turn. Shift explicitly shifts the hips back and leans the torso rearward while keeping limb contacts attached. The torso counteracts hull pitch to keep the stance upright. Contact constraints keep the torso within limb reach before two-bone inverse kinematics places each joint. Stable bone frames prevent shin guards from twisting when a leg crosses vertical. Hands follow the steering grips. The boots pivot on the balls of the feet, lifting the heels under compression. The shin tracks the moving ankle. Deep wet carves extend the inside foot toward the water, while rider loading changes hull balance. Hard landings can bury the hull before buoyancy recovers it.

Press E or gamepad RB for a stunt. The press counts up to 0.6 seconds before takeoff or in the air, and it does not matter when it is let go. Without a direction the craft does one backflip by itself, and only when the flight is long enough for it. The game looks ahead along the waves to know that. With a direction the stunt is yours, whether the direction or the button comes first: W/S, Shift/C or vertical stick movement flips, A/D or horizontal stick movement spins, and the craft turns at 8.5 radians per second while you hold it. Let go and the turn stops within a tenth of a second, wherever that is. Only within 23 degrees of level does the craft settle by itself. A push the other way corrects a turn that went too far. A touch that ends before the craft has really turned does not count as a direction, so tapping the button while steering still gives the simple backflip. With less than 0.87 seconds of flight even perfect timing would not bring a turn round, so a direction gives a whip, a swing out and back, without a boost. With less than 0.48 seconds left the button does nothing. Without a stunt loaded, steering bends the flight path by up to 0.3 radians per second, about a quarter of what water allows, and leaning forward brings the craft down sooner. Hops shorter than 0.2 seconds are left alone, and rivals only use a fifth of it. W stays throttle in the air until you press it anew. If the tail brushes a crest right after takeoff, the press still counts. Holding visibly crouches the rider. The landing is graded by how far the hull is from level, or from the slope of the wave if that is closer. A flip counts its pitch and a spin its heading: within 15 degrees is perfect and pays the full boost, within 35 is clean and pays half, within 60 is sloppy, pays nothing and costs speed, and anything further throws the rider off. A spin that comes down backwards skids. The rotated hull supplies the contact samples during a stunt. Inverted or steep, hard entries throw the rider off; the rider falls, swims back beside the craft, and climbs aboard. A perfect landing starts an engine boost of 1.6x power: 0.8 seconds for one turn, 2 for two, up to 3. A stunt the craft did by itself pays a third. If a pickup boost of equal or greater power is running, half the stunt time is added to it. On Normal and Expert, rivals backflip off some ramps. Checkpoints cannot advance while detached. Ordinary jumps remain forgiving. A forward-lean entry briefly pierces the water with less impact damping; drag slows the submerged craft and full buoyancy returns it to the surface. Flat-water leaning cannot sustain a dive.

Holding the brake in a bend slides the stern out. With the throttle open it never slows the craft much: on a straight it costs about 8 km/h and nothing happens until you steer. Without throttle it brakes. An automatic throttle stays open, so there the button only drifts, and a simulated rider who never brakes gets around every course. During the countdown it holds the craft back, and letting go right on GO is the perfect start. The slide carries its speed through the corner, turns tighter than steering and builds up a boost in three steps: after 0.4, 0.85 and 1.4 seconds the jet and the outer spray turn blue, amber and pink. Letting go of the brake fires 0.4, 0.7 or 1.05 seconds of 1.6x power. Only real sideways speed counts, and changing direction or crashing loses the charge. In a right-angle bend it gains next to nothing, in a hairpin about half a second, and weaving down a straight is slower than riding it. With an automatic throttle the engine keeps running through a slide. `src/game/drift.ts` has the numbers. Rivals do not drift.

Glancing contact with docks, rocks, ramps and other craft turns the bow along the surface, so holding the throttle leads out of a wall instead of into it.

The scene renders with 4x multisampling at up to the device's pixel ratio. If the frame rate stays under 48 for three seconds, multisampling is turned off. If that is not enough, resolution drops in 20 percent steps to a floor of 0.75. Both stay that way for the visit. Above about 90 km/h the screen edges blur slightly; reduced motion turns off this blur, camera shake and Storm's rain. A pixel that fails to compute is dropped before the bloom, which would otherwise spread it into a black shape. Airborne craft cast a shadow on the water.

The chase camera moves closer and widens its field of view with speed, keeping the rider framed as more nearby water passes through view. On longer jumps the camera rises and pulls back slightly to show the landing. Reduced motion keeps the lens and distance fixed. Local races interpolate craft position, orientation and rider load between the two latest 120 Hz physics steps. The camera, water and contact effects use that same presentation time, so uneven display timing does not repeat a pose and then jump ahead. Pausing holds the presentation state and resets discard its history. The game pauses when focus is lost or the page is hidden. The course menu shows a single floating craft with course markers hidden. Its rider waves when the title is left, shifts their weight, looks around, shakes out a hand, wipes the visor and blips the throttle (`src/game/idle.ts`). Every so often dolphins or two riders out for a run cross the view, and the waiting rider follows them with the head (`src/game/passersby.ts`). Dolphins only pass where they live. The camera drifts slowly. Multiplayer lobbies show the joined racers lined up on the water, facing you under the sunset. A new racer rides in from behind while the others look round. `lobbyCamera` in `src/multiplayer/lobby.ts` finds the part of the screen that the panels leave free and fits the whole room into it. Reduced motion keeps the riders and the camera still and sends nobody past. Palm beaches rise through sand, clusters of rocks and broad-leaf plants into a canopy of palms. The trees follow the shoreline with roots placed on the terrain. On Storm, stepped cliffs and boulders surround the turbine bases. A shared shoreline distance field tapers the rendered waves and buoyancy near land; the same field knows docks from beaches. On beaches the crests bend, arrive in sets, break along separate stretches and end in a wash that runs up the sand and slides back. Along dock walls the water slops in place and collects loose foam. Offshore swell remains unchanged. Sparse island clusters and varied tower silhouettes break up repeated scenery. On Palm, a three-dolphin pod joins you once per lap and then dives away. It swims with you and not with a rival, and if you saw fewer than three jumps it tries again at the next stretch. It waits in one of three stretches of the course, a different one each lap, in a new order every race. Sides, distance, rhythm, height and twists change each time, and some cross under your bow after the first jump. `wildlife` in `src/game/course-style.ts` sets the stretches. Storm has a distant cargo boat cruising beyond the offshore ridge with navigation lights and a small wake. The menu and HUD are semantic HTML over the WebGL canvas.

## Verification

Unit and integration tests cover wave/mesh agreement, buoyancy stability in all sea states, airborne thrust, ramp takeoff and landing, directional gate admission, racer impulses, recovery, bounded catch-up, scenery clearance, and complete six-rider races on all courses without recovery.

Rider tests cover wave and landing reactions, mirrored turn lean, frame-rate consistency, extreme contact reach, stable shin orientation, and upright posture.

`pnpm test` runs them in under a minute. Anything that can be checked without a browser belongs there. The browser suite is for the rest: every course drawing without errors, the menus, keyboard, gamepad and touch, a finished cup round, the recorded sounds, the sea on the graphics card against the sea in the physics, and two players online. It takes about a minute and starts its own servers:

```sh
pnpm test:browser
```

`e2e/game.ts` rides on a clock the test holds, so nothing depends on how fast the machine is, and only draws a frame when a test takes a picture. Menus, sound and online play run in real time. On macOS, `PLAYWRIGHT_GPU=metal` uses the real graphics card. No test measures the frame rate, because that only means something on a player's own device.

Browser captures are in `artifacts/`. Physical phones, hardware gamepad feel, speaker/headphone balance and separate-network multiplayer still need hands-on verification.

## Sound and music

Before the First Credit loops on the title screen when sound is enabled. Starting a race switches to its fixed course song; returning to the title screen restores its theme. Sapphire Wake loops on Palm Circuit, Neon Slipway on Port Afterdark, Gale Warning on Storm Signal, Head of Water on Spillway, Blue Lead on Ice Floes, and Undertow on Estuary Run. Start Race enables audio when starting a race, and SOUND toggles music plus engine effects, with a speaker icon on mobile. A quiet low motor rumble and water rush follow speed, throttle, water contact and boost. Collecting an item plays a rising cue; torpedoes, mines, boosts and wake emitters have distinct activation sounds. These cues follow confirmed inventory changes for solo and multiplayer racers. A cyan energy plume extends from the stern nozzle under throttle, grows with speed and boost, and fades when coasting or braking. Pause freezes playback. A dedicated music analyser extracts bass, mid, and treble energy with adaptive peaks and smooth decay: nearby course lights, sun scale, bloom, wave-crest highlights and reflections respond without changing collision geometry or wave physics. The ocean keeps a steady base color. A gently filtered music signal adds a small response to existing surface glints and breaking foam, while the hull wake picks up subtle color changes. Three luminous traces wrap behind the skyline. A slow swell keeps their shape moving in silence. The live waveform, bass attacks and frequency bands modulate them during playback. Reduced motion leaves the traces still. Music never changes handling or checkpoint timing. Pause and mute clear the surface accents and let the wake fade; reduced-motion preferences disable the additional visual modulation. Music files load on demand.

Visual references: [Afterglow](https://afterglow.thebuilder.dk/), [Vector Wars](https://github.com/thebuilder/vector-wars), [thebuilder.dk](https://github.com/thebuilder/thebuilder-dk). Gameplay reference: [MoeGamer's Wave Race 64 review](https://moegamer.net/2018/02/09/n64-essentials-wave-race-64/).

The approved promotional artwork is served at `public/og.png`. Its dark teal water, burgundy Palm sky and orange sun guide the in-game palette. Narrow highlights keep riders separate from the water. Twin foam crests spread around a narrow pump trail on the same displaced surface used by physics. Droplets follow ballistic arcs, with finer mist spreading on the outside of a carve. Foam fades after takeoff without bridging the airborne path, clears after teleports and recovery, uses one draw call and has a fixed twelve-rider capacity. On landing, the closing speed against the moving water drives a pair of spray fans along the hull, a short slap and wash of water, and the rider’s crouch. The rider bends at the knees and waist, then rises as the hull settles. Reduced motion suppresses the brief camera dip.

## Web Analytics

Vercel Web Analytics initializes once from the app entry point. Enable Web Analytics for the Vercel project, then deploy this change to collect page views. Local Vite development uses the SDK's development mode.

[Pageflock](https://github.com/thebuilder/pageflock) counts visits as well, for the site `vectide-thebuilder-dk`. `src/analytics.ts` starts it and removes the room code from invitation links before anything is sent. It sends nothing on localhost or in automated browsers. The game is a single page without a 404 page of its own, so missing pages are not reported.

## Sounds

The effects in `public/sounds` were generated with ElevenLabs, then trimmed, leveled and made to loop. They load after the first press. Until one has loaded, or if it fails, its synthesized version plays. The pickup chime is always synthesized. `e2e/sound.spec.ts` keeps the recordings within the levels the synthesized mix had.

| File          | ElevenLabs generation  |
| ------------- | ---------------------- |
| `engine.mp3`  | `BbzHA6Q4AzDiTDZBiMe0` |
| `wash.mp3`    | `HKvlHyi09FnyhYrcyaLd` |
| `storm.mp3`   | `TKFUuVrej923mEuzAcGf` |
| `blast.mp3`   | `5sxK45ojoORGAmpeIzzI` |
| `landing.mp3` | `POderK7OGvvGKYOm5DBv` |
| `torpedo.mp3` | `3mychrSEQqc0gZrBlxZn` |
| `mine.mp3`    | `XhJt6L0Um81vVAsThAzh` |
| `boost.mp3`   | `I57tYEGJXCN8hCn5wqwN` |
| `thrust.mp3`  | `n2AKdzTnSxyOVVKInrLS` |
| `surface.mp3` | `CUIGgrSarISuZ0EreZGF` |
| `wave.mp3`    | `76xE7Yvk83630IyMmiR8` |
| `dolphin.mp3` | `kmDwOruDOcjoGWdAdgpy` |
| `knock.mp3`   | `eBVCNsuJJq8BL9PGxBf7` |
| `thunder.mp3` | `YeZYnnB2Cilr8wi2tEDC` |
| `calving.mp3` | `n5CMy23udSLL3OuuFdLU` |

Menu buttons have synthesized square wave blips: up for yes, down for back, and a run of notes for the buttons that start something. `data-press` on the button picks which.

Four of the songs in `public/music` were made there as well: `gale-warning.mp3` for Storm Signal (`8hwlm7nzINvdOiSsLXnc`, cut on the bar so the drums come in just after GO), `blue-lead.mp3` for Ice Floes (`YWhMmLhzqi1Nfa4nnu92`), `head-of-water.mp3` for Spillway (`AW6bIOp9O37I5U3GzeUF`) and `undertow.mp3` for Estuary Run (`1hI6N62qJpio3vn4wdjp`).

## Home screen

`public/manifest.webmanifest` lets a phone add the game to its home screen, where it opens full screen with its own icon. `pnpm icons` draws the favicon and every icon size from `scripts/app-icons.mjs`. There is no service worker, so it still needs a connection.

## Interface

The pickers, switches and volume sliders use [UI SDK](https://ui-sdk.dev) web components (`src/choice.ts`, `src/volume-slider.ts`), which give each group one Tab stop and radio or switch semantics. The styling is our own. It is a beta, so the version is pinned. Dialogs are native elements: the UI SDK dialog would add 41 KB gzipped without a visible difference.

## Next courses

`tasks/course-plans.md` reviews the first three courses, describes the three newer ones, with maps to scale and numbers from simulated races. `tests/shortcuts.test.ts` measures the shortest way through the gates of every course, so a new layout cannot be cut.
