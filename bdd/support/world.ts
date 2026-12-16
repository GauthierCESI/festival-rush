// World Cucumber partagé par toutes les step definitions (une instance par scénario).
import { randomBytes } from 'node:crypto';
import { World, setWorldConstructor, type IWorldOptions } from '@cucumber/cucumber';

export const APP_URL = process.env.APP_URL ?? 'http://localhost:8080';

export interface ApiError {
  error: { code: string; message: string };
}

export interface Reservation {
  id: string;
  eventId: string;
  customerId: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  promoCode: string | null;
  status: 'CONFIRMED' | 'CANCELLED';
}

export interface FestivalEvent {
  id: string;
  name: string;
  startsAt: string;
  unitPriceCents: number;
  capacity: number;
  availableStock: number;
}

export class ApiWorld extends World {
  response?: Response;
  body?: unknown;
  /** Suffixe propre au scénario : rend les customerId uniques sans réinitialiser la base. */
  readonly runId: string;
  /** Stock mémorisé par événement (référence pour les vérifications relatives). */
  readonly stockSnapshots = new Map<string, number>();
  /** Dernière réservation créée avec succès, par alias client. */
  readonly lastReservationByCustomer = new Map<string, Reservation>();

  constructor(options: IWorldOptions) {
    super(options);
    this.runId = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`;
  }

  /** Alias lisible (« alice ») → customerId unique conforme à ^[a-z0-9][a-z0-9_-]{0,63}$. */
  customerId(alias: string): string {
    return `${alias}-${this.runId}`;
  }

  async request(method: 'GET' | 'POST', path: string, payload?: unknown): Promise<void> {
    const init: RequestInit = { method, headers: { Accept: 'application/json' } };
    if (payload !== undefined) {
      init.headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
      init.body = JSON.stringify(payload);
    }
    this.response = await fetch(new URL(path, APP_URL), init);
    const text = await this.response.text();
    this.body = text ? (JSON.parse(text) as unknown) : undefined;
  }

  async fetchEvent(eventId: string): Promise<FestivalEvent> {
    const response = await fetch(new URL(`/api/events/${encodeURIComponent(eventId)}`, APP_URL), {
      headers: { Accept: 'application/json' },
    });
    if (response.status !== 200) {
      throw new Error(`GET /api/events/${eventId} → ${response.status}`);
    }
    return (await response.json()) as FestivalEvent;
  }
}

setWorldConstructor(ApiWorld);
