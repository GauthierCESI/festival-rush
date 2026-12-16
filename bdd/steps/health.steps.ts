import assert from 'node:assert/strict';
import { When, Then, type DataTable } from '@cucumber/cucumber';
import type { ApiWorld } from '../support/world.ts';

When("j'envoie une requête GET sur {string}", async function (this: ApiWorld, path: string) {
  await this.request('GET', path);
});

Then('le code de réponse est {int}', function (this: ApiWorld, status: number) {
  assert.ok(this.response, 'aucune requête envoyée');
  assert.equal(this.response.status, status, `corps reçu : ${JSON.stringify(this.body)}`);
});

Then(
  'la réponse JSON contient {string} égal à {string}',
  function (this: ApiWorld, key: string, expected: string) {
    assert.equal((this.body as Record<string, unknown>)[key], expected);
  },
);

Then(
  'la réponse est un tableau contenant les événements :',
  function (this: ApiWorld, table: DataTable) {
    assert.ok(Array.isArray(this.body), 'la réponse doit être un tableau');
    const ids = (this.body as Array<{ id: string }>).map((event) => event.id);
    for (const { id } of table.hashes()) {
      assert.ok(id && ids.includes(id), `événement manquant : ${id}`);
    }
  },
);
