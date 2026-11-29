import { describe, expect, it } from 'vitest';
import { checkLocal } from '../src/index.js';

describe('checkLocal', () => {
  it('passes a normal address on as pending with its ASCII domain', () => {
    expect(checkLocal(' Jan@Acme.NL ')).toEqual({
      email: ' Jan@Acme.NL ',
      normalized: 'Jan@acme.nl',
      domain: 'acme.nl',
      status: 'pending',
      reasons: [],
      role: false,
    });
    expect(checkLocal('jan@bücher.de').domain).toBe('xn--bcher-kva.de');
  });
  it('decides syntax errors and empty values locally', () => {
    expect(checkLocal('not-an-email')).toEqual({ email: 'not-an-email', normalized: 'not-an-email', domain: '', status: 'invalid', reasons: ['SYNTAX_INVALID'], role: false });
    expect(checkLocal('   ')).toMatchObject({ status: 'invalid', reasons: ['EMPTY_VALUE'], domain: '' });
  });
  it('decides reserved domains locally', () => {
    expect(checkLocal('jan@example.com')).toMatchObject({ status: 'invalid', reasons: ['RESERVED_DOMAIN'], domain: 'example.com' });
    expect(checkLocal('info@shop.test')).toMatchObject({ status: 'invalid', reasons: ['RESERVED_DOMAIN'], role: true });
  });
  it('flags placeholder and role locals', () => {
    expect(checkLocal('test@acme.nl')).toMatchObject({ status: 'pending', reasons: ['PLACEHOLDER_ADDRESS'], role: false });
    expect(checkLocal('Info@acme.nl')).toMatchObject({ status: 'pending', reasons: ['ROLE_ACCOUNT'], role: true });
  });
  it('suggests a corrected address for a typo in a popular domain', () => {
    expect(checkLocal('Jan@gmial.com')).toMatchObject({ status: 'pending', reasons: ['POSSIBLE_TYPO'], suggestion: 'Jan@gmail.com' });
    expect(checkLocal('jan@gmail.com').suggestion).toBeUndefined();
  });
});
