import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    restoreMocks: true,
    unstubEnvs: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.ts'],
      // Points d'entrée « process » (bootstrap serveur, CLI) : couverts par l'intégration / l'E2E.
      exclude: ['src/server.ts', 'src/infrastructure/db/reset.ts', 'src/domain/types.ts'],
    },
  },
});
