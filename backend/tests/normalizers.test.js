import { describe, it, expect } from 'vitest';

const {
  normalizeWebsiteUrl,
  normalizePhoneNumber,
  extractCity,
  deduplicatePlaces,
} = require('../src/utils/normalizers');

describe('Business Data Normalizers & Deduplication', () => {
  it('normalizes valid website URLs and rejects invalid ones', () => {
    expect(normalizeWebsiteUrl('ExampleRestaurant.in/')).toEqual({
      normalizedUrl: 'https://examplerestaurant.in',
      isValid: true,
      rawValue: 'ExampleRestaurant.in/',
    });

    expect(normalizeWebsiteUrl('http://CafePune.com/menu/')).toEqual({
      normalizedUrl: 'http://cafepune.com/menu',
      isValid: true,
      rawValue: 'http://CafePune.com/menu/',
    });

    expect(normalizeWebsiteUrl('ftp://bad-scheme.com').isValid).toBe(false);
    expect(normalizeWebsiteUrl('not a valid url').isValid).toBe(false);
    expect(normalizeWebsiteUrl('').normalizedUrl).toBeNull();
  });

  it('normalizes valid phone numbers and rejects invalid short numbers', () => {
    expect(normalizePhoneNumber('+91 20 2553 1234')).toEqual({
      normalizedPhone: '+912025531234',
      isValid: true,
      rawValue: '+91 20 2553 1234',
    });

    expect(normalizePhoneNumber('020-25531234')).toEqual({
      normalizedPhone: '02025531234',
      isValid: true,
      rawValue: '020-25531234',
    });

    expect(normalizePhoneNumber('12345').isValid).toBe(false);
    expect(normalizePhoneNumber(null).normalizedPhone).toBeNull();
  });

  it('separates verified city from address_components vs inferred city from formatted_address', () => {
    const verified = extractCity(
      [{ long_name: 'Pune', types: ['locality', 'political'] }],
      'MG Road, Pune, Maharashtra 411001, India'
    );
    expect(verified).toEqual({ city: 'Pune', verified: true });

    const inferred = extractCity(
      null,
      '12 FC Road, Shivajinagar, Pune, Maharashtra 411004, India'
    );
    expect(inferred.verified).toBe(false);
    expect(inferred.city).toBe('Pune');
  });

  it('deduplicates Google Places results by place_id', () => {
    const unique = deduplicatePlaces([
      { place_id: 'p1', name: 'A' },
      { place_id: 'p2', name: 'B' },
      { place_id: 'p1', name: 'A Duplicate' },
      { name: 'Missing Place Id' },
    ]);

    expect(unique).toHaveLength(2);
    expect(unique.map((p) => p.place_id)).toEqual(['p1', 'p2']);
  });
});
