import type { ReservationStore, ReservationTransaction } from '../../src/application/ports.js';
import type { EventDto, PromoCodeRecord, ReservationDto } from '../../src/domain/types.js';

interface State {
  events: Map<string, EventDto>;
  reservations: ReservationDto[];
}

function cloneState(state: State): State {
  return {
    events: new Map([...state.events].map(([id, event]) => [id, { ...event }])),
    reservations: state.reservations.map((reservation) => ({ ...reservation })),
  };
}

/**
 * Double de test du port `ReservationStore` : transactions sérialisées (équivalent du verrou
 * `FOR UPDATE`) et annulées intégralement en cas d'erreur (équivalent du ROLLBACK).
 */
export class InMemoryReservationStore implements ReservationStore {
  private state: State;
  private queue: Promise<unknown> = Promise.resolve();
  transactionCount = 0;

  constructor(
    events: EventDto[],
    private readonly promoCodes: PromoCodeRecord[] = [],
  ) {
    this.state = { events: new Map(events.map((event) => [event.id, { ...event }])), reservations: [] };
  }

  event(id: string): EventDto | undefined {
    const event = this.state.events.get(id);
    return event && { ...event };
  }

  allReservations(): ReservationDto[] {
    return this.state.reservations.map((reservation) => ({ ...reservation }));
  }

  async findEvent(eventId: string): Promise<EventDto | null> {
    return this.event(eventId) ?? null;
  }

  async findPromoCode(code: string): Promise<PromoCodeRecord | null> {
    return this.promoCodes.find((promo) => promo.code === code) ?? null;
  }

  async findByCustomer(customerId: string): Promise<ReservationDto[]> {
    return this.allReservations().filter((reservation) => reservation.customerId === customerId);
  }

  withTransaction<T>(work: (tx: ReservationTransaction) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      this.transactionCount += 1;
      const draft = cloneState(this.state);
      const result = await work(this.transactionOn(draft));
      this.state = draft;
      return result;
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private transactionOn(draft: State): ReservationTransaction {
    return {
      async lockEvent(eventId) {
        const event = draft.events.get(eventId);
        return event ? { ...event } : null;
      },
      findPromoCode: (code) => this.findPromoCode(code),
      async sumConfirmedQuantity(eventId, customerId) {
        return draft.reservations
          .filter((r) => r.eventId === eventId && r.customerId === customerId && r.status === 'CONFIRMED')
          .reduce((sum, r) => sum + r.quantity, 0);
      },
      async adjustStock(eventId, delta) {
        const event = draft.events.get(eventId);
        if (!event) throw new Error(`événement absent : ${eventId}`);
        const next = event.availableStock + delta;
        if (next < 0 || next > event.capacity) throw new Error('contrainte de stock violée');
        event.availableStock = next;
      },
      async insertReservation(reservation) {
        draft.reservations.push({ ...reservation });
      },
      async lockReservation(reservationId, customerId) {
        const found = draft.reservations.find((r) => r.id === reservationId && r.customerId === customerId);
        return found ? { ...found } : null;
      },
      async markCancelled(reservationId) {
        const found = draft.reservations.find((r) => r.id === reservationId);
        if (found) found.status = 'CANCELLED';
      },
    };
  }
}
