const priceFormatter = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
})

/** Normalise les espaces insécables d'Intl en espaces simples (lisibilité + tests stables). */
function normalizeSpaces(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, ' ')
}

/** Formate un montant entier en centimes en euros, ex. 4995 -> "49,95 €". */
export function formatPriceCents(cents: number): string {
  if (!Number.isFinite(cents)) return '—'
  return normalizeSpaces(priceFormatter.format(cents / 100))
}

/** Formate une date ISO en français, explicitement en UTC, ex. "samedi 15 juin 2030 à 18:00 UTC". */
export function formatEventDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Date inconnue'
  return `${normalizeSpaces(dateFormatter.format(date))} UTC`
}
