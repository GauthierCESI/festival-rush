/**
 * Calcul des montants d'une réservation (RG03, RG09).
 * Tous les montants sont des centimes entiers ; le prix vient toujours du serveur.
 */
export interface ReservationAmounts {
  unitPriceCents: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
}

const PERCENT_BASE = 100;
const HALF_PERCENT_BASE = PERCENT_BASE / 2;

function isNonNegativeInteger(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

/**
 * `amountCents × percent / 100` arrondi au centime le plus proche, le demi-centime vers le haut.
 * Arithmétique entière : aucune erreur de flottant (499,5 → 500).
 */
export function roundHalfUpPercent(amountCents: number, percent: number): number {
  return Math.floor((amountCents * percent + HALF_PERCENT_BASE) / PERCENT_BASE);
}

/**
 * Brut = prix × quantité ; remise arrondie **une seule fois** sur le brut ; total = brut − remise.
 * Lève une `Error` (bug d'appel, donc 500) si une entrée viole les invariants.
 */
export function calculateReservationAmounts(
  unitPriceCents: number,
  quantity: number,
  discountPercent: number,
): ReservationAmounts {
  if (!isNonNegativeInteger(unitPriceCents)) {
    throw new Error(`Prix unitaire invalide : ${unitPriceCents}`);
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error(`Quantité invalide : ${quantity}`);
  }
  if (!isNonNegativeInteger(discountPercent) || discountPercent > PERCENT_BASE) {
    throw new Error(`Taux de remise invalide : ${discountPercent}`);
  }
  const subtotalCents = unitPriceCents * quantity;
  const discountCents = roundHalfUpPercent(subtotalCents, discountPercent);
  return {
    unitPriceCents,
    subtotalCents,
    discountCents,
    totalCents: subtotalCents - discountCents,
  };
}
