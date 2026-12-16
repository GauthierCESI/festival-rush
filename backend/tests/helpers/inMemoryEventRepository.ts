import type { EventDto, EventRepository } from '../../src/domain/types.js';

export class InMemoryEventRepository implements EventRepository {
  constructor(private readonly events: EventDto[] = []) {}

  async findAll(): Promise<EventDto[]> {
    return [...this.events];
  }

  async findById(id: string): Promise<EventDto | null> {
    return this.events.find((event) => event.id === id) ?? null;
  }
}

export const SAMPLE_EVENTS: EventDto[] = [
  {
    id: 'summer-festival',
    name: 'Summer Music Festival',
    startsAt: '2030-06-15T18:00:00Z',
    unitPriceCents: 4995,
    capacity: 500,
    availableStock: 500,
  },
  {
    id: 'sold-out',
    name: 'Concert complet',
    startsAt: '2030-06-12T20:00:00Z',
    unitPriceCents: 2500,
    capacity: 0,
    availableStock: 0,
  },
];
