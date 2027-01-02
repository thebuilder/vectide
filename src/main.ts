import { bindVolume, volumeSlider } from './volume-slider';
import { readBest, saveBest, showBestLaps } from './records';
import { finishingOrder, formatTime, ordinal, setupResults } from './results';
import { Championship } from './championship';
import { CourseIntro } from './course-intro';
import { StuntHud } from './stunt-hud';
import './stunt-hud.css';
import { ThreatHud } from './threat-hud';
import './threat-hud.css';
import { PickupHud } from './pickup-hud';
import { CheckpointGuide } from './checkpoint-guide';
import { rideHelp, setupRideHelp } from './ride-help';
import './pickups.css';
import { courseCards } from './course-cards';
import { setupMultiplayer } from './multiplayer/ui';
import { inject } from '@vercel/analytics';
import { startPageflock } from './analytics';
import { DRIFT_ICON, RESET_ICON, STUNT_ICON } from './touch-icons';
import { TouchControls } from './touch';
import '@fontsource/roboto/latin-900-italic.css';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';
import { Controls } from './controls';
import { setupPress } from './press';
import { TitleGate } from './title-gate';
import { LogoTide } from './logo-tide';
import { choice, onChoice, showChoice, toggle, toggleElement } from './choice';
import { colorPicker, onColor, showColor } from './color-picker';
import { loadSettings, saveSettings } from './settings';
import './style.css';
import './touch.css';
import './choice.css';
import './multiplayer/style.css';
import './menu.css';
import './setup-phone.css';
import './course-cards.css';
import './results-phone.css';
import './title-gate.css';
import './focus.css';
import './checkpoint-guide.css';
import { setupMenuScreens } from './menu';
import { schoolHud, SchoolHud } from './school-hud';
import { Engine, type Mode, type Snapshot } from './game/engine';
import { courseStyle } from './game/course-style';
import { TRACKS } from './game/tracks';
import {
  beaten,
  GHOSTS,
  GHOST_NAMES,
  ghostTime,
  loadGhosts,
  nextGhost,
  readMine,
  saveMine,
  type GhostName,
  type Ghosts,
} from './ghosts';

inject();
startPageflock();

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
<canvas id="ocean" aria-label="Vectide 3D jet ski racing game"></canvas>
<header class="masthead"><a class="wordmark" href="/" aria-label="Vectide home"><img src="/logo.svg" width="570" height="99" alt=""/></a><div class="header-right"><button id="sound" class="quiet" aria-pressed="false" aria-label="Sound"><svg class="speaker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M11 4 5 9H2v6h3l6 5Z"/><path class="speaker-waves" d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="speaker-muted" d="m15 9 6 6m0-6-6 6"/></svg><span id="sound-error" role="status"></span></button><button id="pause" class="quiet" aria-label="Pause" title="Pause (Esc)" hidden><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg></button></div></header>
<button id="title-gate" aria-label="Press any key to start" autofocus></button>
<main id="menu">
  <div id="menu-panels">
  <section id="menu-home" class="menu-screen is-active" aria-label="Main menu">
  <div class="hero"><h1><img src="/logo.svg" width="570" height="99" alt="Vectide"/></h1></div>
  <div class="home-actions"><p class="title-prompt" aria-hidden="true" data-keyboard="PRESS ANY KEY" data-touch="TAP TO START" data-gamepad="PRESS ANY BUTTON">PRESS ANY KEY</p><button id="open-setup" data-press="start" class="primary">RACE <svg width="34" height="24" viewBox="0 0 34 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m3 5 7 7-7 7m10-14 7 7-7 7m10-14 7 7-7 7"/></svg></button>
    <div class="multiplayer-launch"><button id="learn">LEARN TO RIDE</button><button id="help">CONTROLS</button><button id="host-online">HOST ONLINE</button><button id="join-online">JOIN ONLINE</button></div>
  </div></section>
  <section id="race-setup" class="menu-screen" aria-label="Race setup" data-mode="race" inert>
  <div class="launch"><div class="setup-scroll"><div class="setup-heading"><button id="setup-back" data-press="back" class="quiet" aria-label="Back to main menu" title="Back to main menu"><svg width="34" height="28" viewBox="0 0 34 28" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M29 14H6M16 4 6 14l10 10"/></svg></button><h2 id="setup-title">Choose a course</h2></div>
    <p id="chosen-course" class="course-name" aria-hidden="true"></p>
    ${courseCards('course')}
    <div class="setup-options">
      <div class="setup-option trial-only"><span aria-hidden="true">Ghost</span>${choice(
        'ghost',
        'Ghost',
        'difficulty-toggle',
        GHOST_NAMES.map((value) => ({
          value,
          html: `<span>${GHOSTS[value].label}<small></small></span>`,
          attributes: `style="--ghost: ${GHOSTS[value].color}"`,
        })),
      )}</div>
      <div class="setup-option race-only"><span aria-hidden="true">Rivals</span>${choice(
        'difficulty',
        'Rivals',
        'difficulty-toggle',
        ['easy', 'normal', 'expert'].map((value) => ({
          value,
          html: value[0].toUpperCase() + value.slice(1),
        })),
      )}</div>
      <div class="setup-option race-only"><span id="pickups-heading">Pickups</span>${toggle('pickups-toggle', 'pickups-heading')}</div>
      <div class="setup-option keyboard-only"><span id="setup-throttle-label">Auto throttle</span>${toggle('setup-throttle', 'setup-throttle-label', false)}</div>
      <div class="setup-option"><span aria-hidden="true">Color</span>${colorPicker('rider-color', 'Color')}</div>
    </div></div>
    <div class="launch-row">${choice('mode', 'Mode', 'mode-switch', [
      { value: 'race', html: 'RACE <small>6 riders, <span id="race-laps">3</span> laps</small>' },
      { value: 'trial', html: 'TIME TRIAL <small>Solo, 1 lap</small>' },
      { value: 'cup', html: `CUP <small>${TRACKS.length} races, points</small>` },
    ])}<button id="start" data-press="start" class="primary"><span id="start-label">START RACE</span><svg width="34" height="24" viewBox="0 0 34 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m3 5 7 7-7 7m10-14 7 7-7 7m10-14 7 7-7 7"/></svg></button></div>
  </div></section>
  </div>
  <footer class="menu-footer"><a class="creator-credit" href="https://thebuilder.dk/" target="_blank" rel="noopener noreferrer">by thebuilder.dk</a><button id="menu-sound" class="quiet"><svg class="speaker-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M11 4 5 9H2v6h3l6 5Z"/><path class="speaker-waves" d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/><path class="speaker-muted" d="m15 9 6 6m0-6-6 6"/></svg><span role="status">SOUND ON</span></button></footer>
</main>
<section id="hud" hidden aria-label="Race information">
  <div class="race-top"><strong id="position">1<span>/ 6</span></strong><div class="lap-info"><span class="label">Lap <b id="lap">1 / 3</b></span><strong id="timer">00:00.000</strong><span id="gap" hidden></span></div></div>
  <div id="checkpoint" class="checkpoint" role="img" aria-label="Next gate"><span id="direction" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="m5 12 7-7 7 7M5 20l7-7 7 7"/></svg></span></div>
  <div id="item-hud" class="item-slot" hidden><span class="item-tile" aria-hidden="true"></span><div><strong id="item-name" class="item-name" aria-hidden="true"></strong><small id="item-description"></small></div><kbd id="item-use" data-keyboard="Q" data-gamepad="LB" data-touch="USE">Q</kbd></div>
  <span id="item-announcement" class="sr-only" role="status"></span>
  <div id="notice" class="notice" role="status"></div>
  <div class="race-bottom"><div class="map-wrap"><canvas id="map" width="220" height="190" aria-label="Course map"></canvas></div><div class="speed"><em id="tow" aria-hidden="true">Slipstream</em><strong id="speed">0</strong><span>km/h</span><div class="speed-bar"><i id="speed-fill"></i></div></div></div>
  <div id="online-race-status" hidden></div>
  <div class="race-help" id="race-help"><span id="ride-keys"><kbd data-keyboard="R" data-touch="RESET button" data-gamepad="X">R</kbd> Reset <span class="keyboard-only"><kbd>T</kbd> Auto throttle</span> <kbd data-keyboard="E" data-touch="STUNT" data-gamepad="RB">E</kbd> Stunt, in any jump</span><span id="throttle-note" role="status"></span></div>
</section>
<div id="touch-controls" aria-label="Touch driving controls">
 <button data-touch-key="reset" hidden>${RESET_ICON}<span>RESET</span><small></small></button>
 <div class="touch-navigation"><div class="touch-stick-wrap"><button data-touch-key="stick" class="touch-stick" aria-label="Slide to steer and lean" aria-describedby="stick-help"><span class="stick-axis" aria-hidden="true"></span><span class="stick-thumb" aria-hidden="true"></span></button><span id="stick-help">STEER / LEAN</span></div></div>
 <div class="touch-actions"><button data-touch-key="item" class="item-slot" hidden aria-label="Use item"><span class="item-tile" aria-hidden="true"></span><b aria-hidden="true">USE</b><strong class="item-name" aria-hidden="true"></strong></button><div><button data-touch-key="brake">${DRIFT_ICON}DRIFT</button><button data-touch-key="flip">${STUNT_ICON}<span>STUNT</span><b>GO</b></button></div></div>
</div>
<div id="stunt-hud" aria-hidden="true" hidden></div>
<div id="threat" aria-hidden="true" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><path d="m4 15 8-8 8 8"/></svg></div>
<div id="stunt-announcement" class="sr-only" role="status" aria-atomic="true"></div>
<div id="lap-split" role="status" aria-live="polite" aria-atomic="true"></div>
<div id="course-intro" hidden><svg viewBox="-6 -6 212 172" fill="none" aria-hidden="true"><path id="course-intro-map" pathLength="1"/></svg><p id="course-intro-round"></p><h2 id="course-intro-name"></h2><p id="course-intro-laps"></p><p id="course-intro-skip" data-keyboard="Any key to skip" data-touch="Tap to skip" data-gamepad="Any button to skip">Any key to skip</p></div>
<div id="countdown" hidden aria-live="polite"></div>
<p id="start-tip" hidden data-keyboard="Press W on GO for a faster start" data-auto="Hold SPACE and let go on GO for a faster start" data-touch="Tap the GO button right on GO for a faster start" data-gamepad="Press RT on GO for a faster start">Press W on GO for a faster start</p>
<dialog id="pause-dialog"><h2 id="pause-title">Paused</h2><p id="pause-note"></p><div class="pause-volume">${volumeSlider('sounds-volume', 'Sounds')}${volumeSlider('music-volume', 'Music')}</div><button autofocus id="resume" class="primary">RESUME <svg width="34" height="24" viewBox="0 0 34 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m3 5 7 7-7 7m10-14 7 7-7 7m10-14 7 7-7 7"/></svg></button><button id="restart" data-press="start" class="secondary">RESTART RACE</button><button id="exit" data-press="back" class="quiet">BACK TO COURSES</button><button id="pause-help" class="quiet">CONTROLS</button></dialog>
${rideHelp}
${schoolHud}
<dialog id="results" aria-labelledby="result-title"><h2 id="result-title"></h2><div class="result-time" id="result-time"></div><div id="lap-results"></div><p id="best-result"></p><ol id="race-results" aria-label="Race positions" hidden></ol><button id="again" data-press="start" class="primary">RIDE AGAIN</button><button id="result-exit" data-press="back" class="quiet">BACK TO COURSES</button></dialog>
`;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const results = setupResults($<HTMLOListElement>('race-results'));
let mode: Mode | 'cup' = 'race';
let cup: Championship | undefined;
const settings = loadSettings();
const introElements = [
  ['.masthead', 0.03],
  ['.hero', 0.12],
  ['.home-actions', 0.18],
  ['.menu-footer', 0.23],
].map(([selector, at]) => ({
  element: document.querySelector<HTMLElement>(String(selector))!,
  at: Number(at),
}));
let atTitle = true;
function syncIntro(progress: number) {
  // A press during the reveal wants the menu, so the remaining stages stop holding it back.
  if (!atTitle) progress = 1;
  for (const { element, at } of introElements) {
    element.classList.add('intro-stage');
    element.classList.toggle('intro-visible', progress >= at);
    element.inert = progress < at;
  }
}
syncIntro(matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0);
let engine: Engine;
try {
  engine = new Engine($<HTMLCanvasElement>('ocean'), settings.color);
} catch (error) {
  syncIntro(1);
  document.body.classList.remove('at-title');
  $('title-gate').hidden = true;
  $('menu').innerHTML =
    '<div class="hero"><h1>Vectide needs WebGL</h1><p>Turn on hardware acceleration in your browser settings, then reload.</p></div>';
  throw error;
}
for (const channel of ['sounds', 'music'] as const)
  bindVolume(`${channel}-volume`, engine.audio.volumes[channel], (level) =>
    engine.audio.setVolume(channel, level),
  );
engine.atTitle = true;
const logoTide = new LogoTide(document.querySelector('.hero')!);
const touch = new TouchControls(engine, $('touch-controls'));
const title = new TitleGate(
  () => engine.audio.enter(),
  () => engine.audio.enabled,
  () => {
    atTitle = engine.atTitle = false;
    syncIntro(1);
    logoTide.hurry();
    engine.gesture('wave');
    $('open-setup').focus({ preventScroll: true });
  },
);
const controls = new Controls(engine, title);
setupPress((kind) => engine.audio.press(kind));
const pickupsToggle = toggleElement('pickups-toggle');
pickupsToggle.addEventListener('checkedchange', (event) => {
  engine.pickupsEnabled = event.detail.value;
  showBests();
});
// The same switch sits on the setup screen and under CONTROLS. T flips it while riding.
const throttleSwitches = ['setup-throttle', 'auto-throttle'].map(toggleElement);
let throttleNoteUntil = 0;
function setAutoThrottle(on: boolean) {
  engine.autoThrottle = on;
  for (const control of throttleSwitches) control.checked = on;
  controls.showKeys();
}
setAutoThrottle(!!settings.autoThrottle);
for (const control of throttleSwitches)
  control.addEventListener('checkedchange', (event) => {
    setAutoThrottle(event.detail.value);
    saveSettings({ autoThrottle: event.detail.value });
  });
window.addEventListener('keydown', (event) => {
  if (event.code !== 'KeyT' || event.repeat || event.ctrlKey || event.metaKey || event.altKey)
    return;
  if (!['countdown', 'racing', 'freeride'].includes(engine.state) || engine.onlineMenuOpen) return;
  if (document.querySelector('dialog[open]')) return;
  const on = !engine.autoThrottle;
  setAutoThrottle(on);
  saveSettings({ autoThrottle: on });
  throttleNoteUntil = performance.now() + 4000;
  $('throttle-note').textContent = on
    ? 'Auto throttle on. W and S lean, Space drifts.'
    : 'Auto throttle off. W rides, S drifts, Shift and C lean.';
});
/** The controls line covers the first straight, then clears the view. */
const HELP_SECONDS = 12;
const threatHud = new ThreatHud($('threat'));
const schoolCard = new SchoolHud();
const stuntHud = new StuntHud($('stunt-hud'), $('stunt-announcement'));
const pickupHud = new PickupHud(
  $('item-hud'),
  document.querySelector<HTMLButtonElement>('[data-touch-key="item"]')!,
  $('item-announcement'),
);
const checkpointGuide = new CheckpointGuide($('checkpoint'));
engine.onFrame = (now) => {
  controls.poll(now);
  courseIntro.update();
  threatHud.update(engine.threat);
  schoolCard.update(
    engine.school,
    ['countdown', 'racing'].includes(engine.state),
    engine.autoThrottle,
  );
  if (engine.school?.complete && ['countdown', 'racing'].includes(engine.state)) {
    engine.endSchool();
    $<HTMLDialogElement>('school-done').showModal();
  }
  stuntHud.update(
    engine.player,
    ['racing', 'freeride', 'paused'].includes(engine.state),
    engine.simulationTime,
  );
  pickupHud.update(
    engine.player,
    (engine.network?.items ?? engine.items).enabled && ['racing', 'paused'].includes(engine.state),
  );
};
engine.difficulty = settings.difficulty;
showChoice('difficulty', settings.difficulty);
onChoice('difficulty', (value) => {
  engine.difficulty = value as typeof engine.difficulty;
  saveSettings({ difficulty: engine.difficulty });
});
const showRiderColor = () => showColor('rider-color', loadSettings().color ?? 0);
showRiderColor();
onColor('rider-color', (color) => {
  engine.setRiderColor(color);
  saveSettings({ color });
});
/** Phones show the course itself above small cards, with its name in large type. */
function nameChosenCourse() {
  void showGhosts();
  const name = $('chosen-course'),
    card = $('course').querySelectorAll<HTMLElement>('ui-segmented-control-item')[selectedTrack];
  $('race-laps').textContent = String(courseStyle(TRACKS[selectedTrack].id).laps);
  name.style.setProperty('--course-accent', TRACKS[selectedTrack].accent);
  if (mode === 'cup') name.textContent = 'Every course';
  else
    name.replaceChildren(
      TRACKS[selectedTrack].name,
      card.querySelector('.course-best')!.cloneNode(true),
    );
}
/** Who the rider asked for, by course. Without a wish it is the next ghost they have not beaten. */
const ghostPicks: Record<string, GhostName | undefined> = {};
let ghostName: GhostName = 'mine';
let rideGhosts: Ghosts = {};
async function showGhosts() {
  if (mode !== 'trial') return;
  const course = TRACKS[selectedTrack].id,
    ghosts = await loadGhosts(course);
  if (course !== TRACKS[selectedTrack].id) return;
  $('ghost')
    .querySelectorAll<HTMLElementTagNameMap['ui-segmented-control-item']>(
      'ui-segmented-control-item',
    )
    .forEach((item, i) => {
      item.disabled = !ghosts[GHOST_NAMES[i]];
      item.querySelector('small')!.textContent = beaten(ghosts, GHOST_NAMES[i]) ? 'Beaten' : '';
    });
  showChoice('ghost', ghostPicks[course] ?? nextGhost(ghosts));
}
onChoice('ghost', (value) => (ghostPicks[TRACKS[selectedTrack].id] = value as GhostName));
/** Cup rounds are races, so they share those records. */
function showBests() {
  showBestLaps(
    $('course'),
    mode === 'trial' ? 'trial' : 'race',
    mode !== 'trial' && engine.pickupsEnabled,
  );
  nameChosenCourse();
}
let selectedTrack = 0;
const menuScreens = setupMenuScreens((screen) => {
  engine.showCraft = screen === 'setup';
  if (screen === 'setup') engine.gesture('rev');
  if (screen === 'setup') showBests();
});
showChoice('course', selectedTrack);
onChoice('course', (value) => {
  selectedTrack = Number(value);
  engine.selectTrack(selectedTrack);
  nameChosenCourse();
});
showChoice('mode', mode);
onChoice('mode', (value) => {
  mode = value as typeof mode;
  $('race-setup').dataset.mode = mode;
  // A cup rides every course, so there is nothing to pick.
  $('course').inert = mode === 'cup';
  $('setup-title').textContent = mode === 'cup' ? 'Ride every course' : 'Choose a course';
  pickupsToggle.disabled = mode === 'trial';
  pickupsToggle.checked = mode !== 'trial' && engine.pickupsEnabled;
  $('start-label').textContent =
    mode === 'trial' ? 'START TIME TRIAL' : mode === 'cup' ? 'START CUP' : 'START RACE';
  showBests();
});
let finishTimer: ReturnType<typeof setTimeout> | undefined;
let shownLaps = 0;
let splitUntil = 0;
function clearFinishPresentation() {
  clearTimeout(finishTimer);
  results.clear();
  stuntHud.clear();
  shownLaps = 0;
  splitUntil = 0;
  $('lap-split').classList.remove('is-visible');
}
function showRace() {
  clearFinishPresentation();
  void engine.audio.enter();
  document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
  $('menu').hidden = true;
  $('hud').hidden = false;
  $('pause').hidden = false;
  document.body.classList.add('playing');
  $('start').blur();
}
function learn() {
  showRace();
  cup = undefined;
  document.body.classList.add('schooling');
  $('restart').textContent = 'SKIP THIS STEP';
  engine.startSchool();
}
function leaveSchool() {
  document.body.classList.remove('schooling');
  $('restart').textContent = 'RESTART RACE';
}
async function start(flyover = true) {
  const trial = mode === 'trial';
  rideGhosts = trial ? await loadGhosts(engine.course.id) : {};
  ghostName = ghostPicks[engine.course.id] ?? nextGhost(rideGhosts);
  engine.ghost = rideGhosts[ghostName];
  engine.ghostColor = GHOSTS[ghostName].color;
  showRace();
  engine.start(trial ? 'trial' : 'race', flyover);
  if (flyover) courseIntro.show(engine.track, cup);
}
/** Each cup race loads its own course. */
function startRound() {
  const track = TRACKS[cup!.round];
  if (engine.course !== track) engine.selectTrack(cup!.round);
  start();
}
function again() {
  // Straight back to the grid. They have only just seen the course.
  if (!cup || engine.network) return start(false);
  if (cup.round < cup.rounds) {
    const s = engine.snapshot(),
      decided = cup.final;
    cup.count(finishingOrder(s));
    if (!decided) return startRound();
    const place = cup.standings().findIndex((r) => r.id === s.player.id) + 1;
    $('result-title').textContent =
      place === 1 ? 'You won the cup' : `You finished ${ordinal(place)} overall`;
    $('result-time').textContent = '';
    $('lap-results').replaceChildren();
    $('best-result').textContent = '';
    results.standings(cup, s.player.id);
    $('again').textContent = 'NEW CUP';
    $('results').scrollTop = 0;
    return;
  }
  cup = new Championship(TRACKS.length);
  startRound();
}
function menu(screen: 'home' | 'setup' = 'setup') {
  multiplayer.room.close();
  showRiderColor();
  leaveSchool();
  clearFinishPresentation();
  document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
  engine.menu();
  if (engine.course !== TRACKS[selectedTrack]) engine.selectTrack(selectedTrack);
  $('menu').hidden = false;
  $('hud').hidden = true;
  $('pause').hidden = true;
  $('countdown').hidden = $('start-tip').hidden = true;
  document.body.classList.remove('playing');
  menuScreens.show(screen, false);
}
$('start').onclick = () => {
  cup = mode === 'cup' ? new Championship(TRACKS.length) : undefined;
  if (cup) startRound();
  else start();
};
$('restart').onclick = () => {
  if (!engine.school) return start(false);
  engine.pause();
  engine.school.skip();
};
$('learn').onclick = $('school-again').onclick = learn;
$('school-skip').onclick = () => {
  engine.school?.skip();
  $('school-skip').blur();
};
$('school-race').onclick = () => menu('setup');
$('school-done').addEventListener('cancel', (event) => event.preventDefault());
$('again').onclick = again;
const exitRace = () => {
  if (engine.network && multiplayer.room.host) multiplayer.room.returnToLobby();
  else menu(engine.network || engine.school ? 'home' : 'setup');
};
$('exit').onclick = exitRace;
$('result-exit').onclick = exitRace;
$('pause').onclick = () => engine.pause();
$('resume').onclick = () => engine.pause();
setupRideHelp();
$('menu-sound').onclick = $('sound').onclick = async () => {
  if (!engine.audio.enabled || engine.audio.error) await engine.audio.start();
  else engine.audio.mute();
};
$<HTMLDialogElement>('pause-dialog').addEventListener('cancel', (e) => {
  e.preventDefault();
  if (engine.state === 'paused' || engine.onlineMenuOpen) engine.pause();
});
engine.onPause = () => {
  const dialog = $<HTMLDialogElement>('pause-dialog');
  if (engine.state === 'paused' || engine.onlineMenuOpen) {
    if (!dialog.open) dialog.showModal();
  } else dialog.close();
};
const map = $<HTMLCanvasElement>('map').getContext('2d')!;
function drawMap(s: Snapshot) {
  const points = s.track.points;
  const minX = Math.min(...points.map((p) => p.x)),
    maxX = Math.max(...points.map((p) => p.x)),
    minZ = Math.min(...points.map((p) => p.z)),
    maxZ = Math.max(...points.map((p) => p.z));
  const scale = Math.min(190 / (maxX - minX), 150 / (maxZ - minZ));
  // Centered, because the shade behind it is.
  const left = 110 - ((maxX - minX) * scale) / 2,
    top = 90 - ((maxZ - minZ) * scale) / 2;
  const x = (v: number) => left + (v - minX) * scale,
    z = (v: number) => top + (v - minZ) * scale;
  map.clearRect(0, 0, 220, 190);
  map.lineWidth = 8;
  map.strokeStyle = '#031015a8';
  map.beginPath();
  points.forEach((p, i) => (i === 0 ? map.moveTo(x(p.x), z(p.z)) : map.lineTo(x(p.x), z(p.z))));
  map.closePath();
  map.stroke();
  map.lineWidth = 2;
  map.strokeStyle = '#86faddda';
  map.stroke();
  for (const gate of s.track.gates) {
    map.fillStyle = '#f2fff9';
    map.fillRect(x(gate.x) - 1.5, z(gate.z) - 1.5, 3, 3);
  }
  if (s.ghost) {
    map.strokeStyle = GHOSTS[ghostName].color;
    map.beginPath();
    map.arc(x(s.ghost.x), z(s.ghost.z), 4, 0, Math.PI * 2);
    map.stroke();
  }
  // Only in the last lap, when it is on its way across.
  if (engine.spout.inland) {
    const { x: sx, z: sz } = engine.spout.position;
    map.strokeStyle = '#ff5b7f';
    map.beginPath();
    for (let a = 0; a < 15; a += 0.25)
      map.lineTo(x(sx) + Math.cos(a) * (1 + a * 0.55), z(sz) + Math.sin(a) * (1 + a * 0.55));
    map.stroke();
  }
  const gate = s.track.gates[s.player.nextGate];
  map.strokeStyle = '#ffbc57';
  map.lineWidth = 2;
  map.beginPath();
  map.arc(x(gate.x), z(gate.z), 6, 0, Math.PI * 2);
  map.stroke();
  s.racers
    .slice()
    .reverse()
    .filter((r) => !engine.network?.disconnected.has(r.id))
    .forEach((r) => {
      map.fillStyle = r.color;
      map.beginPath();
      if (r.id === s.player.id) {
        map.save();
        map.translate(x(r.x), z(r.z));
        map.rotate(-r.yaw);
        map.moveTo(0, 9);
        map.lineTo(-6, -6);
        map.lineTo(0, -3);
        map.lineTo(6, -6);
        map.closePath();
        map.strokeStyle = '#031015';
        map.stroke();
        map.restore();
      } else map.arc(x(r.x), z(r.z), 3, 0, Math.PI * 2);
      map.fill();
    });
}
engine.onUpdate = (s) => {
  multiplayer.update();
  results.update(s, engine.network?.disconnected, engine.network ? undefined : cup);
  syncIntro(engine.introStatus.progress);
  touch.sync(s);
  if (s.player.laps.length > shownLaps) {
    shownLaps = s.player.laps.length;
    const latest = s.player.laps[shownLaps - 1];
    const previous = s.player.laps[shownLaps - 2];
    const difference = previous === undefined ? undefined : Math.round((latest - previous) * 100);
    const comparison =
      difference === undefined || difference === 0 ? 'even' : difference < 0 ? 'faster' : 'slower';
    const delta =
      difference === undefined
        ? ''
        : `<span class="lap-split-delta"><strong>${difference === 0 ? '±' : difference < 0 ? '−' : '+'}${(Math.abs(difference) / 100).toFixed(2)}s</strong><small>${comparison.toUpperCase()}</small></span>`;
    $('lap-split').dataset.comparison = comparison;
    $('lap-split').innerHTML =
      `<span class="lap-split-label">LAP ${shownLaps}</span><strong class="lap-split-time">${formatTime(latest)}</strong>${delta}`;
    splitUntil = performance.now() + 3200;
  }
  $('lap-split').classList.toggle(
    'is-visible',
    ['racing', 'finished'].includes(s.state) && performance.now() < splitUntil,
  );
  const audio = engine.audio.status;
  if ($('sound-error').textContent !== audio.error) $('sound-error').textContent = audio.error;
  $('sound').setAttribute('aria-pressed', String(audio.enabled));
  $('sound').title = audio.enabled ? 'Mute' : 'Unmute';
  const soundLabel = audio.error || (audio.enabled ? 'SOUND ON' : 'SOUND OFF'),
    menuSound = $('menu-sound');
  menuSound.classList.toggle('is-muted', !audio.enabled);
  if (menuSound.lastElementChild!.textContent !== soundLabel)
    menuSound.lastElementChild!.textContent = soundLabel;
  if (s.state === 'menu') return;
  $('position').hidden = s.mode === 'trial';
  $('position').innerHTML = `${s.position}<span>/ ${s.racers.length}</span>`;
  $('position').setAttribute('aria-label', `Position ${s.position} of ${s.racers.length}`);
  const laps = s.mode === 'race' ? courseStyle(s.track.id).laps : 1;
  $('lap').textContent = `${Math.min(Math.max(s.player.lap, 1), laps)} / ${laps}`;
  $('timer').textContent = formatTime(s.time);
  $('gap').hidden = s.gap === undefined;
  if (s.gap !== undefined) {
    $('gap').textContent =
      `${GHOSTS[ghostName].label} ${s.gap < 0 ? '-' : '+'}${Math.abs(s.gap).toFixed(2)}`;
    $('gap').dataset.ahead = String(s.gap < 0);
  }
  $('speed').textContent = String(Math.round(s.speed));
  // Leave the upper portion of the gauge for boosted speeds.
  $('speed-fill').style.setProperty('--empty', `${100 - Math.min(s.speed / 1.6, 100)}%`);
  $('notice').textContent =
    s.player.recovery.phase === 'riding' && s.missed
      ? document.body.dataset.input === 'touch'
        ? 'MISSED GATE · TURN BACK'
        : document.body.dataset.input === 'gamepad'
          ? 'MISSED GATE · TURN BACK OR PRESS X'
          : 'MISSED GATE · TURN BACK OR PRESS R'
      : '';
  const go = s.state === 'racing' && s.time < 0.75;
  // Online the number waits for three, even when the rider is already on the grid.
  $('countdown').hidden = !(s.state === 'countdown' && s.countdown <= 3) && !go;
  $('countdown').textContent = go ? 'GO!' : String(Math.max(1, Math.ceil(s.countdown)));
  $('countdown').classList.toggle('go', go);
  $('start-tip').hidden = s.state !== 'countdown' || !!settings.startLearned;
  if (s.player.launched && !settings.startLearned) {
    settings.startLearned = true;
    saveSettings({ startLearned: true });
  }
  $('tow').style.opacity = s.player.boost > 0 || s.player.finished ? '0' : s.player.tow.toFixed(2);
  const throttleNote = performance.now() < throttleNoteUntil;
  $('race-help').classList.toggle('done', s.time > HELP_SECONDS && !throttleNote);
  // The note keeps its text while the line fades out.
  if (throttleNote || s.time <= HELP_SECONDS) {
    $('ride-keys').hidden = throttleNote;
    $('throttle-note').hidden = !throttleNote;
  }
  drawMap(s);
};
/** How the run compares with the ghost, and who rides along next. */
function showGhostResult(s: Snapshot) {
  const { label } = GHOSTS[ghostName],
    ahead = ghostTime(engine.ghost) - s.player.finishTime;
  if (!engine.ghost || ghostName === 'mine') return;
  let text = `The ${label} ghost was ${Math.abs(ahead).toFixed(2)} s ahead.`;
  if (ahead > 0) {
    ghostPicks[s.track.id] = undefined;
    const next = nextGhost({ ...rideGhosts, mine: readMine(s.track.id) });
    text = `You beat the ${label} ghost by ${ahead.toFixed(2)} s. Next up: ${next === 'mine' ? 'your own best lap' : GHOSTS[next].label}.`;
  }
  $('best-result').prepend(`${text} `);
}
const courseIntro = new CourseIntro(engine);
engine.onFinish = (s) => {
  engine.audio.finish();
  const best = Math.min(...s.player.laps),
    record = [
      s.track.id,
      engine.network ? 'online' : s.mode === 'race' ? 'race' : 'trial',
      (engine.network?.items ?? engine.items).enabled,
    ] as const;
  let previous = Infinity,
    saved = true;
  try {
    previous = readBest(...record);
    if (best < previous && !s.player.recovered) saveBest(...record, best);
    const ghost = s.player.recovered ? undefined : engine.recorder?.finish(s.player.finishTime);
    if (ghost) saveMine(s.track.id, ghost);
  } catch {
    saved = false;
  }
  $('result-title').textContent =
    s.mode === 'trial'
      ? 'Time trial'
      : s.position === 1
        ? 'You won'
        : `You finished ${ordinal(s.position)}`;
  $('again').textContent =
    !cup || engine.network
      ? 'RIDE AGAIN'
      : cup.final
        ? 'FINAL STANDINGS'
        : `NEXT: ${TRACKS[cup.round + 1].name}`;
  $('result-time').textContent = formatTime(s.time);
  $('lap-results').innerHTML = s.player.laps
    .map((t, i) => `<div><span>Lap ${i + 1}</span><strong>${formatTime(t)}</strong></div>`)
    .join('');
  $('best-result').textContent = s.player.recovered
    ? 'You reset during this run, so it does not count as a best lap.'
    : !saved
      ? 'This browser could not save your best lap.'
      : best < previous
        ? `New best lap, ${formatTime(best)}${Number.isFinite(previous) ? `. ${(previous - best).toFixed(2)} s faster` : ''}`
        : `Best lap ${formatTime(previous)}. You were ${(best - previous).toFixed(2)} s off.`;
  if (s.mode === 'trial' && !s.player.recovered) showGhostResult(s);
  finishTimer = setTimeout(() => {
    if (engine.state === 'finished') {
      $<HTMLDialogElement>('results').showModal();
      // Focus lands on the button at the end, which scrolls short screens past the result.
      $('results').scrollTop = 0;
    }
  }, 1800);
};
const multiplayer = setupMultiplayer(
  engine,
  (race) => {
    showRace();
    engine.startNetwork(race);
    courseIntro.show(engine.track);
  },
  () => menu('home'),
  () => {
    clearFinishPresentation();
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
    $('hud').hidden = true;
    $('pause').hidden = true;
    $('countdown').hidden = $('start-tip').hidden = true;
    document.body.classList.remove('playing');
  },
);
engine.onRender = () => {
  multiplayer.render();
  checkpointGuide.render(engine);
};
// Read-only diagnostics support reproducible browser verification without altering race state.
Object.defineProperty(window, '__vectide', {
  get: () =>
    structuredClone({
      ...engine.snapshot(),
      pickups: {
        enabled: (engine.network?.items ?? engine.items).enabled,
        boxes: (engine.network?.items ?? engine.items).boxes,
        ...(engine.network?.items ?? engine.items).state,
      },
      multiplayer: {
        phase: multiplayer.room.phase,
        host: multiplayer.room.host,
        slot: multiplayer.room.slot,
        members: multiplayer.room.members,
        pendingInputs: engine.network?.pendingCount ?? 0,
      },
      rider: engine.riderPose,
      audio: engine.audio.status,
      intro: engine.introStatus,
      sprayCount: engine.sprayCount,
      renderer: engine.renderer.info.render,
      checkpointGuide: checkpointGuide.state,
    }),
});

multiplayer.joinFromLink(() => title.enter(true));
