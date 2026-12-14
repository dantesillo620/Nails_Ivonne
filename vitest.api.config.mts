import { defineConfig } from 'vitest/config';

// Pruebas de la API (api/_lib/pruebas). Las del sitio Angular corren con `npm test`.
export default defineConfig({
  test: {
    include: ['api/_lib/pruebas/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
