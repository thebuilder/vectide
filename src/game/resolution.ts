const SLOW_FPS = 48,
  PATIENCE = 3,
  STEP = 0.8;

/**
 * Drops antialiasing, then the render scale, when the frame rate stays low. Neither comes back
 * during a visit: the setting that caused the slowdown would only cause it again.
 */
export class AdaptiveResolution {
  /** Samples per pixel. Cheap on most GPUs, but the largest single cost on the weakest ones. */
  samples = 4;
  private slow = 0;
  constructor(
    private ratio: number,
    private readonly floor = Math.min(ratio, 0.75),
  ) {}
  get value() {
    return this.ratio;
  }
  /** Call once a second with the measured rate. Returns true when a setting changed. */
  sample(fps: number): boolean {
    this.slow = fps < SLOW_FPS ? this.slow + 1 : 0;
    if (this.slow < PATIENCE || (!this.samples && this.ratio <= this.floor)) return false;
    this.slow = 0;
    if (this.samples) this.samples = 0;
    else this.ratio = Math.max(this.floor, this.ratio * STEP);
    return true;
  }
}
