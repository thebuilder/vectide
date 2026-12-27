const SLOW_FPS = 48,
  PATIENCE = 3,
  STEP = 0.8;

/**
 * Lowers the render scale when the frame rate stays low. It never climbs back during a visit:
 * the scale that caused the slowdown would only cause it again.
 */
export class AdaptiveResolution {
  private slow = 0;
  constructor(
    private ratio: number,
    private readonly floor = Math.min(ratio, 0.75),
  ) {}
  get value() {
    return this.ratio;
  }
  /** Call once a second with the measured rate. Returns true when the scale changed. */
  sample(fps: number): boolean {
    this.slow = fps < SLOW_FPS ? this.slow + 1 : 0;
    if (this.slow < PATIENCE || this.ratio <= this.floor) return false;
    this.slow = 0;
    this.ratio = Math.max(this.floor, this.ratio * STEP);
    return true;
  }
}
