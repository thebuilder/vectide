import { courseStyle } from './course-style';
import { PHYSICS_STEP, RacerPresentation } from './racer-presentation';
import { CameraShake, RideCamera } from './ride-camera';
import { AdaptiveResolution } from './resolution';
import { SpeedPass } from './speed-pass';
import { auroraPainter } from './aurora';
import { Rain } from './rain';
import { incomingThreat, type Threat } from './threat';
import { Wake } from './wake';
import { PickupVisuals } from './pickup-visuals';
import { Pickups } from './pickups';
import { aiUsesItem } from './ai-items';
import { NetworkRace } from '../multiplayer/race';
import { createLobbyRacers, lobbyCamera, type Rect } from '../multiplayer/lobby';
import { IdleRider, type Gesture } from './idle';
import { Passersby } from './passersby';
import { NEUTRAL, type Member } from '../multiplayer/protocol';
import { fieldColor } from './colors';
import { cancelTrickSetup, flightTime, STUNT_ROOM } from './aerial';
import { StuntStick } from './stunt-stick';
import { driftStep } from './drift';
import * as T from 'three';
import { ScanIntro } from './intro';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { missedGate } from './off-course';
import { checkpointDistance, nearestPoint, TRACKS, type Track } from './tracks';
import {
  aiInput,
  advanceFinishLap,
  clamp,
  collideRacers,
  createRacer,
  floatAt,
  racePosition,
  restingHeight,
  recoverRacer,
  stepRacer,
  updateProgress,
  type Difficulty,
  type Input,
  type Racer,
  secondsBehind,
  angle,
} from './physics';
import { CourseLoader } from './course-loader';
import type { World } from './visuals';
import { VoxelSpray } from './spray';
import { rivalDrive, rivalEffort } from './rival-pace';
import { launch, LaunchTimer, rivalLaunch } from './launch';
import { stepTows } from './slipstream';
import { overSluice } from './sluice';
import { Spout } from './spout';
import { AirStream } from './air-stream';
import { Shields } from './shields';
import { guardBloom } from './finite';
import { School, SCHOOL } from './school';
import { FLYOVER, STILL, flyoverPose } from './flyover';
import { GhostCraft, GhostRecorder, type Ghost } from './ghost';
import { createJet, animateJet, inspectJet } from './jets';
import { dark } from './geometry';
import { waterHeight, type WaterProfile } from './water';
import { RaceAudio } from './audio';
import { ItemSoundEvents } from './item-sound-events';

const EXPOSURE = 1.05;
/** How long a course takes to draw itself in on the menu. */
const SWITCH_SECONDS = 2;
export type Mode = 'race' | 'trial' | 'school';
/** Low sun from the side of the course. */
const KEY_LIGHT = '#ffad86';
export type State =
  'menu' | 'lobby' | 'freeride' | 'flyover' | 'countdown' | 'racing' | 'paused' | 'finished';
export interface Snapshot {
  state: State;
  track: Track;
  mode: Mode;
  time: number;
  countdown: number;
  player: Racer;
  racers: Racer[];
  position: number;
  speed: number;
  missed: boolean;
  fps: number;
  /** Seconds behind the ghost at the last gate, shown for a moment. */
  gap?: number;
  ghost?: Racer;
}
export class Engine {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(62, 1, 0.1, 6000);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private world: World;
  private jets: T.Group[] = [];
  private rideCamera = new RideCamera();
  private shake = new CameraShake();
  private speedPass = new SpeedPass();
  private rain = new Rain();
  private airStream = new AirStream();
  private shields = new Shields();
  /** The lap to ride against in a time trial. Set it before `start`. */
  ghost?: Ghost;
  ghostColor?: string;
  recorder?: GhostRecorder;
  private ghostCraft?: GhostCraft;
  private gap = { seconds: 0, until: 0 };
  /** The riding school, while one is running. It can slow time down. */
  school?: School;
  private slow = 1;
  private resolution = new AdaptiveResolution(Math.min(devicePixelRatio, 1.5));
  private threatClock = 0;
  private struck = 0;
  private knockClock = 0;
  private landings = 0;
  private launched = false;
  private lifted = false;
  /** The way the chase camera looks. It follows the craft, except while the waterspout turns it. */
  private viewYaw = 0;
  private crash = 0;
  /** The torpedo currently heading for the local rider, if any. */
  threat?: Threat;
  private presentation = new RacerPresentation();
  private wake = new Wake();
  private spray = new VoxelSpray();
  private passersby = new Passersby();
  private idlers = new Map<number, IdleRider>();
  /** Who has just joined the lobby, and when. They ride in from behind. */
  private arrivals = new Map<number, number>();
  private pickupVisuals = new PickupVisuals();
  private cameraAnchor = new T.Vector3();
  private guideTarget = new T.Vector3();
  get checkpointTarget() {
    const gate = this.world.gates[this.player.nextGate];
    if (gate) {
      this.guideTarget.copy(gate.position);
      this.guideTarget.y += 6.5;
    }
    return this.guideTarget;
  }
  get simulationTime() {
    return this.visualTime;
  }
  readonly audio = new RaceAudio();
  private itemSounds = new ItemSoundEvents(this.audio);
  track = TRACKS[0];
  mode: Mode = 'race';
  difficulty: Difficulty = 'normal';
  pickupsEnabled = true;
  items = new Pickups(this.track, false);
  private localSpout = new Spout(this.track);
  get spout() {
    return this.network?.spout ?? this.localSpout;
  }
  state: State = 'menu';
  racers: Racer[] = [];
  time = 0;
  private visualTime = 0;
  private countdown = 3;
  private readonly sun = new T.DirectionalLight(KEY_LIGHT, 2.8);
  private startTimer = new LaunchTimer();
  network?: NetworkRace;
  onlineMenuOpen = false;
  private lobby?: { members: Member[]; slot: number };
  get player() {
    return (
      this.network?.player ??
      (this.lobby ? this.racers.find((r) => r.id === this.lobby!.slot)! : this.racers[0])
    );
  }
  private accumulator = 0;
  private previous = 0;
  private hudElapsed = 0;
  private frames = 0;
  private fps = 60;
  private fpsElapsed = 0;
  private keys = new Set<string>();
  private itemRequested = false;
  private resumeState: State = 'racing';
  private camTarget = new T.Vector3();
  private frameId = 0;
  /** The title's opening, which also stages the interface. */
  private intro?: ScanIntro;
  /** The same effect, quicker, each time the menu shows another course. */
  private scan?: ScanIntro;
  private courses: CourseLoader;
  private wanted?: Track;
  /** The course on show, or the one about to be. */
  get course() {
    return this.wanted ?? this.track;
  }
  private introReduced = matchMedia('(prefers-reduced-motion: reduce)');
  private stopScan() {
    this.intro?.finish();
    this.scan?.finish();
    this.scan = undefined;
  }
  replayIntro() {
    this.stopScan();
    this.world.ramps.visible = this.state !== 'menu';
    this.world.gates.forEach((g) => {
      g.visible = this.state !== 'menu';
    });
    this.jets.forEach((jet, i) => {
      const r = this.racers[i];
      jet.visible = !this.network?.disconnected.has(r.id) && (this.state !== 'menu' || i === 0);
      jet.position.set(r.x, r.y, r.z);
      jet.rotation.set(0, r.yaw + r.air.yaw, 0);
      jet.rotateX(-r.pitch - r.air.pitch);
      jet.rotateZ(r.roll);
      animateJet(jet, r, 0);
    });
    this.intro = new ScanIntro(this.scene, this.introReduced.matches, this.world, this.jets);
  }
  get sprayCount() {
    return this.spray.activeCount;
  }
  get introStatus() {
    return {
      active: this.intro?.active ?? false,
      cages: this.intro?.cageCount ?? 0,
      progress: this.intro?.active ? this.intro.progress : 1,
    };
  }
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  onFrame: (now: number) => void = () => {};
  onRender: () => void = () => {};
  onUpdate: (s: Snapshot) => void = () => {};
  onFinish: (s: Snapshot) => void = () => {};
  onPause: () => void = () => {};
  onLeavePractice: () => void = () => {};
  constructor(
    canvas: HTMLCanvasElement,
    private riderColor = 0,
  ) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.resolution.value);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;
    this.renderer.info.autoReset = false;
    this.scene.add(new T.HemisphereLight(0xb5cce5, 0x237b78, 1.25));
    const sun = this.sun;
    sun.position.set(2300, 360, 500);
    this.scene.add(sun);
    // Cool sky fill balances the low, warm sunset and gives dark suit facets definition.
    const fill = new T.DirectionalLight(0x82c8e6, 0.9);
    fill.position.set(-500, 250, -350);
    this.scene.add(fill);
    this.courses = new CourseLoader(
      this.renderer,
      this.scene.children.filter((o) => o instanceof T.Light),
      new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType }),
      [this.rain.object, auroraPainter],
    );
    this.world = this.buildWorld();
    this.scene.add(
      this.world.group,
      this.spray.object,
      this.wake.object,
      this.passersby.group,
      this.pickupVisuals.group,
      this.rain.object,
      this.airStream.object,
      this.shields.group,
    );
    this.passersby.onSplash = (x, y, z, vx, vz, down) => {
      this.spray.splash(x, y, z, vx, vz, 1, down);
      this.world.whitewater.add(x, z, down ? 1 : 0.6);
    };
    this.spray.onLanding = (id, strength) => {
      if (id === this.player.id) this.audio.landing(strength);
    };
    this.spray.onDive = (id, out) => {
      if (id !== this.player.id) return;
      if (out) this.audio.leap(Math.min(1, out / 7));
      else this.audio.dive();
    };
    this.pickupVisuals.onSplash = (x, y, z, strength) => this.spray.burst(x, y, z, strength);
    this.pickupVisuals.onExplosion = (x, y, z) => {
      this.spray.burst(x, y, z);
      this.spray.column(x, y, z);
      const distance = Math.hypot(this.player.x - x, this.player.z - z);
      this.shake.hit(1 - distance / 45);
      if (this.state !== 'paused') this.audio.explosion(distance);
    };
    this.shields.onPop = (r) => {
      this.spray.burst(r.x, r.y, r.z, 0.5);
      if (r.id === this.player.id) this.shake.hit(0.35);
      if (this.state !== 'paused')
        this.audio.shieldBreak(Math.hypot(this.player.x - r.x, this.player.z - r.z));
    };
    this.pickupVisuals.onRun = (x, z, yaw) => {
      if (this.state !== 'paused')
        this.spray.foamTrail(x, z, Math.sin(yaw) * 30, Math.cos(yaw) * 30);
    };
    // The context has no antialiasing of its own, because everything is drawn through this target.
    this.composer = new EffectComposer(
      this.renderer,
      new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        samples: this.resolution.samples,
      }),
    );
    this.composer.setPixelRatio(this.resolution.value);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.28, 0.25, 1.1);
    guardBloom(this.bloom);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.speedPass);
    this.composer.addPass(new OutputPass());
    this.resetRacers();
    this.replayIntro();
    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', this.blur);
    document.addEventListener('visibilitychange', this.visibility);
    this.frameId = requestAnimationFrame(this.frame);
  }
  private resize = () => {
    // The style sheet sizes the canvas, which can be taller than the window on iOS.
    const { clientWidth, clientHeight } = this.renderer.domElement,
      w = clientWidth || innerWidth,
      h = clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameLobby();
  };
  private syncKeyboardModifiers(e: KeyboardEvent): boolean {
    // A system shortcut can consume keyup without blurring the game window.
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.code.startsWith('Meta') ||
      e.code.startsWith('Control') ||
      e.code.startsWith('Alt')
    ) {
      this.keys.clear();
      cancelTrickSetup(this.player);
      return false;
    }
    // Other key events still report Shift's real state if its own release was lost.
    if (!e.shiftKey) {
      this.keys.delete('ShiftLeft');
      this.keys.delete('ShiftRight');
    }
    return true;
  }
  private keyDown = (e: KeyboardEvent) => {
    if (!this.syncKeyboardModifiers(e)) return;
    if (e.defaultPrevented) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) &&
      this.state !== 'menu'
    )
      e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (
      e.code === 'Escape' &&
      (this.state === 'racing' ||
        this.state === 'freeride' ||
        this.state === 'countdown' ||
        this.state === 'paused')
    ) {
      e.preventDefault();
      this.pause();
    }
    if (e.code === 'KeyR') this.reset();
    if (e.code === 'KeyQ') this.useItem();
  };
  private keyUp = (e: KeyboardEvent) => {
    this.syncKeyboardModifiers(e);
    this.keys.delete(e.code);
  };
  private blur = () => {
    this.keys.clear();
    this.itemRequested = false;
    cancelTrickSetup(this.player);
    Object.assign(this.touchInput, {
      throttle: 0,
      brake: 0,
      steer: 0,
      lean: 0,
      trick: 0,
      use: false,
    });
    if (!this.network && (this.state === 'racing' || this.state === 'countdown')) this.pause();
  };
  private visibility = () => {
    if (document.hidden) this.blur();
  };
  private clearGhost() {
    this.recorder = undefined;
    this.gap.until = 0;
    if (!this.ghostCraft) return;
    this.scene.remove(this.ghostCraft.object);
    this.ghostCraft.dispose();
    this.ghostCraft = undefined;
  }
  private gridSlot(id: number): number {
    return !this.network && !this.lobby && this.mode === 'race' ? (id + 5) % 6 : id;
  }
  private resetRacers(menu = this.state === 'menu') {
    this.clearGhost();
    this.shields.clear();
    this.spray.clear();
    this.wake.clear();
    this.rideCamera.clear();
    this.shake.clear();
    this.landings = 0;
    this.crash = 0;
    this.struck = 0;
    this.presentation.clear();
    // Building a craft takes a while, so nobody in the lobby is rebuilt when someone else joins.
    const kept = new Map(this.lobby ? this.jets.map((j) => [j.userData.look as string, j]) : []),
      look = (r: Racer) => `${r.id} ${r.color}`;
    this.racers =
      this.network?.racers ??
      (this.lobby
        ? createLobbyRacers(this.track, this.lobby.members)
        : Array.from({ length: { race: 6, trial: 1, school: 2 }[this.mode] }, (_, i) =>
            Object.assign(createRacer(this.track, i, this.gridSlot(i)), {
              color: fieldColor(i, this.riderColor),
            }),
          ));
    if (!this.network) for (const r of this.racers) floatAt(r, this.track, this.visualTime);
    const looks = new Set(this.racers.map(look));
    this.jets.forEach((j) => {
      if (kept.has(j.userData.look) && looks.has(j.userData.look)) return;
      this.scene.remove(j);
      const materials = new Set<T.Material>();
      j.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.LineSegments) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            if (m !== dark) materials.add(m);
            if (m instanceof T.MeshStandardMaterial) m.map?.dispose();
          });
        }
      });
      materials.forEach((m) => m.dispose());
    });
    this.jets = this.racers.map((r) => {
      const same = kept.get(look(r));
      if (same) return same;
      const jet = createJet(r.color, r.id + 1);
      jet.userData.look = look(r);
      this.scene.add(jet);
      return jet;
    });
    const p = this.player;
    this.localSpout = new Spout(this.track);
    this.lifted = this.turning = false;
    if (!menu && !this.lobby) this.passersby.clear();
    if (menu) {
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      // Stage the title offshore so the coast stays on the horizon, clear of the rider.
      p.x = -320;
      p.z = -250;
      p.yaw = Math.PI / 4;
      p.y = waterHeight(p.x, p.z, this.visualTime, this.track) + restingHeight;
      this.camera.position.set(p.x - Math.sin(1.72) * 12, p.y + 4, p.z - Math.cos(1.72) * 12);
    } else if (this.lobby) return;
    else this.camera.position.set(p.x - Math.sin(p.yaw) * 17, p.y + 8, p.z - Math.cos(p.yaw) * 17);
    this.camTarget.set(p.x, p.y + 1, p.z);
    this.cameraAnchor.set(p.x, p.y, p.z);
  }
  /** The title holds a closer view until the first press. */
  atTitle = false;
  /** A nod from the waiting rider to what the player does in the menu. */
  gesture(kind: Gesture) {
    if (this.state !== 'menu' || this.reducedMotion.matches) return;
    this.idlers.get(this.player.id)?.start(kind);
    if (kind === 'wave') this.greeting = 2.2;
  }
  /** Seconds left of looking back at the player. */
  private greeting = 0;
  /** Riders who wait for something: on the title, in the lobby and on the grid during the flyover. */
  private idlePose(r: Racer, dt: number) {
    if (this.reducedMotion.matches || r.recovery.phase !== 'riding') return;
    const docked = this.state === 'lobby' || this.state === 'freeride',
      waiting =
        this.state === 'menu' ||
        this.state === 'flyover' ||
        (docked && !this.network?.riding.has(r.id) && !this.arrivals.has(r.id));
    let idler = this.idlers.get(r.id);
    if (!idler) {
      if (!waiting) return;
      this.idlers.set(r.id, (idler = new IdleRider()));
    }
    const [newest] = [...this.arrivals.keys()].reverse(),
      newcomer = this.racers.findIndex((other) => other.id === newest),
      attention =
        this.greeting > 0 && this.state === 'menu'
          ? this.camera.position
          : docked && newcomer >= 0 && newest !== r.id
            ? this.jets[newcomer].position
            : this.passersby.attention;
    return idler.update(r, dt, waiting, this.state !== 'flyover', attention);
  }
  /** Moves a racer who has just joined back along the way they came from. */
  private arrive(r: Racer, time: number, water: WaterProfile): Racer {
    const since = this.arrivals.get(r.id);
    if (since === undefined) return r;
    const t = (time - since) / 2.4;
    if (t < 0 || t >= 1 || this.reducedMotion.matches || this.network?.riding.has(r.id)) {
      this.arrivals.delete(r.id);
      return r;
    }
    const left = (1 - t) ** 2,
      back = 30 * left,
      speed = 25 * (1 - t),
      [sin, cos] = [Math.sin(r.yaw), Math.cos(r.yaw)],
      x = r.x - sin * back,
      z = r.z - cos * back;
    return {
      ...r,
      x,
      z,
      y: r.y + waterHeight(x, z, time, water) - waterHeight(r.x, r.z, time, water),
      vx: sin * speed,
      vz: cos * speed,
      pitch: r.pitch + 0.1 * (1 - t),
    };
  }
  /** Bring the craft into the gap in the setup panel, so the chosen color is in view. */
  showCraft = false;
  private craftShift = 0;
  private frameMenu(dt: number) {
    const roomy = innerWidth >= 1000 && innerHeight >= 640,
      upright = this.camera.aspect < 1,
      // The panel covers more of a short phone, so the rider moves further up.
      raise = innerWidth > 700 ? 0.08 : 0.08 + clamp(this.camera.aspect - 0.46, 0, 0.1) * 0.9;
    const target = Number(this.showCraft && (roomy || upright));
    this.craftShift += this.reducedMotion.matches
      ? target - this.craftShift
      : (target - this.craftShift) * (1 - Math.exp(-dt * 5));
    if (this.craftShift < 0.002) {
      if (this.camera.view?.enabled) this.camera.clearViewOffset();
      return;
    }
    this.camera.setViewOffset(
      innerWidth,
      innerHeight,
      innerWidth * (upright ? 0 : 0.2) * this.craftShift,
      innerHeight * (upright ? raise : -0.28) * this.craftShift,
      innerWidth,
      innerHeight,
    );
  }
  setRiderColor(color: number) {
    if (color === this.riderColor) return;
    this.riderColor = color;
    if (this.state !== 'menu') return;
    this.intro?.finish();
    this.resetRacers();
  }
  /** The menu changes course as soon as the new one can appear without a hitch. */
  selectTrack(index: number) {
    this.audio.selectCourse(index);
    const track = TRACKS[index];
    if (this.state !== 'menu') this.loadTrack(track);
    else this.wanted = track === this.track ? undefined : track;
  }
  /** Dolphins keep to the courses where they live. Riders practise everywhere. */
  private localLife(): ('riders' | 'dolphins')[] {
    return courseStyle(this.track.id).wildlife.length ? ['dolphins', 'riders'] : ['riders'];
  }
  private prepareCourses() {
    if (this.state !== 'menu' && this.state !== 'lobby') return;
    this.courses.step(this.wanted ? 8 : 4, this.track, this.wanted);
    const drawing = this.wanted && this.courses.drawing(this.wanted);
    if (!drawing) return;
    this.loadTrack(this.wanted!);
    this.scan = new ScanIntro(
      this.scene,
      this.reducedMotion.matches,
      this.world,
      [],
      drawing,
      SWITCH_SECONDS,
    );
  }
  private buildWorld() {
    const world = this.courses.world(this.track);
    if (world.dolphins)
      world.dolphins.onSound = (sound, x, z) => {
        if (this.state !== 'menu')
          this.audio.dolphin(sound, Math.hypot(this.player.x - x, this.player.z - z));
      };
    if (world.lightning)
      world.lightning.onThunder = (distance) => {
        if (this.state !== 'menu') this.audio.thunder(distance);
      };
    if (world.orcas)
      world.orcas.onSound = (sound, x, z) => {
        if (this.state !== 'menu')
          this.audio.orca(sound, Math.hypot(this.player.x - x, this.player.z - z));
      };
    if (world.glacier)
      world.glacier.onCrack = (distance) => {
        if (this.state !== 'menu') this.audio.calving(distance);
      };
    return world;
  }
  private loadTrack(track: Track) {
    this.sun.color.set(courseStyle(track.id).keyLight ?? KEY_LIGHT);
    this.stopScan();
    this.wanted = undefined;
    this.scene.remove(this.world.group);
    if (!this.courses.keeps(this.track)) this.world.dispose();
    this.track = track;
    this.world = this.buildWorld();
    this.scene.add(this.world.group);
    if (this.state === 'menu') {
      // The craft waits at the same place off every coast, so only the scenery changes.
      this.localSpout = new Spout(track);
      return;
    }
    this.time = 0;
    this.visualTime = 0;
    this.resetRacers();
  }
  showLobby(practice: NetworkRace, members: Member[]) {
    this.stopScan();
    const state = practice.riding.has(practice.localSlot) ? 'freeride' : 'lobby';
    const changed = this.state !== state || this.network !== practice;
    const rebuild =
      this.network !== practice || JSON.stringify(this.lobby?.members) !== JSON.stringify(members);
    if (this.lobby && this.network === practice)
      for (const { slot } of members)
        if (!this.lobby.members.some((m) => m.slot === slot) && slot !== practice.localSlot)
          this.arrivals.set(slot, this.visualTime);
    if (this.network !== practice) this.arrivals.clear();
    this.network = practice;
    this.lobby = { members: structuredClone(members), slot: practice.localSlot };
    this.state = state;
    this.onlineMenuOpen = false;
    if (this.track !== practice.track) this.loadTrack(practice.track);
    else if (rebuild) this.resetRacers();
    if (changed) {
      this.keys.clear();
      this.itemRequested = false;
      Object.assign(this.touchInput, {
        throttle: 0,
        brake: 0,
        steer: 0,
        lean: 0,
        trick: 0,
        use: false,
      });
      this.camera.clearViewOffset();
      this.camera.updateProjectionMatrix();
      this.cameraAnchor.set(this.player.x, this.player.y, this.player.z);
      this.audio.setScene(state === 'freeride' ? 'freeride' : 'title');
    }
    if (state === 'lobby') this.frameLobby(changed ? 1 : 0);
    if (changed) this.onUpdate(this.snapshot());
  }
  /** The lobby's panels, which the riders keep clear of. */
  lobbyPanels: Rect[] = [];
  private lobbyView?: { key: string; view: ReturnType<typeof lobbyCamera> };
  private lobbyShift = { x: 0, y: 0 };
  /** @param follow how far the camera moves to where it belongs, 1 for at once */
  private frameLobby(follow = 1) {
    if (!this.lobby || this.state !== 'lobby') return;
    const count = this.racers.length,
      screen = { width: innerWidth, height: innerHeight },
      key = JSON.stringify([count, screen, this.lobbyPanels]);
    if (this.lobbyView?.key !== key)
      this.lobbyView = { key, view: lobbyCamera(this.track, count, screen, this.lobbyPanels) };
    const { position, target, shift } = this.lobbyView.view,
      still = this.reducedMotion.matches,
      sway = still ? 0 : Math.sin(this.visualTime * 0.11) * 0.06,
      [sin, cos] = [Math.sin(sway), Math.cos(sway)],
      dx = position.x - target.x,
      dz = position.z - target.z;
    if (still) follow = 1;
    this.camera.position.lerp(
      this.eye.set(target.x + dx * cos - dz * sin, position.y, target.z + dx * sin + dz * cos),
      follow,
    );
    this.camTarget.lerp(this.eye.set(target.x, target.y, target.z), follow);
    this.lobbyShift.x += (shift.x - this.lobbyShift.x) * follow;
    this.lobbyShift.y += (shift.y - this.lobbyShift.y) * follow;
    this.camera.fov = 62;
    this.camera.setViewOffset(
      innerWidth,
      innerHeight,
      this.lobbyShift.x,
      this.lobbyShift.y,
      innerWidth,
      innerHeight,
    );
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();
  }
  private eye = new T.Vector3();
  lobbyLabels() {
    if (!this.lobby) return [];
    return this.racers.map((r, index) => {
      // Labels follow the exact interpolated pose drawn this frame, not network snapshots.
      const point = this.jets[index].position.clone();
      point.y += 3.6;
      point.project(this.camera);
      return {
        id: r.id,
        x: (point.x + 1) * 50,
        y: (1 - point.y) * 50,
        visible:
          point.z >= -1 && point.z <= 1 && Math.abs(point.x) < 0.95 && Math.abs(point.y) < 0.95,
      };
    });
  }
  startNetwork(race: NetworkRace) {
    this.lobby = undefined;
    this.network = undefined;
    const index = TRACKS.indexOf(race.track);
    if (this.track !== race.track) this.selectTrack(index);
    this.network = race;
    this.onlineMenuOpen = false;
    this.start('race');
  }
  startSchool() {
    if (this.track !== SCHOOL) this.loadTrack(SCHOOL);
    this.start('school');
    const school = (this.school = new School());
    this.schoolLesson = '';
    this.placeCoach(this.track.points.length / 2);
    school.onDone = () => this.audio.pickup();
    school.onGrid = () => {
      this.resetRacers(false);
      this.placeCoach(this.track.points.length / 2);
      this.items = new Pickups(this.track, false);
      this.countdown = 3;
      this.time = 0;
      this.startTimer.reset();
      this.state = 'countdown';
      this.audio.countdownCue();
    };
  }
  /** Hands the craft to the autopilot while the last screen is up. */
  endSchool() {
    this.player.finished = true;
    this.state = 'finished';
    this.audio.finish();
  }
  /** Sets the instructor down on the route, already moving, some meters ahead of the rider. */
  private placeCoach(ahead: number) {
    const [r, coach] = this.racers,
      { points, gates } = this.track,
      index = (nearestPoint(this.track, r) + ahead) % points.length,
      at = points[index],
      next = points[(index + 1) % points.length];
    Object.assign(coach, {
      x: at.x,
      z: at.z,
      y: waterHeight(at.x, at.z, this.visualTime, this.track) + restingHeight,
      yaw: Math.atan2(next.x - at.x, next.z - at.z),
      vx: (next.x - at.x) * 18,
      vz: (next.z - at.z) * 18,
      nextGate: Math.max(
        0,
        gates.findIndex((g) => g.routeIndex! > index),
      ),
    });
  }
  /** Brings the instructor in ahead of the rider, or hands out crates, as each lesson needs. */
  private stepSchool(school: School, input: Input, held: number, dt: number) {
    const [r, coach] = this.racers,
      lesson = school.lesson;
    // Every crate holds a seeking torpedo, which is hard to miss with.
    if (r.item) r.item = 2;
    // Holding one already keeps the instructor from taking the crates first.
    coach.item = 2;
    school.step(r, input, dt, { used: held > 0 && r.item === 0 });
    if (school.lesson === lesson && this.schoolLesson === lesson) return;
    this.schoolLesson = school.lesson;
    if (school.lesson === 'tow') {
      this.placeCoach(45);
      this.spray.burst(coach.x, coach.y, coach.z, 0.6);
    }
    if (school.lesson === 'item') this.items = new Pickups(this.track, true);
  }
  private schoolLesson = '';
  /** Online races show the course before the countdown too. Everyone sees it at the same time. */
  start(mode: Mode, flyover = !!this.network) {
    if (this.wanted) this.loadTrack(this.wanted);
    this.camera.clearViewOffset();
    this.stopScan();
    this.school = undefined;
    this.audio.selectCourse(Math.max(0, TRACKS.indexOf(this.track)));
    this.audio.setScene('race');
    this.mode = mode;
    this.time = 0;
    // The sea is already moving during the flyover, and reads zero when the countdown starts.
    this.visualTime = flyover ? -FLYOVER : 0;
    this.toured = false;
    this.touring = flyover;
    this.accumulator = 0;
    this.countdown = 3;
    this.startTimer.reset();
    this.resetRacers(false);
    if (mode === 'trial') {
      this.recorder = new GhostRecorder();
      if (this.ghost) {
        this.ghostCraft = new GhostCraft(this.ghost, this.track, this.ghostColor);
        this.scene.add(this.ghostCraft.object);
      }
    }
    this.items =
      this.network?.items ?? new Pickups(this.track, this.pickupsEnabled && mode === 'race');
    this.keys.clear();
    this.itemRequested = false;
    cancelTrickSetup(this.player);
    Object.assign(this.touchInput, {
      throttle: 0,
      brake: 0,
      steer: 0,
      lean: 0,
      trick: 0,
      use: false,
    });
    if (flyover) this.state = 'flyover';
    else this.countIn();
    this.onUpdate(this.snapshot());
  }
  private countIn() {
    this.state = 'countdown';
    this.audio.countdownCue();
  }
  /** The rider has seen enough of the course. Online they wait on the grid for the others. */
  skipFlyover() {
    if (this.state !== 'flyover') return;
    this.toured = true;
    this.endFlyover();
  }
  private toured = false;
  private endFlyover() {
    this.camera.clearViewOffset();
    if (this.network) this.state = 'countdown';
    else {
      // Skipping turns the sea ahead to zero, so the craft have to come along.
      if (this.visualTime < -0.1) for (const r of this.racers) floatAt(r, this.track, 0);
      this.visualTime = 0;
      this.countIn();
      // Whoever switched to another window comes back to a race that has not left without them.
      if (!document.hasFocus()) this.pause();
    }
    this.onUpdate(this.snapshot());
  }
  pause() {
    if (this.state === 'freeride') {
      this.onLeavePractice();
      return;
    }
    if (this.network) {
      this.onlineMenuOpen = !this.onlineMenuOpen;
      this.keys.clear();
      this.itemRequested = false;
      Object.assign(this.touchInput, {
        throttle: 0,
        brake: 0,
        steer: 0,
        lean: 0,
        trick: 0,
        use: false,
      });
      this.onPause();
      return;
    }
    if (this.state === 'paused') {
      this.state = this.resumeState;
      this.keys.clear();
      this.itemRequested = false;
      cancelTrickSetup(this.player);
      Object.assign(this.touchInput, {
        throttle: 0,
        brake: 0,
        steer: 0,
        lean: 0,
        trick: 0,
        use: false,
      });
    } else {
      this.resumeState = this.state;
      this.state = 'paused';
      this.keys.clear();
      this.itemRequested = false;
      cancelTrickSetup(this.player);
      Object.assign(this.touchInput, {
        throttle: 0,
        brake: 0,
        steer: 0,
        lean: 0,
        trick: 0,
        use: false,
      });
    }
    this.onPause();
    this.onUpdate(this.snapshot());
  }
  menu() {
    this.camera.clearViewOffset();
    this.spray.clear();
    this.wake.clear();
    this.rideCamera.clear();
    this.presentation.clear();
    this.audio.setScene('title');
    this.state = 'menu';
    this.school = undefined;
    this.items = new Pickups(this.track, false);
    if (this.network || this.lobby) {
      this.network = undefined;
      this.lobby = undefined;
      this.onlineMenuOpen = false;
    }
    this.resetRacers();
    this.keys.clear();
    this.itemRequested = false;
    cancelTrickSetup(this.player);
    Object.assign(this.touchInput, {
      throttle: 0,
      brake: 0,
      steer: 0,
      lean: 0,
      trick: 0,
      use: false,
    });
    this.onUpdate(this.snapshot());
  }
  useItem() {
    if (this.state === 'racing' && !this.onlineMenuOpen) this.itemRequested = true;
  }
  reset() {
    if (this.state !== 'racing' && this.state !== 'freeride') return;
    if (this.network) this.network.requestReset();
    else {
      recoverRacer(this.player, this.track, this.visualTime, this.gridSlot(this.player.id));
      this.presentation.clear();
    }
    this.audio.tone(180);
  }
  readonly touchInput: Input = { throttle: 0, brake: 0, steer: 0, lean: 0 };
  readonly stuntStick = new StuntStick();
  /** Full throttle held through the takeoff is not a frontflip. A new press in the air is. */
  private aheadAgain = false;
  /** In the air, with room for a flip and the button not down yet. */
  get stuntOpen() {
    const r = this.player;
    return (
      !r.air.armed &&
      r.recovery.phase === 'riding' &&
      r.wet === 0 &&
      !r.onRamp &&
      r.body.airtime > 0.1 &&
      flightTime(r, this.time, this.track) > STUNT_ROOM + 0.2
    );
  }
  /** On a keyboard: ride at full throttle without a key, which frees W and S for leaning. */
  autoThrottle = false;
  private input(): Input {
    if (
      this.state === 'lobby' ||
      (this.network && (this.onlineMenuOpen || document.hidden || !document.hasFocus()))
    )
      return NEUTRAL;
    const device = document.body.dataset.input,
      touch = device === 'touch' ? this.touchInput : undefined,
      auto = device === 'keyboard' && this.autoThrottle;
    const stick = this.stuntStick.read(
      touch?.steer ?? 0,
      touch?.lean ?? 0,
      !!touch && this.player.air.armed,
    );
    const key = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0),
      ahead = key('KeyW', 'ArrowUp'),
      back = key('KeyS', 'ArrowDown');
    const autoThrottle =
      (touch ? !touch.brake : auto && !key('Space')) &&
      this.player.recovery.phase === 'riding' &&
      ['racing', 'freeride', 'countdown'].includes(this.state);
    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    const axis = pad?.axes[0] ?? 0;
    const trick = !!touch?.trick || !!key('KeyE') || !!pad?.buttons[5]?.pressed,
      { armed } = this.player.air;
    this.aheadAgain = armed && (this.aheadAgain || !ahead);
    const keySteer =
      key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight') - (Math.abs(axis) > 0.12 ? axis : 0);
    const keyLean =
      Math.max(key('ShiftLeft', 'ShiftRight'), auto || armed ? back : 0) -
      Math.max(key('KeyC'), auto || (armed && this.aheadAgain) ? ahead : 0) +
      (pad?.axes[1] ?? 0);
    const steer = clamp(stick.steer + keySteer, -1, 1),
      brake = Math.max(
        touch?.brake ?? 0,
        key('Space'),
        auto ? 0 : back,
        pad?.buttons[6]?.value ?? 0,
      ),
      // An automatic throttle lets go for the brake, but pushes on through a drift.
      drifting =
        (!!touch || auto) && this.state !== 'countdown' && brake > 0.7 && Math.abs(steer) > 0.35;
    return {
      throttle: Math.max(
        Number(autoThrottle || drifting),
        auto ? 0 : ahead,
        pad?.buttons[7]?.value ?? 0,
      ),
      steer,
      brake,
      lean: clamp(stick.lean + keyLean, -1, 1),
      use: this.itemRequested || !!touch?.use || !!key('KeyQ') || !!pad?.buttons[4]?.pressed,
      trick: Number(trick),
    };
  }
  get riderPose() {
    return inspectJet(this.jets[this.racers.indexOf(this.player)]);
  }
  snapshot(): Snapshot {
    const p = this.player,
      g = this.track.gates[p.nextGate];
    return {
      state: this.state,
      track: this.track,
      mode: this.mode,
      time: p.finished ? p.finishTime : this.time,
      countdown: this.countdown,
      player: p,
      racers: this.racers,
      position: racePosition(
        p,
        this.racers.filter((r) => !this.network?.disconnected.has(r.id) || r.finished),
        this.track,
      ),
      speed: Math.hypot(p.vx, p.vz) * 3.6,
      missed: missedGate(this.track, p),
      fps: this.fps,
      gap: this.time < this.gap.until ? this.gap.seconds : undefined,
      ghost: this.ghostCraft?.object.visible ? this.ghostCraft.racer : undefined,
    };
  }
  private tick(dt: number) {
    if (this.network) {
      const before = Math.ceil(this.countdown);
      this.network.step(this.input());
      this.itemRequested = false;
      this.time = this.network.time;
      this.visualTime = this.network.tick / 120;
      this.countdown = this.network.countdown;
      if (this.track.practiceRadius) return;
      if (this.network.running && this.countdown <= 3 && Math.ceil(this.countdown) !== before) {
        this.audio.countdownCue(this.countdown <= 0);
        this.hudElapsed = 1;
      }
      if (this.player.finished && this.state !== 'finished') {
        this.state = 'finished';
        this.onFinish(this.snapshot());
      } else if (!this.player.finished)
        this.state =
          this.countdown > 3 && !this.toured
            ? 'flyover'
            : this.countdown > 0 || !this.network.running
              ? 'countdown'
              : 'racing';
      return;
    }
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      // The step that crosses zero can already return the strength of a press made just before it.
      const early = this.startTimer.step(this.input(), -this.countdown);
      if (early) launch(this.player, early);
      if (Math.ceil(this.countdown) !== before) {
        this.audio.countdownCue(this.countdown <= 0);
        // Show the new number on the same frame as its beep. Riders time their start by both.
        this.hudElapsed = 1;
      }
      if (this.countdown <= 0) {
        this.state = 'racing';
        for (const r of this.racers) if (r.id > 0) launch(r, rivalLaunch(this.difficulty));
      }
      return;
    }
    if (this.state !== 'racing' && this.state !== 'finished') return;
    this.time += dt;
    this.visualTime += dt;
    const input = this.input();
    this.itemRequested = false;
    const strength = this.startTimer.step(input, this.time);
    if (strength) launch(this.player, strength);
    stepTows(this.racers, dt);
    this.localSpout.drift([this.player], dt);
    for (const r of this.racers) {
      const before = { x: r.x, z: r.z };
      const effort =
          r.id === 0 || this.school
            ? 0
            : rivalEffort(
                r,
                this.player,
                secondsBehind(r, this.player, this.track),
                this.difficulty,
                this.time,
              ),
        power = r.id === 0 || this.school ? 1 : rivalDrive(this.difficulty, effort).power;
      const control =
        r.id === 0 && !r.finished
          ? input
          : this.school
            ? this.school.coachInput(r, this.player)
            : this.localSpout.dodge(
                r,
                aiInput(
                  r,
                  this.track,
                  this.racers,
                  this.difficulty,
                  effort,
                  this.items.aim(r, this.racers),
                ),
                this.difficulty,
              );
      const held = r.item;
      this.items.use(
        r,
        r.id === 0
          ? !!control.use
          : !this.school &&
              aiUsesItem(
                r,
                this.racers,
                this.time,
                dt,
                r.item === 7 && !!incomingThreat(this.items, r),
              ),
      );
      stepRacer(r, control, this.track, this.visualTime, dt, power, this.items.surface);
      this.localSpout.lift(r, this.visualTime, dt, this.items.surface);
      advanceFinishLap(r, before, this.track);
      if (
        updateProgress(
          r,
          before,
          this.track,
          this.time,
          { race: courseStyle(this.track.id).laps, trial: 1, school: Infinity }[this.mode],
        ) &&
        r.id === 0
      ) {
        this.audio.tone(r.nextGate === 1 ? 880 : 660, 0.08);
        const seconds = this.ghostCraft?.gap(r.passed - 1, this.time);
        if (seconds !== undefined) this.gap = { seconds, until: this.time + 2.5 };
        this.recorder?.split(this.time);
      }
      if (r.id === 0 && !r.finished) this.recorder?.sample(r, this.time);
      if (r.id === 0 && this.school) {
        this.stepSchool(this.school, input, held, dt);
        // A new countdown replaces every craft, so the rest of this step has nobody to move.
        if (this.state !== 'racing') return;
      }
      if (
        r.id > 0 &&
        !r.finished &&
        r.recovery.phase === 'riding' &&
        this.time - r.lastProgress >
          Math.max(18, checkpointDistance(this.track, r.nextGate) / 10 + 8)
      ) {
        recoverRacer(r, this.track, this.visualTime, this.gridSlot(r.id));
        r.lastProgress = this.time;
      }
    }
    for (let a = 0; a < this.racers.length; a++)
      for (let b = a + 1; b < this.racers.length; b++)
        if (!this.racers[a].finished && !this.racers[b].finished)
          collideRacers(this.racers[a], this.racers[b]);
    this.items.step(dt, this.visualTime, this.racers);
    if (this.state === 'racing' && this.player.finished) {
      this.state = 'finished';
      this.onFinish(this.snapshot());
    }
  }
  /** The camera is somewhere along the course, away from the grid. */
  touring = false;
  /** The last frame belonged to the flyover. */
  private flown = false;
  /** The detailed sea is laid out in front of the camera while it is away from the rider. */
  private lookout() {
    const { x, z } = this.camera.getWorldDirection(this.kick),
      { position } = this.camera;
    return { x: position.x + x * 25, z: position.z + z * 25 };
  }
  /** Inside the waterspout the craft turns in front of a steady camera, which then swings behind it. */
  private followYaw(p: Racer, dt: number) {
    const behind = angle(p.yaw - this.viewYaw);
    if (this.lifted) this.turning = true;
    else if (this.turning) {
      this.viewYaw += behind * (1 - Math.exp(-dt * 4));
      this.turning = Math.abs(behind) > 0.02;
    } else this.viewYaw = p.yaw;
    return this.viewYaw;
  }
  /** Meters of water over the usual waterline during a dive. Zero for ordinary riding. */
  private depth(p: Racer, time: number, surface: WaterProfile) {
    if (!p.air.diving && !p.air.rising && p.air.under === 0) return 0;
    return Math.max(0, waterHeight(p.x, p.z, time, surface) - p.y - 0.2);
  }
  private turning = false;
  private kick = new T.Vector3();
  private charge = 0;
  /** Screen and sound responses to what just happened to the local rider. */
  private feedback(p: Racer, dt: number) {
    const live = this.state === 'racing' || this.state === 'freeride';
    const step = this.state === 'paused' ? 0 : dt;
    const reduced = this.reducedMotion.matches;
    if (live && p.air.landings > this.landings) {
      if (p.boost > 0) this.audio.stunt(p.boost);
      if (p.air.message.startsWith('PERFECT')) this.audio.tone(1040, 0.22);
    }
    if (live && p.launched && !this.launched) this.audio.stunt(p.boost);
    this.launched = p.launched;
    // Each step of a drift rings a little higher, and letting go sounds like any other boost.
    const charge = driftStep(p.drift);
    if (live && charge > this.charge) this.audio.tone(430 + charge * 150, 0.1);
    if (live && this.charge && !p.drift && p.boost > 0 && p.recovery.phase === 'riding')
      this.audio.stunt(p.boost);
    this.charge = charge;
    this.airStream.update(p, live && !p.finished && !reduced ? p.tow : 0, step);
    // Water landings grade their own impact. Any other jolt is the hull meeting something solid.
    this.knockClock -= step;
    const jolt = p.body.impact - this.struck;
    this.struck = p.body.impact;
    if (live && jolt > 1 && p.air.landings === this.landings && this.knockClock <= 0) {
      this.knockClock = 0.16;
      this.audio.knock(Math.min(1, jolt / 9));
    }
    // The wind builds near the waterspout. The title keeps to its music.
    const wind = 1 + 1.6 * Math.max(0, 1 - this.spout.distance(p) / 110) ** 2;
    this.audio.ambience(
      courseStyle(this.track.id).rain && !['menu', 'paused'].includes(this.state) ? wind : 0,
    );
    const lifted =
      this.state === 'paused' ? this.lifted : live && this.spout.holds(p, this.visualTime);
    if (lifted && !this.lifted) {
      this.audio.leap(1);
      this.shake.hit(0.6);
    }
    this.lifted = lifted;
    this.landings = p.air.landings;
    if (live && p.recovery.crashes > this.crash) this.shake.hit(0.8);
    this.crash = p.recovery.crashes;
    const offset = this.shake.update(step, reduced);
    this.kick.set(1, 0, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(offset.x);
    this.kick.y += offset.y;
    this.camera.position.add(this.kick);
    this.speedPass.update(live ? Math.hypot(p.vx, p.vz) : 0, step, reduced);
    this.rain.object.visible = courseStyle(this.track.id).rain && !reduced;
    if (this.rain.object.visible) this.rain.update(this.camera.position, this.visualTime, step);
    this.threat = live ? incomingThreat(this.network?.items ?? this.items, p) : undefined;
    this.threatClock = this.threat ? this.threatClock - step : 0;
    if (this.threat && this.threatClock <= 0) {
      // The beeps close up as the torpedo does.
      this.threatClock = 0.12 + this.threat.distance / 160;
      this.audio.threat();
    }
  }
  private frame = (now: number) => {
    this.onFrame(now);
    const elapsed = (now - (this.previous || now)) / 1000,
      real = Math.min(elapsed, 0.1);
    const running = this.state === 'racing';
    if (running) this.school?.tick(real);
    const pace = running ? (this.school?.pace ?? 1) : 1;
    this.slow += (pace - this.slow) * (1 - Math.exp(-real * 9));
    if (!this.school) this.slow = 1;
    const dt = real * this.slow;
    this.previous = now;
    this.fpsElapsed += Math.min(elapsed, 1);
    this.frames++;
    if (this.fpsElapsed > 1) {
      this.fps = this.frames / this.fpsElapsed;
      this.frames = 0;
      this.fpsElapsed = 0;
      if (!document.hidden && this.resolution.sample(this.fps)) {
        for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
          target.samples = this.resolution.samples;
          target.dispose();
        }
        this.renderer.setPixelRatio(this.resolution.value);
        this.composer.setPixelRatio(this.resolution.value);
      }
    }
    if (!this.network && ['menu', 'lobby', 'flyover', 'countdown'].includes(this.state)) {
      const steps = Math.max(1, Math.ceil(dt * 120));
      for (let i = 0; i < steps; i++) {
        this.visualTime += dt / steps;
        for (const r of this.racers) {
          const grid = { x: r.x, z: r.z, yaw: r.yaw };
          stepRacer(
            r,
            { throttle: 0, steer: 0, brake: 1, lean: 0 },
            this.track,
            this.visualTime,
            dt / steps,
          );
          Object.assign(r, grid, { vx: 0, vz: 0 });
        }
      }
    }
    if (
      (this.network && this.lobby) ||
      (this.network && this.state === 'flyover') ||
      this.state === 'racing' ||
      this.state === 'countdown' ||
      this.state === 'finished'
    ) {
      this.accumulator += dt;
      while (this.accumulator >= PHYSICS_STEP) {
        if (!this.network && (this.state === 'racing' || this.state === 'finished'))
          this.presentation.capture(this.racers);
        this.tick(PHYSICS_STEP);
        this.accumulator -= PHYSICS_STEP;
      }
    }
    if (this.state === 'flyover' && !this.network) {
      const seconds = this.reducedMotion.matches ? STILL : FLYOVER;
      if (this.visualTime >= seconds - FLYOVER) this.endFlyover();
    }
    const interpolate =
      !this.network &&
      this.presentation.ready &&
      ['racing', 'finished', 'paused'].includes(this.state);
    const alpha = this.accumulator / PHYSICS_STEP;
    const renderTime = interpolate ? this.visualTime - (1 - alpha) * PHYSICS_STEP : this.visualTime;
    const rendered = this.racers.map(
      (r) =>
        this.network?.renderRacer(r, dt) ?? (interpolate ? this.presentation.render(r, alpha) : r),
    );
    const p = rendered[this.racers.indexOf(this.player)];
    const waitingRoom = this.state === 'menu' || this.state === 'lobby',
      lively = waitingRoom && !this.reducedMotion.matches,
      outlook = this.eye.subVectors(this.camTarget, this.camera.position),
      passersby = this.passersby;
    this.greeting = Math.max(0, this.greeting - dt);
    if (this.arrivals.size)
      rendered.forEach((r, i) => {
        rendered[i] = this.arrive(r, renderTime, this.track);
      });
    if (lively)
      passersby.update(
        dt,
        renderTime,
        p,
        Math.atan2(outlook.x, outlook.z),
        this.track,
        this.track,
        this.state === 'menu' ? this.localLife() : ['dolphins'],
        // Clear of the riders at the back of a full lobby, and of whoever joins from behind them.
        this.state === 'menu' ? 0 : 16,
      );
    else if (passersby.passing) passersby.clear();
    const control = this.input();
    this.audio.transport(this.state === 'paused', dt);
    this.itemSounds.update(this.network?.items ?? this.items, this.player, this.state === 'racing');
    const bands = this.reducedMotion.matches
      ? { low: 0, mid: 0, high: 0 }
      : this.audio.spectrum.bands;
    const itemSurface = (this.network?.items ?? this.items).surface;
    const music =
      this.audio.enabled && this.audio.volumes.music > 0 && this.state !== 'paused'
        ? this.audio.spectrum
        : undefined;
    this.world.update(
      renderTime,
      p,
      bands,
      itemSurface,
      this.reducedMotion.matches,
      music,
      rendered,
      this.spout.position,
      this.state === 'flyover' ? this.lookout() : p,
    );
    // A strike lights everything for a moment, not only the sky behind it.
    this.renderer.toneMappingExposure = EXPOSURE * (1 + 0.3 * this.world.flash());
    this.wake.reactToMusic(bands, dt, !this.reducedMotion.matches);
    this.pickupVisuals.update(
      this.network?.items ?? this.items,
      renderTime,
      !this.track.practiceRadius &&
        ['flyover', 'countdown', 'racing', 'paused', 'finished'].includes(this.state),
      bands.low,
      this.reducedMotion.matches,
      p,
    );
    this.bloom.strength = 0.28 + bands.low * 0.05;
    this.world.ramps.visible = this.state !== 'menu';
    this.world.gates.forEach((g, i) => {
      const next = p.nextGate,
        count = this.track.gates.length;
      g.visible =
        !this.track.practiceRadius &&
        this.state !== 'menu' &&
        this.state !== 'lobby' &&
        (this.touring || i === next || i === (next + 1) % count || (i === 0 && next >= count - 2));
    });
    rendered.forEach((r, i) => {
      const jet = this.jets[i];
      jet.visible = !this.network?.disconnected.has(r.id) && (this.state !== 'menu' || i === 0);
      jet.position.set(r.x, r.y, r.z);
      jet.rotation.set(0, r.yaw + r.air.yaw, 0);
      jet.rotateX(-r.pitch - r.air.pitch);
      jet.rotateZ(r.roll);
      const idle = this.idlePose(r, this.state === 'paused' ? 0 : dt);
      const throttle = ['menu', 'flyover', 'countdown', 'lobby'].includes(this.state)
        ? this.arrivals.has(r.id)
          ? 0.8
          : (idle?.rev ?? 0)
        : r.finished
          ? 0.65
          : r.id === p.id
            ? control.throttle * (1 - control.brake)
            : undefined;
      animateJet(jet, r, this.state === 'paused' ? 0 : dt, throttle, idle);
    });
    this.ghostCraft?.update(
      renderTime - (this.visualTime - this.time),
      this.state === 'paused' ? 0 : dt,
      p,
    );
    this.shields.update(
      rendered,
      renderTime,
      this.state === 'paused' ? 0 : dt,
      this.reducedMotion.matches,
    );
    if (this.state === 'menu') {
      // Look across the islands toward the sunset instead of the empty outer sea.
      const portrait = this.camera.aspect < 1;
      // It drifts a little, never the same way twice, and holds still with reduced motion.
      const drift = (rate: number, reach: number, phase = 0) =>
        this.reducedMotion.matches ? 0 : Math.sin(renderTime * rate + phase) * reach;
      const near = this.atTitle ? 0.78 : 1 + drift(0.061, 0.09, 2);
      const a = (portrait ? 1.4 : 1.72) + drift(0.1, 0.06) + drift(0.043, 0.05, 1);
      // Leave the menu's left column clear. Portrait looks farther ahead from above,
      // placing the rider on the open water between the logo and the buttons, under the sunset.
      const offset = (portrait ? 2.6 : this.camera.aspect * 3.2) * near;
      const x = p.x + Math.cos(a) * offset,
        z = p.z - Math.sin(a) * offset,
        distance = (portrait ? 22 : 12) * near,
        lead = portrait ? 36 : 0,
        // Setup covers the lower half of a phone, so the rider moves up toward the horizon.
        lower = portrait ? 3.5 * this.craftShift : 0;
      const desired = new T.Vector3(
        x - Math.sin(a) * distance,
        p.y + (portrait ? 9 * near - lower : 4 * near + drift(0.083, 0.45)),
        z - Math.cos(a) * distance,
      );
      this.camera.position.lerp(desired, this.reducedMotion.matches ? 1 : 1 - Math.exp(-dt * 2));
      this.camTarget.set(
        x + Math.sin(a) * lead,
        p.y + (portrait ? -3.7 - lower : 1),
        z + Math.cos(a) * lead,
      );
      this.frameMenu(dt);
    } else if (this.state === 'lobby') this.frameLobby(1 - Math.exp(-dt * 2.5));
    else {
      const framing = this.rideCamera.update(
          this.state === 'paused' ? 0 : dt,
          p,
          this.state === 'finished',
          this.reducedMotion.matches,
        ),
        view = this.followYaw(p, this.state === 'paused' ? 0 : dt),
        // Watch a dive from above the surface instead of following the hull down.
        sunk = this.depth(p, renderTime, itemSurface),
        desired = new T.Vector3(
          p.x - Math.sin(view + framing.yawOffset) * framing.distance,
          p.y + sunk * 0.85 + framing.height,
          p.z - Math.cos(view + framing.yawOffset) * framing.distance,
        );
      const aim = new T.Vector3(
        p.x + Math.sin(view) * 4,
        p.y + sunk * 0.55 + 0.6,
        p.z + Math.cos(view) * 4,
      );
      const flying = this.state === 'flyover';
      this.touring = false;
      if (flying) {
        const pose = flyoverPose(
          this.track.id,
          FLYOVER + this.visualTime,
          p,
          { position: desired, target: aim, fov: framing.fov },
          this.camera.aspect,
          this.reducedMotion.matches,
        );
        this.touring = pose.shot < 2;
        this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
        this.camTarget.set(pose.target.x, pose.target.y, pose.target.z);
        this.camera.fov = pose.fov;
      } else if (this.flown) {
        // Already there after the last shot, and a cut for whoever skipped it.
        this.camera.position.copy(desired);
        this.camTarget.copy(aim);
        this.camera.fov = framing.fov;
      } else {
        this.camera.position.x += p.x - this.cameraAnchor.x;
        this.camera.position.z += p.z - this.cameraAnchor.z;
        this.camTarget.x += p.x - this.cameraAnchor.x;
        this.camTarget.z += p.z - this.cameraAnchor.z;
        this.camera.position.lerp(desired, 1 - Math.exp(-dt * 8));
        this.camTarget.lerp(aim, 1 - Math.exp(-dt * 9));
        this.camera.fov += (framing.fov - this.camera.fov) * (1 - Math.exp(-dt * 8));
      }
      this.flown = flying;
      this.camera.position.y = Math.max(
        this.camera.position.y,
        waterHeight(this.camera.position.x, this.camera.position.z, renderTime, itemSurface) + 0.8,
      );
      this.camera.updateProjectionMatrix();
    }
    this.cameraAnchor.set(p.x, p.y, p.z);
    // For this frame only, like the kick below, so the chase does not add it up.
    const lift =
      this.state === 'flyover' ? 0 : overSluice(this.camera.position, this.track.sluices);
    this.camera.position.y += lift;
    this.camera.lookAt(this.camTarget);
    this.feedback(p, dt);
    this.audio.submerge(
      ['racing', 'freeride'].includes(this.state) && this.depth(p, renderTime, itemSurface) > 1.1,
    );
    this.world.gates.forEach((gate) => {
      const marker = gate.getObjectByName('next')!;
      marker.rotation.y = Math.atan2(
        this.camera.position.x - gate.position.x,
        this.camera.position.z - gate.position.z,
      );
    });
    if (this.state === 'racing' || this.state === 'finished' || this.lobby || lively) {
      for (const float of this.world.floats())
        if (float.slap)
          this.spray.burst(float.x + float.dx, float.y, float.z + float.dz, float.slap);
      for (const { x, z, strength, racer } of this.world.glacier?.hits ?? []) {
        this.spray.burst(x, waterHeight(x, z, renderTime, itemSurface), z, 0.1 + strength * 0.35);
        if (racer === p.id && this.state === 'racing') this.audio.knock(strength * 0.6);
      }
      const afloat = [...rendered, ...passersby.racers];
      this.spray.update(dt, afloat, this.track, renderTime, itemSurface, p.id);
      this.wake.update(afloat, renderTime, itemSurface);
    }
    this.audio.update(
      Math.hypot(p.vx, p.vz),
      p.finished ? 0.65 : control.throttle * (1 - control.brake),
      ['racing', 'finished', 'freeride'].includes(this.state) && p.recovery.phase === 'riding',
      p.onRamp ? 0 : p.wet,
      p.boost > 0 ? p.boostPower - 1 : p.tow * 0.4,
      p.boost > 0 ? p.boostPower - 1 : 0,
    );
    this.intro?.update(dt);
    this.scan?.update(dt);
    this.renderer.info.reset();
    this.composer.render();
    // The kick is for this frame only. Leaving it in place would feed it back into the chase view.
    this.camera.position.x -= this.kick.x;
    this.camera.position.y -= this.kick.y + lift;
    this.camera.position.z -= this.kick.z;
    this.onRender();
    this.hudElapsed += real;
    if (this.hudElapsed > 0.08) {
      this.hudElapsed = 0;
      this.onUpdate(this.snapshot());
    }
    this.prepareCourses();
    this.frameId = requestAnimationFrame(this.frame);
  };
  dispose() {
    this.wake.dispose();
    this.spray.dispose();
    this.passersby.dispose();
    cancelAnimationFrame(this.frameId);
    this.stopScan();
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.keyDown);
    window.removeEventListener('keyup', this.keyUp);
    window.removeEventListener('blur', this.blur);
    document.removeEventListener('visibilitychange', this.visibility);
    if (!this.courses.keeps(this.track)) this.world.dispose();
    this.courses.dispose();
    this.pickupVisuals.dispose();
    this.speedPass.dispose();
    this.clearGhost();
    this.shields.dispose();
    this.airStream.dispose();
    this.rain.object.geometry.dispose();
    this.rain.object.material.dispose();
    this.audio.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
