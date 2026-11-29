import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts'],
      exclude: ['src/engine/**/*.test.ts', 'src/engine/test-utils.ts', 'src/engine/index.ts'],
      reporter: ['text-summary', 'text'],
      // Phase 0 exit: engine line coverage of at least 95%, enforced in CI.
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
});
