import type pg from 'pg';
import type { ReservationStore, ReservationTransaction } from '../../application/ports.js';
import type { EventDto, PromoCodeRecord, ReservationDto, ReservationStatus } from '../../domain/types.js';
import { withPgTransaction, type Queryable } from '../db/pool.js';
import { EVENT_COLUMNS, PgEventRepository, toEventDto, type EventRow } from './pgEventRepository.js';

export interface ReservationRow {
  id: string;
  event_id: string;
  customer_id: string;
  quantity: number;
  unit_price_cents: number;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
  promo_code: string | null;
  status: ReservationStatus;
}

interface PromoCodeRow {
  code: string;
  discount_percent: number;
  expires_at: Date;
}

const RESERVATION_COLUMNS =
  'id, event_id, customer_id, quantity, unit_price_cents, subtotal_cents, discount_cents, total_cents, promo_code, status';

export function toReservationDto(row: ReservationRow): ReservationDto {
  return {
    id: row.id,
    eventId: row.event_id,
    customerId: row.customer_id,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    subtotalCents: row.subtotal_cents,
    discountCents: row.discount_cents,
    totalCents: row.total_cents,
    promoCode: row.promo_code,
    status: row.status,
  };
}

async function selectPromoCode(db: Queryable, code: string): Promise<PromoCodeRecord | null> {
  const { rows } = await db.query<PromoCodeRow>(
    'SELECT code, discount_percent, expires_at FROM promo_codes WHERE code = $1',
    [code],
  );
  const row = rows[0];
  return row ? { code: row.code, discountPercent: row.discount_percent, expiresAt: row.expires_at } : null;
}

/** Opérations exécutées sur la connexion de la transaction en cours. */
function createTransaction(client: Queryable): ReservationTransaction {
  return {
    async lockEvent(eventId) {
      const { rows } = await client.query<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1 FOR UPDATE`,
        [eventId],
      );
      const row = rows[0];
      return row ? toEventDto(row) : null;
    },

    findPromoCode: (code) => selectPromoCode(client, code),

    async sumConfirmedQuantity(eventId, customerId) {
      const { rows } = await client.query<{ total: number }>(
        `SELECT COALESCE(SUM(quantity), 0)::int AS total FROM reservations
         WHERE event_id = $1 AND customer_id = $2 AND status = 'CONFIRMED'`,
        [eventId, customerId],
      );
      return rows[0]?.total ?? 0;
    },

    async adjustStock(eventId, delta) {
      await client.query('UPDATE events SET available_stock = available_stock + $1 WHERE id = $2', [delta, eventId]);
    },

    async insertReservation(r) {
      await client.query(
        `INSERT INTO reservations (${RESERVATION_COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          r.id,
          r.eventId,
          r.customerId,
          r.quantity,
          r.unitPriceCents,
          r.subtotalCents,
          r.discountCents,
          r.totalCents,
          r.promoCode,
          r.status,
        ],
      );
    },

    async lockReservation(reservationId, customerId) {
      const { rows } = await client.query<ReservationRow>(
        `SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE id = $1 AND customer_id = $2 FOR UPDATE`,
        [reservationId, customerId],
      );
      const row = rows[0];
      return row ? toReservationDto(row) : null;
    },

    async markCancelled(reservationId) {
      await client.query("UPDATE reservations SET status = 'CANCELLED' WHERE id = $1", [reservationId]);
    },
  };
}

/**
 * Adaptateur PostgreSQL du port `ReservationStore`.
 * Le verrou `FOR UPDATE` sur la ligne `events` sérialise réservations et annulations d'un même
 * événement : stock et limite par client sont vérifiés puis écrits atomiquement (RG10).
 */
export class PgReservationStore implements ReservationStore {
  private readonly events: PgEventRepository;

  constructor(private readonly pool: pg.Pool) {
    this.events = new PgEventRepository(pool);
  }

  findEvent(eventId: string): Promise<EventDto | null> {
    return this.events.findById(eventId);
  }

  findPromoCode(code: string): Promise<PromoCodeRecord | null> {
    return selectPromoCode(this.pool, code);
  }

  withTransaction<T>(work: (tx: ReservationTransaction) => Promise<T>): Promise<T> {
    return withPgTransaction(this.pool, (client) => work(createTransaction(client)));
  }

  async findByCustomer(customerId: string): Promise<ReservationDto[]> {
    const { rows } = await this.pool.query<ReservationRow>(
      `SELECT ${RESERVATION_COLUMNS} FROM reservations WHERE customer_id = $1 ORDER BY created_at, id`,
      [customerId],
    );
    return rows.map(toReservationDto);
  }
}
