/** How the picture on a course card is taken. Distances in meters. */
export interface CourseShot {
  /** Where the rider starts: x, z and heading in degrees. */
  at: [x: number, z: number, heading: number];
  /** How long to ride before the shutter opens. */
  seconds: number;
  /** The gate this rider is on the way to. It decides which turn sign is up. */
  gate?: number;
  /** Camera position and target, from the rider: ahead, above the sea, and to the side. */
  camera: [ahead: number, up: number, side: number];
  look: [ahead: number, up: number, side: number];
  /** Vertical angle of view in degrees. A smaller one brings the background closer. */
  fov: number;
}

/**
 * One shot per course, by its id. Keep the lower left corner calm, because the name goes there, and
 * put the rider and the showpiece above it and to the right.
 */
export const COURSE_SHOTS: Record<string, CourseShot> = {
  // Straight at the sun, with the coastal arch on the right.
  palms: {
    at: [30, -134, 80],
    seconds: 1.2,
    camera: [-9, 1.8, -2.6],
    look: [30, 3.4, -5.5],
    fov: 45,
  },
  // Through the finish arch as the dragon comes down behind it.
  harbor: {
    at: [0, 44, 180],
    seconds: 1.2,
    camera: [-9, 1.7, -3],
    look: [30, 11, -2],
    fov: 58,
  },
  // Off the line, with the waterspout ahead.
  storm: {
    at: [-112, -55, 0],
    seconds: 2,
    camera: [-9, 1.8, -2.6],
    look: [30, 6, -8],
    fov: 48,
  },
  // In the air off the third ramp, facing the falls.
  spillway: {
    at: [0, -225, 180],
    gate: 1,
    seconds: 2.1,
    camera: [-14, 4, -3],
    look: [60, 15, -7],
    fov: 38,
  },
  // Along the glacier, under the aurora.
  floes: {
    at: [6, -45, 184],
    seconds: 2.3,
    camera: [-9, 1.7, -2.8],
    look: [30, 7.5, -4],
    fov: 58,
  },
  // Off a wave in the tide race, with the bridge ahead and the starlings above it.
  estuary: {
    at: [-20, -48, 180],
    seconds: 2.5,
    camera: [-9, 1.8, -3.2],
    look: [30, 7.5, -2],
    fov: 56,
  },
};
