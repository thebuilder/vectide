import type { Racer } from './physics';
import type { Point, Track } from './tracks';
import { blocksSluice, sluiceOutline } from './sluice';
import { hullPoints, polygonContact } from './hull-contact';
import { deflect } from './deflection';
/** The same convex shore outline is used by terrain rendering and hull collision. */
export function collideTerrain(r: Racer, track: Track, water = 0): void {
  for (const sluice of track.sluices ?? [])
    if (blocksSluice(r, sluice, water)) bounce(r, sluiceOutline(sluice));
  for (const land of track.land) {
    if (r.y - 0.4 > land.height) continue;
    const radius = Math.max(...land.outline.map((p) => Math.hypot(p.x - land.x, p.z - land.z)));
    if (Math.hypot(r.x - land.x, r.z - land.z) > radius + 2.3) continue;
    bounce(r, land.outline);
  }
}
function bounce(r: Racer, outline: Point[]) {
  const contact = polygonContact(hullPoints(r), outline);
  if (!contact) return;
  r.x -= contact.x * (contact.depth + 0.005);
  r.z -= contact.z * (contact.depth + 0.005);
  const into = r.vx * contact.x + r.vz * contact.z;
  if (into > 0) {
    r.vx -= into * 1.25 * contact.x;
    r.vz -= into * 1.25 * contact.z;
    r.body.impact = Math.max(r.body.impact, Math.min(12, into * 0.5));
    deflect(r, contact.x, contact.z, into);
  }
}
