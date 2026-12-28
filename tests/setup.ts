import { afterEach } from 'vitest';

// Race simulations never wait for anything. Without a pause between them a long file looks stuck,
// and Vitest gives up on it after a minute.
afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));
