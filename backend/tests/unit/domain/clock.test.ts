import { describe, expect, it, vi } from 'vitest';
import { createClock, createFixedClock, DEFAULT_FESTIVAL_NOW } from '../../../src/domain/clock.js';

describe('createFixedClock', () => {
  it('renvoie toujours la date fournie', () => {
    const clock = createFixedClock('2030-06-03T10:00:00Z');
    expect(clock.now().toISOString()).toBe('2030-06-03T10:00:00.000Z');
    expect(clock.now().toISOString()).toBe('2030-06-03T10:00:00.000Z');
  });

  it('renvoie une nouvelle instance à chaque appel (pas de mutation partagée)', () => {
    const clock = createFixedClock('2030-06-03T10:00:00Z');
    const first = clock.now();
    first.setUTCFullYear(1999);
    expect(clock.now().toISOString()).toBe('2030-06-03T10:00:00.000Z');
    expect(clock.now()).not.toBe(clock.now());
  });

  it('rejette une date invalide', () => {
    expect(() => createFixedClock('pas-une-date')).toThrow(/Date ISO 8601 invalide.*"pas-une-date"/);
  });
});

describe('createClock', () => {
  it('expose la date par défaut du festival', () => {
    expect(DEFAULT_FESTIVAL_NOW).toBe('2030-06-01T10:00:00Z');
  });

  it('utilise la valeur fournie', () => {
    expect(createClock('2030-06-10T08:30:00Z').now().toISOString()).toBe('2030-06-10T08:30:00.000Z');
  });

  it('ignore les espaces autour de la valeur', () => {
    expect(createClock('  2030-06-10T08:30:00Z  ').now().toISOString()).toBe('2030-06-10T08:30:00.000Z');
  });

  it.each([[''], ['   ']])('retombe sur la date par défaut pour une valeur vide (%j)', (value) => {
    expect(createClock(value).now().toISOString()).toBe('2030-06-01T10:00:00.000Z');
  });

  it('lit FESTIVAL_NOW quand aucun argument n\'est fourni', () => {
    vi.stubEnv('FESTIVAL_NOW', '2030-06-02T12:00:00Z');
    expect(createClock().now().toISOString()).toBe('2030-06-02T12:00:00.000Z');
  });

  it('retombe sur la date par défaut si FESTIVAL_NOW est absente', () => {
    vi.stubEnv('FESTIVAL_NOW', undefined);
    expect(createClock().now().toISOString()).toBe('2030-06-01T10:00:00.000Z');
  });

  it('rejette une valeur FESTIVAL_NOW invalide', () => {
    expect(() => createClock('demain')).toThrow(/invalide/);
  });
});
