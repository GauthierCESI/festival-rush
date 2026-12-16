import assert from 'node:assert/strict';
import { When, Then, World, setWorldConstructor, type DataTable } from '@cucumber/cucumber';

const APP_URL = process.env.APP_URL ?? 'http://localhost:8080';

class ApiWorld extends World {
  response?: Response;
  body?: unknown;
}

setWorldConstructor(ApiWorld);

When("j'envoie une requête GET sur {string}", async function (this: ApiWorld, path: string) {
  this.response = await fetch(new URL(path, APP_URL), { headers: { Accept: 'application/json' } });
  const text = await this.response.text();
  this.body = text ? JSON.parse(text) : undefined;
});

Then('le code de réponse est {int}', function (this: ApiWorld, status: number) {
  assert.ok(this.response, 'aucune requête envoyée');
  assert.equal(this.response.status, status);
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
      assert.ok(ids.includes(id), `événement manquant : ${id}`);
    }
  },
);
