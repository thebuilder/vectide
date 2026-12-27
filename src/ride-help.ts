export const rideHelp = `
<dialog id="help-dialog" aria-labelledby="help-title">
  <h2 id="help-title" tabindex="-1" autofocus>Controls</h2>
  <p class="help-objective">Ride between each pair of glowing buoys, in order. The amber chevrons mark the next gate.</p>
  <dl>
    <dt data-keyboard="W / ↑" data-touch="AUTOMATIC" data-gamepad="RT">W / ↑</dt><dd>Throttle</dd>
    <dt data-keyboard="A D / ← →" data-touch="SLIDE STICK" data-gamepad="LEFT STICK">A D / ← →</dt><dd>Steer</dd>
    <dt data-keyboard="S / SPACE" data-touch="BRAKE" data-gamepad="LT">S / SPACE</dt><dd>Brake. Hold it in a turn to drift.</dd>
    <dt data-keyboard="SHIFT / C" data-touch="STICK ↓ / ↑" data-gamepad="STICK ↓ / ↑">SHIFT / C</dt><dd>Lean back / lean forward</dd>
    <dt data-keyboard="Q" data-touch="USE" data-gamepad="LB">Q</dt><dd>Use a pickup</dd>
    <dt data-keyboard="HOLD E" data-touch="HOLD STUNT" data-gamepad="HOLD RB">HOLD E</dt><dd>Get ready for a stunt</dd>
    <dt data-keyboard="R" data-touch="RESET" data-gamepad="X">R</dt><dd>Return to the last gate. A run with a reset does not count as a best lap.</dd>
  </dl>
  <details><summary>Going faster</summary>
    <p>Open the throttle just as the count reaches GO for a start boost. The closer you hit it, the longer it lasts. On a phone the throttle is automatic, so hold BRAKE and let go on GO. The brake works the same way on a keyboard or gamepad.</p>
    <p>Ride in the wake of a rival, up to 20 meters behind, and their slipstream pulls you along faster than you can go alone. It builds in about a second and lasts a moment after you pull out, so use it to pass.</p>
  </details>
  <details><summary>Jumps and stunts</summary>
    <p>Waves and ramps launch you. Lean back just before a crest to go higher. In the air, leaning back floats the craft a little longer and leaning forward brings it down sooner. Match the slope you land on. Too far forward and the bow dives, too far back and the stern bounces.</p>
    <p>For a stunt, hold the stunt button before takeoff and let go in the air. Then lean to flip or steer to spin. Keep holding the direction for more turns, and let go of it when the craft is nearly level.</p>
    <p>Landing a flip or a full spin facing forward gives a boost, longer for each extra turn and for a level landing. A crooked landing costs speed. Landing upside down throws you off, and you swim back to the craft.</p>
  </details>
  <button id="close-help" class="primary">CLOSE</button>
</dialog>`;

export function setupRideHelp() {
  const dialog = document.getElementById('help-dialog') as HTMLDialogElement;
  const heading = document.getElementById('help-title')!;
  let origin: HTMLElement | undefined;
  for (const id of ['help', 'pause-help']) {
    const button = document.getElementById(id)!;
    button.onclick = () => {
      origin = button;
      dialog.querySelectorAll('details').forEach((section) => (section.open = false));
      dialog.showModal();
      dialog.scrollTop = 0;
      heading.focus({ preventScroll: true });
    };
  }
  document.getElementById('close-help')!.onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (origin?.getClientRects().length && !origin.closest('[hidden],[inert]'))
      origin.focus({ preventScroll: true });
  });
}
