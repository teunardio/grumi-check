import isEmailModule from 'validator/lib/isEmail.js';
import { describe, expect, it } from 'vitest';
import { isSyntaxValid, splitAddress } from '../src/index.js';

// validator is a devDependency only: the reference the vendored check must match.
// A CommonJS module: typed as the module, at runtime the function; both carry it as `.default` (as in the app).
const isEmail = isEmailModule.default;

/** The exact check the Grumi app runs. */
function reference(email: string): boolean {
  if (email.length > 254) return false;
  const at = email.lastIndexOf('@');
  if (at < 1 || at > 64) return false;
  return isEmail(email, {
    require_tld: true,
    allow_ip_domain: false,
    allow_display_name: false,
    allow_utf8_local_part: true,
    ignore_max_length: false,
  });
}

const CASES = [
  'jan@acme.nl', 'Jan.Jansen@acme.io', 'jan+tag@acme.co.uk', 'jan@sub.domain.acme.nl', 'jan@xn--bcher-kva.de',
  'jan@bücher.de', 'jän@acme.de', '"jan doe"@acme.io', '"jan@doe"@acme.io', '"bad"quote"@acme.io', "o'brien@acme.ie",
  'a!#$%&*+-/=?^_`{|}~@acme.io', 'jan', 'jan@', '@acme.nl', 'jan@acme', 'jan@@acme.nl', 'jan@[1.2.3.4]', 'jan@1.2.3.4',
  'jan@acme.123', 'jan@acme.c', 'jan@-acme.nl', 'jan@acme-.nl', 'jan@ac_me.nl', 'jan..doe@acme.nl', '.jan@acme.nl',
  'jan.@acme.nl', 'jan doe@acme.nl', 'jan@acme..nl', 'jan@acme.nl.', 'jan@ａcme.nl', 'Jan <jan@acme.nl>',
  `${'a'.repeat(64)}@acme.nl`, `${'a'.repeat(65)}@acme.nl`, `${'a'.repeat(250)}@acme.io`, `jan@${'a'.repeat(63)}.nl`,
  `jan@${'a'.repeat(64)}.nl`, `${'ä'.repeat(40)}@acme.nl`, 'jan@acme.xn--p1ai', 'jan@acme.рф', 'jan\u0000@acme.nl',
  'jan@acme.nl\n', 'jan@a.b.c.d.e.f.nl',
];

describe('isSyntaxValid', () => {
  it('accepts normal addresses and rejects broken ones', () => {
    expect(isSyntaxValid('jan@acme.nl')).toBe(true);
    for (const v of ['jan', 'jan@', '@acme.nl', 'jan@acme', 'jan@@acme.nl', 'jan@[1.2.3.4]', `${'a'.repeat(65)}@acme.nl`, `${'a'.repeat(250)}@acme.io`]) {
      expect(isSyntaxValid(v), v).toBe(false);
    }
  });

  it('matches validator.js isEmail with the options the Grumi app uses', () => {
    for (const c of CASES) expect(isSyntaxValid(c), JSON.stringify(c)).toBe(reference(c));
  });

  it('matches validator.js on random input', () => {
    const alphabet = 'abcz019.@-_+"\\ äé()[]<>,;:!#$%&\'*/=?^`{|}~ 　';
    let seed = 42;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let n = 0; n < 20_000; n++) {
      const len = 1 + Math.floor(rand() * 20);
      let s = '';
      for (let i = 0; i < len; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
      if (rand() < 0.5) s += '@acme.nl';
      expect(isSyntaxValid(s), JSON.stringify(s)).toBe(reference(s));
    }
  });
});

describe('splitAddress', () => {
  it('splits at the last @', () => {
    expect(splitAddress('jan@acme.nl')).toEqual({ local: 'jan', domain: 'acme.nl' });
    expect(splitAddress('"a@b"@acme.nl')).toEqual({ local: '"a@b"', domain: 'acme.nl' });
  });
  it('returns null when a side is missing', () => {
    expect(splitAddress('jan')).toBeNull();
    expect(splitAddress('@acme.nl')).toBeNull();
    expect(splitAddress('jan@')).toBeNull();
  });
});
