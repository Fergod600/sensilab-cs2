import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // three.js sozinho tem ~530 kB minificado e já fica num chunk separado (carregado sob demanda)
  build: { chunkSizeWarningLimit: 700 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
