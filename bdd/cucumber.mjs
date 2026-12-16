// Configuration Cucumber.js — step definitions TypeScript chargées via `tsx`.
// bdd/support/register-tsx.mjs (importé en premier) enregistre tsx avant les fichiers .ts.
// Lancer : npm run test:bdd   (APP_URL=http://localhost:8080 par défaut)
export default {
  paths: ['bdd/features/**/*.feature'],
  import: ['bdd/support/register-tsx.mjs', 'bdd/support/world.ts', 'bdd/steps/**/*.ts'],
  format: ['progress', 'html:reports/bdd/cucumber-report.html'],
  formatOptions: { snippetInterface: 'async-await' },
};
