import { describe, expect, it } from 'vitest';
import {
  dedupeKey,
  gmailCanonical,
  isPlaceholderLocal,
  isReservedDomain,
  isRoleLocal,
  matchesDomain,
  normalizeEmail,
  REASON_CODES,
  REASON_EFFECTS,
  statusFromReasons,
  toAsciiDomain,
} from '../src/index.js';

describe('normalizeEmail', () => {
  it('trims whitespace, NBSP and zero-width characters', () => {
    expect(normalizeEmail('  jan@acme.io  ')).toBe('jan@acme.io');
    expect(normalizeEmail('​jan@acme.io﻿')).toBe('jan@acme.io');
    expect(normalizeEmail(' jan@acme.io ')).toBe('jan@acme.io');
  });
  it('lowercases the domain but keeps local-part case', () => {
    expect(normalizeEmail('Jan.Jansen@ACME.IO')).toBe('Jan.Jansen@acme.io');
  });
  it('strips mailto: and angle brackets', () => {
    expect(normalizeEmail('mailto:jan@acme.io')).toBe('jan@acme.io');
    expect(normalizeEmail('<jan@acme.io>')).toBe('jan@acme.io');
  });
  it('strips quotes around the whole value only', () => {
    expect(normalizeEmail('"jan@acme.io"')).toBe('jan@acme.io');
    expect(normalizeEmail('"jan doe"@acme.io')).toBe('"jan doe"@acme.io');
  });
  it('returns empty string for blank input', () => {
    expect(normalizeEmail('   ')).toBe('');
    expect(normalizeEmail('')).toBe('');
  });
  it('does not fix internal spaces or other mistakes', () => {
    expect(normalizeEmail('jan @acme.io')).toBe('jan @acme.io');
  });
});

describe('dedupeKey', () => {
  it('lowercases the whole address', () => {
    expect(dedupeKey('Jan@acme.io')).toBe('jan@acme.io');
  });
});

describe('gmailCanonical', () => {
  it('strips dots and +tag for gmail.com and googlemail.com and maps googlemail.com to gmail.com', () => {
    expect(gmailCanonical('Jan.Jansen+news@Gmail.com')).toBe('janjansen@gmail.com');
    expect(gmailCanonical('j.a.n@googlemail.com')).toBe('jan@gmail.com');
    expect(gmailCanonical('jan@gmail.com.')).toBe('jan@gmail.com');
  });
  it('only lowercases other addresses', () => {
    expect(gmailCanonical('Jan.Jansen+news@Acme.nl')).toBe('jan.jansen+news@acme.nl');
    expect(gmailCanonical('not-an-address')).toBe('not-an-address');
  });
  it('leaves a local part that would become empty alone', () => {
    expect(gmailCanonical('+tag@gmail.com')).toBe('+tag@gmail.com');
  });
});

describe('matchesDomain', () => {
  const set = new Set(['mailinator.com', 'mail.protection.outlook.com']);
  it('matches the domain and its subdomains, not the bare TLD', () => {
    expect(matchesDomain(set, 'mailinator.com')).toBe(true);
    expect(matchesDomain(set, 'eu.mailinator.com')).toBe(true);
    expect(matchesDomain(set, 'acme-nl.mail.protection.outlook.com')).toBe(true);
    expect(matchesDomain(set, 'notmailinator.com')).toBe(false);
    expect(matchesDomain(new Set(['com']), 'acme.com')).toBe(false);
  });
  it('ignores a trailing dot and case', () => {
    expect(matchesDomain(set, 'MAILINATOR.COM.')).toBe(true);
  });
});

describe('isReservedDomain', () => {
  it('flags RFC 2606 and 6761 names', () => {
    for (const d of ['example.com', 'sub.example.org', 'foo.test', 'x.invalid', 'host.localhost', 'printer.local']) {
      expect(isReservedDomain(d)).toBe(true);
    }
    expect(isReservedDomain('acme.nl')).toBe(false);
  });
});

describe('toAsciiDomain', () => {
  it('lowercases, strips a trailing dot and converts IDN to punycode', () => {
    expect(toAsciiDomain('Acme.NL.')).toBe('acme.nl');
    expect(toAsciiDomain('bücher.de')).toBe('xn--bcher-kva.de');
    expect(toAsciiDomain(' ÉCOLE.fr ')).toBe('xn--cole-9oa.fr');
  });
  it('rejects values that are not hostnames', () => {
    expect(toAsciiDomain('exa mple.com')).toBeNull();
    expect(toAsciiDomain('')).toBeNull();
    expect(toAsciiDomain('a/b.com')).toBeNull();
    expect(toAsciiDomain('jan@acme.nl')).toBeNull();
  });
});

describe('role and placeholder lists', () => {
  it('detects role and placeholder local parts case-insensitively', () => {
    expect(isRoleLocal('Info')).toBe(true);
    expect(isRoleLocal('klantenservice')).toBe(true);
    expect(isRoleLocal('jan')).toBe(false);
    expect(isPlaceholderLocal('TEST')).toBe(true);
    expect(isPlaceholderLocal('john.doe')).toBe(true);
    expect(isPlaceholderLocal('jan')).toBe(false);
  });
});

describe('reason effects and status', () => {
  it('has exactly one effect per code', () => {
    expect(Object.keys(REASON_EFFECTS).sort()).toEqual([...REASON_CODES].sort());
  });
  it('is valid with no reasons or only info reasons', () => {
    expect(statusFromReasons([])).toBe('valid');
    expect(statusFromReasons(['ROLE_ACCOUNT'])).toBe('valid');
  });
  it('invalid beats suspicious and unknown; suspicious beats unknown', () => {
    expect(statusFromReasons(['DISPOSABLE_DOMAIN', 'DOMAIN_NOT_FOUND', 'SERVICE_ERROR'])).toBe('invalid');
    expect(statusFromReasons(['DISPOSABLE_DOMAIN', 'DNS_TEMPORARY_FAILURE'])).toBe('suspicious');
  });
  it('temporary failures are unknown, never invalid', () => {
    expect(statusFromReasons(['DNS_TEMPORARY_FAILURE'])).toBe('unknown');
    expect(statusFromReasons(['SERVICE_ERROR'])).toBe('unknown');
    expect(statusFromReasons(['NOT_VALIDATED'])).toBe('unknown');
  });
});
