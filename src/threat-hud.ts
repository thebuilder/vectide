import type { Threat } from './game/threat';

/** One red marker at the screen edge, on the side the torpedo is coming from. */
export class ThreatHud {
  constructor(private readonly root: HTMLElement) {}
  update(threat: Threat | undefined) {
    this.root.hidden = !threat;
    if (!threat) return;
    const near = 1 - Math.min(1, threat.distance / 75);
    this.root.style.setProperty('--side', Math.sin(threat.bearing).toFixed(3));
    this.root.style.setProperty('--rise', Math.max(0, Math.cos(threat.bearing)).toFixed(3));
    this.root.style.setProperty('--turn', `${threat.bearing.toFixed(3)}rad`);
    this.root.style.setProperty('--near', near.toFixed(3));
  }
}
