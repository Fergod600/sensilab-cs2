import { defineConfig } from 'vitest/config';

/** Experimentos de simulação (lentos): npx vitest run -c vitest.sim.config.ts */
export default defineConfig({
  test: {
    include: ['sim/**/*.sim.ts'],
    environment: 'node',
    testTimeout: 0,
    disableConsoleIntercept: true,
  },
});
