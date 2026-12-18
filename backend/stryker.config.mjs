// @ts-check
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  packageManager: 'npm',
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.config.ts',
  },
  // Règles métier pures (src/domain) + orchestration du cas d'usage, qui porte l'ordre des contrôles §6.4.
  // Périmètre élargi en Mission 4 (jamais réduit) : voir reports/mutation.md.
  mutate: ['src/domain/**/*.ts', '!src/domain/types.ts', 'src/application/reservationService.ts'],
  coverageAnalysis: 'perTest',
  reporters: ['clear-text', 'progress', 'html', 'json'],
  htmlReporter: {
    fileName: 'reports/mutation/index.html',
  },
  jsonReporter: {
    fileName: 'reports/mutation/mutation.json',
  },
  ignorePatterns: ['dist', 'coverage', 'reports'],
  tempDirName: '.stryker-tmp',
  cleanTempDir: true,
  thresholds: { high: 80, low: 60, break: null },
};

export default config;
