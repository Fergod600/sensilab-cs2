import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // o commit do deploy (a Vercel informa) vai no arquivo de feedback, para saber qual lógica gerou a sugestão
  envPrefix: ['VITE_', 'VERCEL_GIT_COMMIT_SHA'],
  // three.js sozinho tem ~530 kB minificado e já fica num chunk separado (carregado sob demanda)
  build: { chunkSizeWarningLimit: 700 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
