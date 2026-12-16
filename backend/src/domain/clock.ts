/**
 * Horloge métier injectable.
 *
 * Le festival vit à une date figée (FESTIVAL_NOW) pour que les règles dépendant
 * du temps (délais d'annulation, expiration des codes promo…) soient déterministes.
 * Ne jamais appeler `new Date()` directement dans le domaine : injecter un `Clock`.
 */
export interface Clock {
  now(): Date;
}

export const DEFAULT_FESTIVAL_NOW = '2030-06-01T10:00:00Z';

/** Horloge figée sur `isoDate` (utile dans les tests). Chaque appel renvoie une nouvelle instance de Date. */
export function createFixedClock(isoDate: string): Clock {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) {
    throw new Error(`Date ISO 8601 invalide pour l'horloge : "${isoDate}"`);
  }
  return { now: () => new Date(timestamp) };
}

/**
 * Horloge applicative, lue depuis la variable d'environnement FESTIVAL_NOW
 * (par défaut 2030-06-01T10:00:00Z si absente ou vide).
 */
export function createClock(envValue: string | undefined = process.env.FESTIVAL_NOW): Clock {
  const value = envValue?.trim();
  return createFixedClock(value ? value : DEFAULT_FESTIVAL_NOW);
}
