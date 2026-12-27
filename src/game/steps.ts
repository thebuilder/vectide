/**
 * Long work, split where it can pause. It yields WAIT when only the GPU has something left to do.
 */
export type Steps<T> = Generator<typeof WAIT | void, T>;
export const WAIT = 'wait';

/** Do all of it now. Only for steps that never wait. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}
