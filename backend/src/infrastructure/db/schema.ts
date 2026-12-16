import type { Queryable } from './pool.js';

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS events (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  starts_at        TIMESTAMPTZ NOT NULL,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  capacity         INTEGER NOT NULL CHECK (capacity >= 0),
  available_stock  INTEGER NOT NULL CHECK (available_stock >= 0 AND available_stock <= capacity)
);

CREATE TABLE IF NOT EXISTS promo_codes (
  code             TEXT PRIMARY KEY,
  discount_percent INTEGER NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
  expires_at       TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id               TEXT PRIMARY KEY,
  event_id         TEXT NOT NULL REFERENCES events(id),
  customer_id      TEXT NOT NULL,
  quantity         INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 5),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  subtotal_cents   INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents   INTEGER NOT NULL CHECK (discount_cents >= 0),
  total_cents      INTEGER NOT NULL CHECK (total_cents >= 0),
  promo_code       TEXT NULL,
  status           TEXT NOT NULL CHECK (status IN ('CONFIRMED', 'CANCELLED')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reservations_customer_id
  ON reservations (customer_id);

CREATE INDEX IF NOT EXISTS idx_reservations_event_customer_status
  ON reservations (event_id, customer_id, status);
`;

/** Crée les tables et index s'ils n'existent pas (idempotent, ne détruit jamais de données). */
export async function initSchema(db: Queryable): Promise<void> {
  await db.query(SCHEMA_SQL);
}
