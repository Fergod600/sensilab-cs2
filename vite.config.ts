import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  // o commit do deploy (a Vercel informa) vai no arquivo de feedback, para saber qual lógica gerou a sugestão
  envPrefix: ['VITE_', 'VERCEL_GIT_COMMIT_SHA'],
  // páginas: o app e os textos de privacidade e termos
  build: { rollupOptions: { input: { main: 'index.html', privacidade: 'privacidade.html', termos: 'termos.html' } } },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
