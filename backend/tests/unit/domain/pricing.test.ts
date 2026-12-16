import { describe, expect, it } from 'vitest';
import { calculateReservationAmounts, roundHalfUpPercent } from '../../../src/domain/pricing.js';

describe('roundHalfUpPercent — remise arrondie au centime (half-up)', () => {
  it.each([
    [4995, 10, 500], // 4995 × 10 % = 499,5 cts → 500 (le demi-centime arrondit vers le haut)
    [9990, 10, 999], // 9990 × 10 % = 999,0 cts → 999
    [4994, 10, 499], // 499,4 cts → 499
    [4996, 10, 500], // 499,6 cts → 500
    [3500, 10, 350],
    [12345, 0, 0],
    [12345, 100, 12345],
    [0, 10, 0],
  ])('%i cts × %i %% = %i cts', (amount, percent, expected) => {
    expect(roundHalfUpPercent(amount, percent)).toBe(expected);
  });
});

describe('calculateReservationAmounts — RG03 / RG09', () => {
  it('sans code promo : remise nulle, total = brut', () => {
    expect(calculateReservationAmounts(4995, 2, 0)).toEqual({
      unitPriceCents: 4995,
      subtotalCents: 9990,
      discountCents: 0,
      totalCents: 9990,
    });
  });

  it('FESTIVAL10 sur 4995 × 1 : remise 500, total 4495', () => {
    expect(calculateReservationAmounts(4995, 1, 10)).toEqual({
      unitPriceCents: 4995,
      subtotalCents: 4995,
      discountCents: 500,
      totalCents: 4495,
    });
  });

  it('FESTIVAL10 sur 4995 × 2 : arrondi une seule fois sur le total (999, pas 2 × 500)', () => {
    const amounts = calculateReservationAmounts(4995, 2, 10);
    expect(amounts.discountCents).toBe(999);
    expect(amounts.totalCents).toBe(8991);
  });

  it('remise de 100 % : total nul, jamais négatif', () => {
    expect(calculateReservationAmounts(3000, 5, 100)).toEqual({
      unitPriceCents: 3000,
      subtotalCents: 15000,
      discountCents: 15000,
      totalCents: 0,
    });
  });

  it('prix nul accepté (montants à 0)', () => {
    expect(calculateReservationAmounts(0, 3, 10).totalCents).toBe(0);
  });

  it('tous les montants sont des entiers', () => {
    const amounts = calculateReservationAmounts(3333, 3, 10);
    expect(Object.values(amounts).every(Number.isInteger)).toBe(true);
    expect(amounts).toEqual({ unitPriceCents: 3333, subtotalCents: 9999, discountCents: 1000, totalCents: 8999 });
  });

  it.each([
    ['prix négatif', -1, 1, 0],
    ['prix décimal', 49.95, 1, 0],
    ['quantité nulle', 4995, 0, 0],
    ['quantité décimale', 4995, 1.5, 0],
    ['remise négative', 4995, 1, -10],
    ['remise > 100 %', 4995, 1, 101],
    ['remise décimale', 4995, 1, 7.5],
  ])('refuse une entrée invalide (%s)', (_label, price, quantity, percent) => {
    expect(() => calculateReservationAmounts(price, quantity, percent)).toThrow(/invalide/);
  });

  it('accepte les bornes valides : quantité 1, remise 0 et 100', () => {
    expect(() => calculateReservationAmounts(1, 1, 0)).not.toThrow();
    expect(() => calculateReservationAmounts(1, 1, 100)).not.toThrow();
  });
});
