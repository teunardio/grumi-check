import { describe, expect, it } from 'vitest';
import { editDistance, POPULAR_DOMAINS, suggestDomain } from '../src/index.js';

describe('editDistance', () => {
  it('counts insertions, deletions, substitutions and adjacent transpositions as one edit', () => {
    expect(editDistance('gmail', 'gmail')).toBe(0);
    expect(editDistance('gmial', 'gmail')).toBe(1);
    expect(editDistance('gmal', 'gmail')).toBe(1);
    expect(editDistance('gnail', 'gmail')).toBe(1);
    expect(editDistance('gmaill', 'gmail')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('kitten', 'sitting')).toBe(3);
  });
});

describe('suggestDomain', () => {
  it('suggests a close popular domain', () => {
    expect(suggestDomain('gmial.com')).toBe('gmail.com');
    expect(suggestDomain('hotmial.com')).toBe('hotmail.com');
    expect(suggestDomain('gamil.com')).toBe('gmail.com');
    expect(suggestDomain('gmail.cmo')).toBe('gmail.com');
    expect(suggestDomain('outlok.com')).toBe('outlook.com');
    expect(suggestDomain('yaho.com')).toBe('yahoo.com');
    expect(suggestDomain('zigo.nl')).toBe('ziggo.nl');
    expect(suggestDomain('GMIAL.COM.')).toBe('gmail.com');
  });
  it('fixes a mistyped brand on any TLD and an obvious TLD typo', () => {
    expect(suggestDomain('hotmial.co.jp')).toBe('hotmail.co.jp');
    expect(suggestDomain('acme.con')).toBe('acme.com');
    expect(suggestDomain('hotmal.con')).toBe('hotmail.com');
  });
  it('returns nothing for an exact popular domain', () => {
    expect(suggestDomain('gmail.com')).toBeUndefined();
    for (const d of POPULAR_DOMAINS) expect(suggestDomain(d), d).toBeUndefined();
  });
  it('leaves ordinary company domains and real TLDs alone', () => {
    for (const d of ['acme.nl', 'company.lu', 'firma.pt', 'bol.com', 'acme.co', 'acme.io', 'mycompany.com', 'aon.com', 'localhost', '']) {
      expect(suggestDomain(d), d).toBeUndefined();
    }
  });
  it('accepts a custom list', () => {
    expect(suggestDomain('acmemial.com', { domains: ['acmemail.com'] })).toBe('acmemail.com');
    expect(suggestDomain('gmial.com', { domains: ['acmemail.com'] })).toBeUndefined();
  });
  it('bundles a compact, lowercase, duplicate-free list', () => {
    expect(POPULAR_DOMAINS.length).toBeLessThan(300);
    expect(new Set(POPULAR_DOMAINS).size).toBe(POPULAR_DOMAINS.length);
    for (const d of POPULAR_DOMAINS) expect(d).toBe(d.toLowerCase());
  });
});
