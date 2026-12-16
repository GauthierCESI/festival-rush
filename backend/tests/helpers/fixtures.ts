import type { EventDto, PromoCodeRecord } from '../../src/domain/types.js';

/** Données de référence §6.5 (stock initial = capacité). */
export function referenceEvents(): EventDto[] {
  return [
    { id: 'summer-festival', name: 'Summer Music Festival', startsAt: '2030-06-15T18:00:00Z', unitPriceCents: 4995, capacity: 500, availableStock: 500 },
    { id: 'rush-festival', name: 'Festival Rush Live', startsAt: '2030-06-20T18:00:00Z', unitPriceCents: 3500, capacity: 10, availableStock: 10 },
    { id: 'sold-out', name: 'Concert complet', startsAt: '2030-06-12T20:00:00Z', unitPriceCents: 2500, capacity: 0, availableStock: 0 },
    { id: 'last-minute', name: 'Last Minute Show', startsAt: '2030-06-03T09:00:00Z', unitPriceCents: 3000, capacity: 30, availableStock: 30 },
    { id: 'boundary-48h', name: 'Boundary Festival', startsAt: '2030-06-03T10:00:00Z', unitPriceCents: 4000, capacity: 30, availableStock: 30 },
  ];
}

export function referencePromoCodes(): PromoCodeRecord[] {
  return [
    { code: 'FESTIVAL10', discountPercent: 10, expiresAt: new Date('2030-06-30T00:00:00Z') },
    { code: 'EXPIRED10', discountPercent: 10, expiresAt: new Date('2030-05-31T23:59:59Z') },
  ];
}
