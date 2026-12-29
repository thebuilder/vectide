import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Loading the game anew for each file took longer than most of the tests in it.
    isolate: false,
  },
});
