import assert from 'node:assert/strict';
import { Given, When, Then, type DataTable } from '@cucumber/cucumber';
import type { ApiError, ApiWorld, Reservation } from '../support/world.ts';

type PaymentOutcome = 'accepted' | 'declined';

async function reserve(
  world: ApiWorld,
  alias: string,
  quantity: number,
  eventId: string,
  options: { promoCode?: string; paymentOutcome?: PaymentOutcome } = {},
): Promise<void> {
  const payload: Record<string, unknown> = {
    eventId,
    customerId: world.customerId(alias),
    quantity,
    paymentOutcome: options.paymentOutcome ?? 'accepted',
  };
  if (options.promoCode !== undefined) payload.promoCode = options.promoCode;
  await world.request('POST', '/api/reservations', payload);
  if (world.response?.status === 201) {
    world.lastReservationByCustomer.set(alias, world.body as Reservation);
  }
}

async function reserveWithRawQuantity(world: ApiWorld, alias: string, quantity: unknown, eventId: string): Promise<void> {
  await world.request('POST', '/api/reservations', {
    eventId,
    customerId: world.customerId(alias),
    quantity,
    paymentOutcome: 'accepted',
  });
}

function lastReservationOf(world: ApiWorld, alias: string): Reservation {
  const reservation = world.lastReservationByCustomer.get(alias);
  assert.ok(reservation, `aucune réservation créée pour « ${alias} » dans ce scénario`);
  return reservation;
}

async function cancel(world: ApiWorld, actor: string, reservation: Reservation): Promise<void> {
  await world.request('POST', `/api/reservations/${encodeURIComponent(reservation.id)}/cancel`, {
    customerId: world.customerId(actor),
  });
}

async function listReservations(world: ApiWorld, alias: string): Promise<Reservation[]> {
  await world.request('GET', `/api/reservations?customerId=${encodeURIComponent(world.customerId(alias))}`);
  assert.equal(world.response?.status, 200, `liste des réservations : ${JSON.stringify(world.body)}`);
  assert.ok(Array.isArray(world.body), 'la liste des réservations doit être un tableau');
  return world.body as Reservation[];
}

/** Convertit une valeur de table Gherkin vers le type JSON attendu par le contrat. */
function parseExpected(raw: string): unknown {
  if (raw === 'null') return null;
  if (/^-?\d+$/.test(raw)) return Number(raw);
  return raw;
}

// --- Contexte ---------------------------------------------------------------

Given(
  "le stock disponible de l'événement {string} est mémorisé",
  async function (this: ApiWorld, eventId: string) {
    const event = await this.fetchEvent(eventId);
    this.stockSnapshots.set(eventId, event.availableStock);
  },
);

Given(
  "le client {string} a réservé {int} billet(s) pour l'événement {string}",
  async function (this: ApiWorld, alias: string, quantity: number, eventId: string) {
    await reserve(this, alias, quantity, eventId);
    assert.equal(this.response?.status, 201, `pré-condition non remplie : ${JSON.stringify(this.body)}`);
  },
);

// --- Actions ----------------------------------------------------------------

When(
  "le client {string} demande la quantité {string} pour l'événement {string}",
  async function (this: ApiWorld, alias: string, rawQuantity: string, eventId: string) {
    // La quantité est un littéral JSON (0, 6, 1.5, "2", null) envoyé tel quel : on teste le contrat, pas l'UI.
    await reserveWithRawQuantity(this, alias, JSON.parse(rawQuantity) as unknown, eventId);
  },
);

When(
  "le client {string} réserve {int} billet(s) pour l'événement {string}",
  async function (this: ApiWorld, alias: string, quantity: number, eventId: string) {
    await reserve(this, alias, quantity, eventId);
  },
);

When(
  "le client {string} réserve {int} billet(s) pour l'événement {string} avec le code promo {string}",
  async function (this: ApiWorld, alias: string, quantity: number, eventId: string, promoCode: string) {
    await reserve(this, alias, quantity, eventId, { promoCode });
  },
);

When(
  "le client {string} réserve {int} billet(s) pour l'événement {string} avec un paiement refusé",
  async function (this: ApiWorld, alias: string, quantity: number, eventId: string) {
    await reserve(this, alias, quantity, eventId, { paymentOutcome: 'declined' });
  },
);

When('le client {string} annule sa dernière réservation', async function (this: ApiWorld, alias: string) {
  await cancel(this, alias, lastReservationOf(this, alias));
});

When(
  "le client {string} tente d'annuler la dernière réservation de {string}",
  async function (this: ApiWorld, actor: string, owner: string) {
    await cancel(this, actor, lastReservationOf(this, owner));
  },
);

When('le client {string} consulte ses réservations', async function (this: ApiWorld, alias: string) {
  await this.request('GET', `/api/reservations?customerId=${encodeURIComponent(this.customerId(alias))}`);
});

// --- Vérifications ----------------------------------------------------------

Then("le code d'erreur est {string}", function (this: ApiWorld, code: string) {
  const body = this.body as Partial<ApiError> | undefined;
  assert.ok(body?.error, `réponse d'erreur attendue, reçu : ${JSON.stringify(this.body)}`);
  assert.equal(body.error.code, code);
  assert.equal(typeof body.error.message, 'string');
});

Then('la réservation contient :', function (this: ApiWorld, table: DataTable) {
  const reservation = this.body as Record<string, unknown>;
  assert.equal(typeof reservation.id, 'string', 'identifiant de réservation généré par le serveur attendu');
  for (const { champ, valeur } of table.hashes()) {
    assert.ok(champ !== undefined && valeur !== undefined, 'table attendue : | champ | valeur |');
    assert.strictEqual(reservation[champ], parseExpected(valeur), `champ « ${champ} »`);
  }
});

Then('la réservation appartient au client {string}', function (this: ApiWorld, alias: string) {
  assert.equal((this.body as Reservation).customerId, this.customerId(alias));
});

Then('la réservation a le statut {string}', function (this: ApiWorld, status: string) {
  const reservation = this.body as Reservation;
  assert.equal(reservation.status, status);
});

Then(
  "le stock disponible de l'événement {string} a diminué de {int}",
  async function (this: ApiWorld, eventId: string, delta: number) {
    const before = this.stockSnapshots.get(eventId);
    assert.ok(before !== undefined, `stock de « ${eventId} » non mémorisé`);
    const event = await this.fetchEvent(eventId);
    assert.equal(event.availableStock, before - delta);
  },
);

Then(
  "le stock disponible de l'événement {string} est inchangé",
  async function (this: ApiWorld, eventId: string) {
    const before = this.stockSnapshots.get(eventId);
    assert.ok(before !== undefined, `stock de « ${eventId} » non mémorisé`);
    const event = await this.fetchEvent(eventId);
    assert.equal(event.availableStock, before);
  },
);

Then("le client {string} n'a aucune réservation", async function (this: ApiWorld, alias: string) {
  assert.deepEqual(await listReservations(this, alias), []);
});

Then('le client {string} a {int} réservation(s)', async function (this: ApiWorld, alias: string, count: number) {
  assert.equal((await listReservations(this, alias)).length, count);
});

Then(
  'la liste des réservations du client {string} contient sa dernière réservation au statut {string}',
  async function (this: ApiWorld, alias: string, status: string) {
    const expected = lastReservationOf(this, alias);
    const found = (await listReservations(this, alias)).find((r) => r.id === expected.id);
    assert.ok(found, `réservation ${expected.id} absente de la liste de « ${alias} »`);
    assert.equal(found.status, status);
  },
);

Then('la liste ne contient pas la dernière réservation de {string}', function (this: ApiWorld, owner: string) {
  assert.ok(Array.isArray(this.body), 'la réponse doit être un tableau');
  const foreignId = lastReservationOf(this, owner).id;
  const ids = (this.body as Reservation[]).map((r) => r.id);
  assert.ok(!ids.includes(foreignId), `la réservation ${foreignId} d'un autre client est visible`);
});
