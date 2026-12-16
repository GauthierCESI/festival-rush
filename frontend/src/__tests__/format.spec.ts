import { describe, expect, it } from 'vitest'
import { formatEventDate, formatPriceCents } from '../utils/format'

describe('formatPriceCents', () => {
  it('formate des centimes en euros (fr-FR)', () => {
    expect(formatPriceCents(4995)).toBe('49,95 €')
  })

  it('gère zéro et les montants ronds', () => {
    expect(formatPriceCents(0)).toBe('0,00 €')
    expect(formatPriceCents(5000)).toBe('50,00 €')
  })

  it('ajoute un séparateur de milliers', () => {
    expect(formatPriceCents(123456)).toBe('1 234,56 €')
  })

  it('renvoie un tiret pour une valeur non finie', () => {
    expect(formatPriceCents(Number.NaN)).toBe('—')
  })
})

describe('formatEventDate', () => {
  it('formate une date ISO en UTC, indépendamment du fuseau local', () => {
    const formatted = formatEventDate('2030-06-15T18:00:00Z')
    expect(formatted).toContain('15 juin 2030')
    expect(formatted).toContain('18:00')
    expect(formatted).toMatch(/UTC$/)
  })

  it('signale une date invalide', () => {
    expect(formatEventDate('pas-une-date')).toBe('Date inconnue')
  })
})
