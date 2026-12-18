import { defineConfig } from 'vitest/config';

// Tests d'intégration : PostgreSQL réel et ISOLÉ (`npm run db:test:up` à la racine, port 5433).
// Les tests vident les tables : on refuse toute base dont le nom ne se termine pas par `_test`.
const DEFAULT_TEST_DATABASE_URL = 'postgres://festival:festival@localhost:5433/festival_rush_test';
const databaseUrl = process.env.DATABASE_URL || DEFAULT_TEST_DATABASE_URL;
const databaseName = new URL(databaseUrl).pathname.slice(1);
if (!databaseName.endsWith('_test')) {
  throw new Error(`Base « ${databaseName} » refusée : les tests d'intégration exigent une base *_test isolée.`);
}

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.integration.test.ts'],
    env: { DATABASE_URL: databaseUrl },
    // Une seule base partagée : on évite l'exécution parallèle des fichiers.
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
});
