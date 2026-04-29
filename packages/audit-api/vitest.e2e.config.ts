import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    globals:          true,
    environment:      'node',
    testTimeout:      60_000,
    hookTimeout:      60_000,
    include:          ['test/e2e/**/*.test.ts'],
    pool:             'threads',
    poolOptions: {
      threads: { singleThread: true },   // run all e2e tests in one thread
    },
  },
});
