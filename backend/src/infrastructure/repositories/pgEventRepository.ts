import type { EventDto, EventRepository } from '../../domain/types.js';
import type { Queryable } from '../db/pool.js';

export interface EventRow {
  id: string;
  name: string;
  starts_at: Date;
  unit_price_cents: number;
  capacity: number;
  available_stock: number;
}

/** Formate une date en ISO 8601 UTC à la seconde : `2030-06-15T18:00:00Z`. */
export function toIsoUtc(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function toEventDto(row: EventRow): EventDto {
  return {
    id: row.id,
    name: row.name,
    startsAt: toIsoUtc(row.starts_at),
    unitPriceCents: row.unit_price_cents,
    capacity: row.capacity,
    availableStock: row.available_stock,
  };
}

export const EVENT_COLUMNS = 'id, name, starts_at, unit_price_cents, capacity, available_stock';

export class PgEventRepository implements EventRepository {
  constructor(private readonly db: Queryable) {}

  async findAll(): Promise<EventDto[]> {
    const { rows } = await this.db.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events ORDER BY starts_at, id`);
    return rows.map(toEventDto);
  }

  async findById(id: string): Promise<EventDto | null> {
    const { rows } = await this.db.query<EventRow>(`SELECT ${EVENT_COLUMNS} FROM events WHERE id = $1`, [id]);
    const row = rows[0];
    return row ? toEventDto(row) : null;
  }
}

/** Vérifie la connectivité PostgreSQL (`SELECT 1`) ; rejette en cas d'échec. */
export function createPgHealthCheck(db: Queryable): () => Promise<void> {
  return async () => {
    await db.query('SELECT 1');
  };
}
