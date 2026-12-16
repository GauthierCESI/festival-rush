import { defineConfig } from 'vitest/config';

// Tests d'intégration : nécessitent un PostgreSQL joignable via DATABASE_URL.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.integration.test.ts'],
    // Une seule base partagée : on évite l'exécution parallèle des fichiers.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
