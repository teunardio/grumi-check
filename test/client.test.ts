import { describe, expect, it } from 'vitest';
import { GrumiClient, GrumiError, mergeResult, checkLocal, type DomainResult, type FetchLike } from '../src/index.js';

interface Call {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** A fake Grumi API: answers every domain from `answers` (default: valid webmail), records each request. */
function fakeApi(answers: Record<string, Partial<DomainResult>> = {}, opts: { status?: number; error?: string; headers?: Record<string, string> } = {}) {
  const calls: Call[] = [];
  let balance = 10_000;
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers, body: init.body ?? '' });
    if (opts.status && opts.status !== 200) {
      return new Response(JSON.stringify({ error: opts.error ?? 'nope' }), { status: opts.status, headers: opts.headers ?? {} });
    }
    const { domains } = JSON.parse(init.body ?? '') as { domains: string[] };
    balance -= domains.length;
    const results = domains.map((d) => ({ domain: d, status: 'valid', reasons: [], providerType: 'webmail', ...answers[d] }));
    return new Response(JSON.stringify({ results, credits: { charged: domains.length, balance } }), { status: 200 });
  };
  return { fetch, calls };
}

describe('GrumiClient.checkEmails', () => {
  it('sends only domains: no @ and no local part ever reaches the API', async () => {
    const api = fakeApi();
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch: api.fetch });
    const emails = ['Jan.Jansen@Acme.nl', 'piet.secret+tag@gmail.com', 'info@acme.nl', 'klaas@bücher.de', 'bad-address', 'x@example.com'];
    await client.checkEmails(emails);
    expect(api.calls).toHaveLength(1);
    const body = api.calls[0]!.body;
    expect(body).not.toContain('@');
    for (const local of ['jan', 'Jansen', 'piet', 'secret', 'tag', 'info', 'klaas', 'bad-address']) {
      expect(body.toLowerCase()).not.toContain(local.toLowerCase());
    }
    expect(JSON.parse(body)).toEqual({ domains: ['acme.nl', 'gmail.com', 'xn--bcher-kva.de'] });
  });

  it('posts to /api/v1/domains with the Bearer key', async () => {
    const api = fakeApi();
    const client = new GrumiClient({ apiKey: 'grumi_abc', baseUrl: 'https://staging.example.org/', fetch: api.fetch });
    await client.checkDomains(['acme.nl']);
    expect(api.calls[0]!.url).toBe('https://staging.example.org/api/v1/domains');
    expect(api.calls[0]!.headers.authorization).toBe('Bearer grumi_abc');
    expect(api.calls[0]!.headers['content-type']).toBe('application/json');
  });

  it('merges local and domain reasons per address with the app status rules', async () => {
    const api = fakeApi({
      'acme.nl': { status: 'valid', providerType: 'microsoft_365' },
      'gone.nl': { status: 'invalid', reasons: ['DOMAIN_NOT_FOUND'], providerType: 'unknown' },
      'yopmail.com': { status: 'suspicious', reasons: ['DISPOSABLE_DOMAIN'], providerType: 'other' },
      'gmial.com': { status: 'suspicious', reasons: ['POSSIBLE_TYPO', 'NO_MX_RECORD'], suggestion: 'gmail.com', providerType: 'unknown' },
      'slow.nl': { status: 'unknown', reasons: ['DNS_TEMPORARY_FAILURE'], providerType: 'unknown' },
    });
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch: api.fetch });
    const { results, credits } = await client.checkEmails([
      'info@acme.nl', 'jan@gone.nl', 'test@yopmail.com', 'Jan@gmial.com', 'jan@slow.nl', 'nope', 'jan@acme.nl',
    ]);
    expect(credits).toEqual({ charged: 5, balance: 9995 });
    expect(results.map((r) => [r.email, r.status, r.reasons, r.providerType, r.suggestion])).toEqual([
      ['info@acme.nl', 'valid', ['ROLE_ACCOUNT'], 'microsoft_365', undefined],
      ['jan@gone.nl', 'invalid', ['DOMAIN_NOT_FOUND'], 'unknown', undefined],
      ['test@yopmail.com', 'suspicious', ['PLACEHOLDER_ADDRESS', 'DISPOSABLE_DOMAIN'], 'other', undefined],
      ['Jan@gmial.com', 'suspicious', ['POSSIBLE_TYPO', 'NO_MX_RECORD'], 'unknown', 'Jan@gmail.com'],
      ['jan@slow.nl', 'unknown', ['DNS_TEMPORARY_FAILURE'], 'unknown', undefined],
      ['nope', 'invalid', ['SYNTAX_INVALID'], 'unknown', undefined],
      ['jan@acme.nl', 'valid', [], 'microsoft_365', undefined],
    ]);
    expect(results[0]!.role).toBe(true);
  });

  it('makes no request when every address is decided locally', async () => {
    const api = fakeApi();
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch: api.fetch });
    const { results, credits } = await client.checkEmails(['nope', 'jan@example.com', '']);
    expect(api.calls).toHaveLength(0);
    expect(results.map((r) => r.status)).toEqual(['invalid', 'invalid', 'invalid']);
    expect(credits).toEqual({ charged: 0, balance: 0 });
  });
});

describe('GrumiClient.checkDomains', () => {
  it('deduplicates case-insensitively, converts IDN and answers non-hostnames locally', async () => {
    const api = fakeApi();
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch: api.fetch });
    const { results } = await client.checkDomains(['Acme.NL', 'acme.nl.', 'bücher.de', 'a b.nl']);
    expect(JSON.parse(api.calls[0]!.body)).toEqual({ domains: ['acme.nl', 'xn--bcher-kva.de'] });
    expect(results.map((r) => [r.domain, r.status])).toEqual([
      ['acme.nl', 'valid'],
      ['xn--bcher-kva.de', 'valid'],
      ['a b.nl', 'invalid'],
    ]);
    expect(results[2]!.reasons).toEqual(['DOMAIN_NOT_FOUND']);
  });

  it('sends batches of at most 1000 domains and sums the credits', async () => {
    const api = fakeApi();
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch: api.fetch });
    const domains = Array.from({ length: 2500 }, (_, i) => `d${i}.nl`);
    const { results, credits } = await client.checkDomains(domains);
    expect(api.calls.map((c) => (JSON.parse(c.body) as { domains: string[] }).domains.length)).toEqual([1000, 1000, 500]);
    expect(results).toHaveLength(2500);
    expect(credits).toEqual({ charged: 2500, balance: 7500 });
  });

  it('parses the documented example response', async () => {
    const body = {
      results: [
        { domain: 'gmail.com', status: 'valid', reasons: [], providerType: 'webmail' },
        { domain: 'gmial.com', status: 'suspicious', reasons: ['POSSIBLE_TYPO'], suggestion: 'gmail.com', providerType: 'other' },
      ],
      credits: { charged: 2, balance: 4997 },
    };
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch: answer(200, body) });
    const { results, credits } = await client.checkEmails(['jan@gmail.com', 'piet@gmial.com']);
    expect(credits).toEqual({ charged: 2, balance: 4997 });
    expect(results.map((r) => [r.status, r.reasons, r.suggestion, r.providerType])).toEqual([
      ['valid', [], undefined, 'webmail'],
      ['suspicious', ['POSSIBLE_TYPO'], 'piet@gmail.com', 'other'],
    ]);
  });

  it('never sends a domain longer than 253 characters', async () => {
    const api = fakeApi();
    const long = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.nl`; // 258 characters
    const { results } = await new GrumiClient({ apiKey: 'grumi_test', fetch: api.fetch }).checkDomains([long, 'acme.nl']);
    expect(JSON.parse(api.calls[0]!.body)).toEqual({ domains: ['acme.nl'] });
    expect(results[1]).toMatchObject({ domain: long, reasons: ['DOMAIN_NOT_FOUND'] });
  });

  it('marks a domain missing from the response as SERVICE_ERROR', async () => {
    const fetch: FetchLike = async () => new Response(JSON.stringify({ results: [], credits: { charged: 0, balance: 5 } }));
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch });
    const { results } = await client.checkDomains(['acme.nl']);
    expect(results[0]).toMatchObject({ domain: 'acme.nl', status: 'unknown', reasons: ['SERVICE_ERROR'] });
  });
});

/** A fetch that always answers `status` with the JSON `body`, like the real API's error responses. */
const answer = (status: number, body: unknown, headers: Record<string, string> = {}): FetchLike => async () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

describe('errors (shapes of the real API v1)', () => {
  const client = (fetch: FetchLike) => new GrumiClient({ apiKey: 'grumi_test', fetch });
  const fail = (fetch: FetchLike) =>
    client(fetch)
      .checkDomains(['acme.nl'])
      .then(
        () => {
          throw new Error('expected an error');
        },
        (e: unknown) => e as GrumiError,
      );

  it('401 { error: invalid_key }', async () => {
    const err = await fail(answer(401, { error: 'invalid_key' }));
    expect(err).toBeInstanceOf(GrumiError);
    expect(err).toMatchObject({ code: 'invalid_key', status: 401 });
  });

  it('402 { error: insufficient_credits, balance, needed }', async () => {
    const err = await fail(answer(402, { error: 'insufficient_credits', balance: 3, needed: 10 }));
    expect(err).toMatchObject({ code: 'insufficient_credits', status: 402, balance: 3, needed: 10 });
  });

  it('400 { error: invalid_request, message }', async () => {
    const err = await fail(answer(400, { error: 'invalid_request', message: '"domains" must hold 1 to 1000 items' }));
    expect(err).toMatchObject({ code: 'invalid_request', status: 400 });
    expect(err.message).toContain('"domains" must hold 1 to 1000 items');
  });

  it('400 { error: address_not_allowed }', async () => {
    expect(await fail(answer(400, { error: 'address_not_allowed' }))).toMatchObject({ code: 'address_not_allowed', status: 400 });
  });

  it('413 and 415 { error: invalid_request }', async () => {
    expect(await fail(answer(413, { error: 'invalid_request', message: 'Request body is too large' }))).toMatchObject({ code: 'invalid_request', status: 413 });
    expect(await fail(answer(415, { error: 'invalid_request', message: 'Unsupported Media Type' }))).toMatchObject({ code: 'invalid_request', status: 415 });
  });

  it('429 { error: rate_limited, retryAfter } with a Retry-After header', async () => {
    const err = await fail(answer(429, { error: 'rate_limited', retryAfter: 42 }, { 'retry-after': '42' }));
    expect(err).toMatchObject({ code: 'rate_limited', status: 429, retryAfter: 42 });
    // The body value is used when the header is not readable (for example hidden by CORS).
    expect(await fail(answer(429, { error: 'rate_limited', retryAfter: 7 }))).toMatchObject({ retryAfter: 7 });
  });

  it('500 { error: internal } and errors without a JSON body', async () => {
    expect(await fail(answer(500, { error: 'internal' }))).toMatchObject({ code: 'internal', status: 500 });
    const html: FetchLike = async () => new Response('<html>bad gateway</html>', { status: 502 });
    expect(await fail(html)).toMatchObject({ code: 'internal', status: 502 });
    const notFound: FetchLike = async () => new Response('not found', { status: 404 });
    expect(await fail(notFound)).toMatchObject({ code: 'http_error', status: 404 });
  });

  it('wraps network failures', async () => {
    const fetch: FetchLike = async () => {
      throw new TypeError('fetch failed');
    };
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch });
    await expect(client.checkDomains(['acme.nl'])).rejects.toMatchObject({ code: 'network_error' });
  });

  it('rejects a malformed response', async () => {
    const fetch: FetchLike = async () => new Response('<html>', { status: 200 });
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch });
    await expect(client.checkDomains(['acme.nl'])).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('keeps the results of earlier batches when a later batch fails', async () => {
    let n = 0;
    const fetch: FetchLike = async (_url, init) => {
      if (n++ > 0) return new Response(JSON.stringify({ error: 'insufficient_credits', balance: 0, needed: 500 }), { status: 402 });
      const { domains } = JSON.parse(init.body ?? '') as { domains: string[] };
      const results = domains.map((d) => ({ domain: d, status: 'valid', reasons: [], providerType: 'other' }));
      return new Response(JSON.stringify({ results, credits: { charged: domains.length, balance: 0 } }));
    };
    const client = new GrumiClient({ apiKey: 'grumi_test', fetch });
    const err = (await client.checkDomains(Array.from({ length: 1500 }, (_, i) => `d${i}.nl`)).catch((e: unknown) => e)) as GrumiError;
    expect(err).toMatchObject({ code: 'insufficient_credits', balance: 0, needed: 500 });
    expect(err.partial?.results).toHaveLength(1000);
    expect(err.partial?.credits.charged).toBe(1000);
  });

  it('requires an API key', () => {
    expect(() => new GrumiClient({ apiKey: '' })).toThrow(TypeError);
  });
});

describe('GrumiClient.account', () => {
  it('GETs /api/v1/account with the key and no body, and returns company and balance', async () => {
    const calls: { url: string; init: unknown }[] = [];
    const fetch: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ company: { name: 'Acme BV' }, credits: { balance: 4997 } }));
    };
    const account = await new GrumiClient({ apiKey: 'grumi_abc', fetch }).account();
    expect(account).toEqual({ company: { name: 'Acme BV' }, credits: { balance: 4997 } });
    expect(calls).toEqual([
      { url: 'https://grumi.app/api/v1/account', init: { method: 'GET', headers: { authorization: 'Bearer grumi_abc', accept: 'application/json' } } },
    ]);
  });
  it('throws invalid_key for a bad key and invalid_response for an odd body', async () => {
    await expect(new GrumiClient({ apiKey: 'grumi_x', fetch: answer(401, { error: 'invalid_key' }) }).account()).rejects.toMatchObject({ code: 'invalid_key' });
    await expect(new GrumiClient({ apiKey: 'grumi_x', fetch: answer(200, { ok: true }) }).account()).rejects.toMatchObject({ code: 'invalid_response' });
  });
});

describe('mergeResult', () => {
  it('drops the local typo hint in favour of the server answer', () => {
    const local = checkLocal('jan@gmial.com');
    expect(local.reasons).toContain('POSSIBLE_TYPO');
    const merged = mergeResult(local, { domain: 'gmial.com', status: 'valid', reasons: [], providerType: 'other' });
    expect(merged).toMatchObject({ status: 'valid', reasons: [] });
    expect(merged.suggestion).toBeUndefined();
  });
  it('marks a pending address without a domain answer as SERVICE_ERROR', () => {
    expect(mergeResult(checkLocal('jan@acme.nl'), undefined)).toMatchObject({ status: 'unknown', reasons: ['SERVICE_ERROR'] });
  });
});
