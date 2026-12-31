import { courseCards } from '../course-cards';
import type { Engine } from '../game/engine';
import { TRACKS } from '../game/tracks';
import type { NetworkRace } from './race';
import { Room } from './room';
import { COLORS } from '../game/colors';
import { onChoice, showChoice, toggle, toggleElement } from '../choice';
import { colorPicker, onColor, showColor } from '../color-picker';
import { loadSettings, saveSettings } from '../settings';
import { cleanName, defaultRacerName } from './protocol';

/** Round trips beyond this visibly delay contact with other riders. */
const SLOW_PING = 180;

export function setupMultiplayer(
  engine: Engine,
  begin: (race: NetworkRace) => void,
  exit: () => void,
  backToLobby: () => void,
) {
  const room = new Room();
  const dialog = document.createElement('dialog');
  dialog.id = 'online-dialog';
  dialog.setAttribute('aria-labelledby', 'online-title');
  dialog.innerHTML = `<h2 id="online-title">Join a room</h2>
    <form id="join-form"><div id="online-entry"><label>Racer name<input id="racer-name" maxlength="20" autocomplete="nickname" placeholder="RACER"></label>
    <label>Room code<input id="join-code" maxlength="8" minlength="8" pattern="[A-Za-z2-9]{8}" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><button id="join-room" class="primary">JOIN ROOM</button></div></form>
    <p id="online-status" role="status"></p><button id="cancel-online" data-press="back" class="quiet">BACK</button>`;
  const lobby = document.createElement('section');
  lobby.id = 'online-lobby';
  lobby.hidden = true;
  lobby.setAttribute('aria-label', 'Multiplayer lobby');
  lobby.innerHTML = `<div class="lobby-heading"><div class="lobby-navigation"><div class="lobby-back"><button id="leave-room" data-press="back" class="quiet" aria-label="Leave room" title="Leave room"><svg width="34" height="28" viewBox="0 0 34 28" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M29 14H6M16 4 6 14l10 10"/></svg></button></div><section class="room-code-panel" aria-label="Share room"><span class="room-code-label">Room code</span><div class="room-code-row"><input id="room-code" readonly aria-label="Share this room code"><button id="copy-room" class="quiet" aria-label="Copy room join link" aria-live="polite">COPY</button></div><span class="room-address">vectide.thebuilder.dk</span><input id="room-link" readonly hidden aria-label="Room join link"></section></div><div id="practice-controls" hidden><h2>Free ride</h2><button id="leave-practice" data-press="back" class="quiet">BACK TO LOBBY</button></div></div>
    <div id="lobby-labels" aria-hidden="true"></div>
    <div class="lobby-bottom"><section id="room-courses" aria-label="Room course"><div class="course-heading"><span id="room-course-heading">Course</span></div>${courseCards('room-course')}</section>
    <div class="lobby-panel"><div class="lobby-crew"><span id="room-count"></span><ol id="room-racers" aria-label="Racers in room"></ol><div class="room-pickups"><span id="room-pickups-label">Pickups</span>${toggle('room-pickups', 'room-pickups-label')}</div></div>
    <div class="lobby-settings"><label>Your name<input id="profile-name" maxlength="20" autocomplete="nickname" placeholder="RACER"></label>
    <div class="lobby-color"><span aria-hidden="true">Craft color</span>${colorPicker('room-color', 'Craft color')}</div>
    </div>
    <div class="lobby-launch"><p id="lobby-status" role="status"></p><div class="lobby-actions"><button id="enter-practice" class="secondary">FREE RIDE</button><button id="start-room" data-press="start" class="primary">START RACE <svg width="26" height="20" viewBox="0 0 34 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="m3 5 7 7-7 7m10-14 7 7-7 7m10-14 7 7-7 7"/></svg></button></div></div></div></div>`;
  document.body.append(dialog, lobby);
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const input = (id: string) => el<HTMLInputElement>(id);
  const button = (id: string) => el<HTMLButtonElement>(id);
  const joinLink = () => {
    const url = new URL('https://vectide.thebuilder.dk/');
    url.searchParams.set('join', room.code);
    return url.href;
  };
  const status = el('online-status');
  const mobileHeader = matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse)');
  const placeHeaderActions = () => {
    const leave = button('leave-room');
    if (mobileHeader.matches) document.querySelector('.masthead')!.prepend(leave);
    else lobby.querySelector('.lobby-back')!.append(leave);
    const back = button('leave-practice');
    if (mobileHeader.matches) document.querySelector('.masthead')!.prepend(back);
    else el('practice-controls').append(back);
  };
  mobileHeader.addEventListener('change', placeHeaderActions);
  placeHeaderActions();
  button('leave-room').hidden = true;
  let entryAction = 'join-online';
  let name = '';
  let colorOffered = false;
  const show = () => {
    if (!dialog.open) dialog.showModal();
  };
  const hideLobby = () => {
    colorOffered = false;
    lobby.hidden = true;
    document.body.classList.remove('in-lobby', 'in-free-ride');
    el('practice-controls').hidden = true;
    button('leave-practice').hidden = true;
    button('leave-room').hidden = true;
  };
  const positionLabels = () => {
    if (room.phase === 'lobby') {
      for (const position of engine.lobbyLabels()) {
        const label = lobby.querySelector<HTMLElement>(`[data-slot="${position.id}"]`);
        if (label) {
          label.hidden = !position.visible;
          label.style.transform = `translate3d(${position.x}vw, ${position.y}vh, 0) translate(-50%, -100%)`;
        }
      }
    }
  };
  /** Tells the camera which part of the screen the riders have to themselves. */
  const measurePanels = () => {
    engine.lobbyPanels = [
      ...lobby.querySelectorAll('.room-code-panel, #room-courses, .lobby-panel'),
    ]
      .map((panel) => panel.getBoundingClientRect())
      .filter((box) => box.width && box.height)
      .map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
  };
  const panels = new ResizeObserver(measurePanels);
  for (const panel of [lobby, ...lobby.querySelectorAll('.room-code-panel, .lobby-bottom')])
    panels.observe(panel);
  const refresh = () => {
    const inLobby = room.phase === 'lobby';
    lobby.hidden = !inLobby;
    document.body.classList.toggle('in-lobby', inLobby);
    const practicing = inLobby && room.riding.includes(room.slot);
    document.body.classList.toggle('in-free-ride', practicing);
    el('practice-controls').hidden = !practicing;
    button('leave-practice').hidden = !practicing;
    button('leave-room').hidden = !inLobby || practicing;
    el('online-entry').hidden = room.phase !== 'idle';
    if (inLobby) {
      if (engine.state !== 'lobby' && engine.state !== 'freeride') backToLobby();
      dialog.close();
      el('menu').hidden = true;
      const wasPracticing = engine.state === 'freeride';
      measurePanels();
      engine.showLobby(room.practice!, room.members);
      lobby.querySelector<HTMLElement>('.lobby-bottom')!.hidden = practicing;
      document.body.classList.toggle('playing', practicing);
      el('hud').hidden = !practicing;
      if (practicing !== wasPracticing) {
        if (practicing) (document.activeElement as HTMLElement)?.blur();
        else button('enter-practice').focus();
      }
      const pickups = toggleElement('room-pickups');
      pickups.disabled = !room.host;
      pickups.checked = room.pickups;
      input('room-code').value = room.code;
      input('room-link').value = joinLink();
      button('copy-room').textContent = 'COPY';
      showChoice('room-course', room.track);
      (el('room-course') as HTMLElementTagNameMap['ui-segmented-control']).disabled = !room.host;
      el('room-course-heading').textContent = room.host
        ? `Course: ${TRACKS[room.track].name}`
        : `Course: ${TRACKS[room.track].name}, chosen by the host`;
      button('start-room').hidden = !room.host;
      button('start-room').disabled = room.members.length < 2;
      el('room-count').textContent =
        `${room.members.length} ${room.members.length === 1 ? 'racer' : 'racers'}`;
      const member = room.members.find((m) => m.slot === room.slot)!;
      input('profile-name').placeholder = defaultRacerName(member.slot);
      if (document.activeElement !== input('profile-name')) input('profile-name').value = name;
      showColor('room-color', member.color);
      if (!colorOffered) {
        colorOffered = true;
        // Bring the color chosen for solo races, unless someone here already rides in it.
        const { color } = loadSettings();
        if (color !== undefined && room.members.every((m) => m.color !== color))
          room.setProfile(member.name, color);
      }
      el('room-racers').replaceChildren(
        ...room.members.map((member) => {
          const li = document.createElement('li');
          li.style.setProperty('--craft-color', COLORS[member.color]);
          li.textContent = `${member.name}${member.slot === 0 ? ' (host)' : ''}${room.riding.includes(member.slot) ? ' (riding)' : ''}`;
          return li;
        }),
      );
      el('lobby-labels').replaceChildren(
        ...room.members
          .filter((member) => member.slot !== room.slot)
          .map((member) => {
            const label = document.createElement('span');
            label.dataset.slot = String(member.slot);
            label.style.setProperty('--craft-color', COLORS[member.color]);
            label.textContent = `${member.name}${room.riding.includes(member.slot) ? ' (riding)' : ''}`;
            return label;
          }),
      );
      positionLabels();
      el('lobby-status').textContent = !room.signalingConnected
        ? 'Reconnecting. New racers cannot join until this finishes.'
        : room.host
          ? room.members.length < 2
            ? 'Send the join link to at least one more racer.'
            : ''
          : 'Waiting for the host to start.';
    }
    status.textContent = room.phase === 'connecting' ? 'Connecting…' : '';
  };
  room.onChange = refresh;
  room.onRace = (race) => {
    dialog.close();
    hideLobby();
    begin(race);
  };
  room.onEnd = (reason) => {
    hideLobby();
    exit();
    show();
    status.textContent = reason;
  };
  button('host-online').onclick = () => {
    entryAction = 'host-online';
    el('online-title').textContent = 'Creating a room';
    show();
    void engine.audio.enter();
    room.track = TRACKS.indexOf(engine.course);
    void room.open(true, name);
  };
  button('join-online').onclick = () => {
    entryAction = 'join-online';
    el('online-title').textContent = 'Join a room';
    input('racer-name').value = name;
    status.textContent = '';
    show();
    input('join-code').focus();
  };
  el<HTMLFormElement>('join-form').onsubmit = (event) => {
    event.preventDefault();
    void engine.audio.enter();
    name = cleanName(input('racer-name').value);
    void room.open(false, name, input('join-code').value);
  };
  input('profile-name').onchange = () => {
    name = cleanName(input('profile-name').value);
    room.setProfile(name, room.members.find((m) => m.slot === room.slot)!.color);
  };
  input('profile-name').onkeydown = (event) => {
    if (event.key === 'Enter') input('profile-name').blur();
  };
  onColor('room-color', (color) => {
    room.setProfile(input('profile-name').value, color);
    saveSettings({ color });
    engine.setRiderColor(color);
  });
  button('copy-room').onclick = async () => {
    try {
      await navigator.clipboard.writeText(joinLink());
      input('room-link').hidden = true;
      button('copy-room').textContent = 'COPIED';
      button('copy-room').blur();
    } catch {
      const link = input('room-link');
      link.hidden = false;
      link.focus();
      link.select();
      el('lobby-status').textContent = 'Select and copy the join link below the room code.';
    }
  };
  onChoice('room-course', (value) => room.setTrack(Number(value)));
  toggleElement('room-pickups').addEventListener('checkedchange', (event) =>
    room.setPickups(event.detail.value),
  );
  button('start-room').onclick = () => room.start();
  button('enter-practice').onclick = () => room.setRiding(true);
  button('leave-practice').onclick = () => room.setRiding(false);
  engine.onLeavePractice = () => room.setRiding(false);
  const leave = () => {
    dialog.close();
    hideLobby();
    exit();
    button(entryAction).focus();
  };
  button('leave-room').onclick = leave;
  button('cancel-online').onclick = leave;
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    leave();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && room.host && (room.phase === 'racing' || room.phase === 'loading'))
      room.close('The host tab was hidden. Keep it visible and create a new room.');
  });
  window.addEventListener('pagehide', () => room.close());
  refresh();
  return {
    room,
    joinFromLink(beforeJoin: () => void) {
      const url = new URL(window.location.href);
      const code = url.searchParams.get('join');
      if (code === null) return;
      // Consume the invitation once so leaving or reloading cannot rejoin by surprise.
      url.searchParams.delete('join');
      window.history.replaceState(window.history.state, '', url);
      beforeJoin();
      button('join-online').click();
      input('join-code').value = code.trim().toUpperCase();
      // No audio until a gesture; the name remains editable after joining the lobby.
      void room.open(false, name, code);
    },
    render: positionLabels,
    update() {
      const online = !!engine.network && !engine.track.practiceRadius;
      if (!online) document.getElementById('online-race-status')!.hidden = true;
      document.getElementById('restart')!.hidden = online;
      document.getElementById('again')!.hidden = online;
      for (const id of ['exit', 'result-exit'])
        document.getElementById(id)!.textContent = online
          ? room.host
            ? 'RETURN TO LOBBY'
            : 'LEAVE RACE'
          : engine.school
            ? 'BACK TO MENU'
            : 'BACK TO COURSES';
      document.getElementById('pause-title')!.textContent = online ? 'Race menu' : 'Paused';
      document.getElementById('pause-note')!.textContent = online
        ? room.host
          ? 'The race keeps running. Returning to the lobby ends it for everyone.'
          : 'The race keeps running while this menu is open.'
        : '';
      if (!online) return;
      // Only trouble is worth space on the water. A normal connection says nothing.
      const disconnected = room.members.filter((m) => !m.connected).length;
      const trouble = [
        room.phase === 'loading' && 'Waiting for racers to load',
        disconnected && `${disconnected} disconnected`,
        !room.host && room.ping > SLOW_PING && `Slow connection, ${room.ping} ms`,
      ].filter(Boolean);
      const line = document.getElementById('online-race-status')!;
      line.hidden = !trouble.length;
      line.textContent = trouble.join('. ');
    },
  };
}
