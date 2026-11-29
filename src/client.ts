import { toAsciiDomain } from './domain.js';
import { checkLocal } from './local.js';
import { statusFromReasons } from './reasons.js';
import type { DomainResult, EmailResult, LocalResult, ReasonCode } from './types.js';

/** The API accepts at most this many domains per request. */
export const MAX_DOMAINS_PER_REQUEST = 1000;

/** The longest domain the API accepts. */
export const MAX_DOMAIN_LENGTH = 253;

export type GrumiErrorCode =
  /** 401: missing, unknown or revoked key. */
  | 'invalid_key'
  /** 402: not enough credits; nothing was checked or charged. See `balance` and `needed`. */
  | 'insufficient_credits'
  /** 400, 413, 415: the request did not match the schema. */
  | 'invalid_request'
  /** 400: a value contained an @. The client never sends one; seen only with a custom caller. */
  | 'address_not_allowed'
  /** 429: too many requests. See `retryAfter`. */
  | 'rate_limited'
  /** 5xx: a server error. */
  | 'internal'
  /** Any other HTTP error. */
  | 'http_error'
  | 'network_error'
  | 'invalid_response';

export interface Credits {
  /** Credits charged by these calls: one per unique domain. */
  charged: number;
  /** Credit balance after the last call. */
  balance: number;
}

export interface DomainCheckResponse {
  results: DomainResult[];
  credits: Credits;
}

export interface EmailCheckResponse {
  results: EmailResult[];
  credits: Credits;
}

export interface Account {
  company: { name: string };
  credits: { balance: number };
}

export class GrumiError extends Error {
  readonly code: GrumiErrorCode;
  /** HTTP status, when the API answered. */
  readonly status?: number;
  /** Seconds to wait before retrying, from the Retry-After header of a 429. */
  readonly retryAfter?: number;
  /** For insufficient_credits: the balance at the time of the call. */
  readonly balance?: number;
  /** For insufficient_credits: the credits the refused call needed. */
  readonly needed?: number;
  /** Results of the batches that succeeded before this error (their credits are spent). */
  readonly partial?: DomainCheckResponse;

  constructor(code: GrumiErrorCode, message: string, extra: GrumiErrorDetails & { partial?: DomainCheckResponse; cause?: unknown } = {}) {
    super(message, extra.cause === undefined ? undefined : { cause: extra.cause });
    this.name = 'GrumiError';
    this.code = code;
    if (extra.status !== undefined) this.status = extra.status;
    if (extra.retryAfter !== undefined) this.retryAfter = extra.retryAfter;
    if (extra.balance !== undefined) this.balance = extra.balance;
    if (extra.needed !== undefined) this.needed = extra.needed;
    if (extra.partial !== undefined) this.partial = extra.partial;
  }

  /** The HTTP details of this error, without `partial`, for re-throwing with more context. */
  details(): GrumiErrorDetails {
    const d: GrumiErrorDetails = {};
    if (this.status !== undefined) d.status = this.status;
    if (this.retryAfter !== undefined) d.retryAfter = this.retryAfter;
    if (this.balance !== undefined) d.balance = this.balance;
    if (this.needed !== undefined) d.needed = this.needed;
    return d;
  }
}

export interface GrumiErrorDetails {
  status?: number;
  retryAfter?: number;
  balance?: number;
  needed?: number;
}

export type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<Response>;

export interface GrumiClientOptions {
  /** A Grumi API key (`grumi_...`). Keep it on a server: never ship it in public frontend code. */
  apiKey: string;
  /** Defaults to https://grumi.app. */
  baseUrl?: string;
  /** Custom fetch, for tests or older runtimes. Defaults to the global fetch. */
  fetch?: FetchLike;
}

export interface RequestOptions {
  signal?: AbortSignal;
}

const SERVER_CODES: ReadonlySet<string> = new Set(['invalid_key', 'insufficient_credits', 'invalid_request', 'address_not_allowed', 'rate_limited', 'internal']);

/** The error code for a failed response: the server's `error` field when it is a known code, else from the HTTP status. */
function errorCode(status: number, serverError: string): GrumiErrorCode {
  if (SERVER_CODES.has(serverError)) return serverError as GrumiErrorCode;
  if (status === 401) return 'invalid_key';
  if (status === 402) return 'insufficient_credits';
  if (status === 429) return 'rate_limited';
  if (status === 400 || status === 413 || status === 415) return 'invalid_request';
  if (status >= 500) return 'internal';
  return 'http_error';
}

const nonNegative = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Domain results for a value that is not a hostname: answered locally, never sent. */
function unparseable(domain: string): DomainResult {
  return { domain, status: 'invalid', reasons: ['DOMAIN_NOT_FOUND'], providerType: 'unknown' };
}

/**
 * Merges a local result with the API's answer for its domain, with the same rules as the Grumi app. The server is the
 * authority on domain-level reasons, so the local typo hint is replaced by the server's.
 */
export function mergeResult(local: LocalResult, domainResult: DomainResult | undefined): EmailResult {
  const base = { email: local.email, normalized: local.normalized, domain: local.domain, role: local.role };
  if (local.status === 'invalid') {
    return { ...base, status: 'invalid', reasons: [...local.reasons], providerType: 'unknown' };
  }
  const domainReasons: ReasonCode[] = domainResult ? domainResult.reasons : ['SERVICE_ERROR'];
  const localReasons = local.reasons.filter((r) => r !== 'POSSIBLE_TYPO');
  const reasons = [...new Set([...localReasons, ...domainReasons])];
  const result: EmailResult = { ...base, status: statusFromReasons(reasons), reasons, providerType: domainResult?.providerType ?? 'unknown' };
  if (domainResult?.suggestion) {
    result.suggestion = `${local.normalized.slice(0, local.normalized.lastIndexOf('@'))}@${domainResult.suggestion}`;
  }
  return result;
}

function isDomainResult(x: unknown): x is DomainResult {
  const r = x as DomainResult;
  return !!r && typeof r.domain === 'string' && typeof r.status === 'string' && Array.isArray(r.reasons);
}

export class GrumiClient {
  readonly #apiKey: string;
  readonly #baseUrl: string;
  readonly #fetch: FetchLike | undefined;

  constructor(options: GrumiClientOptions) {
    if (!options || typeof options.apiKey !== 'string' || !options.apiKey.trim()) {
      throw new TypeError('GrumiClient: apiKey is required');
    }
    this.#apiKey = options.apiKey.trim();
    this.#baseUrl = (options.baseUrl ?? 'https://grumi.app').replace(/\/+$/, '');
    this.#fetch = options.fetch;
  }

  /**
   * Checks domains on the Grumi API (DNS, MX, disposable, parked, typo, provider type). Domains are converted to
   * lowercase ASCII and deduplicated first, then sent in batches of 1000. One result per unique domain, keyed by its
   * ASCII form. Values that are not hostnames are answered locally with DOMAIN_NOT_FOUND and never sent.
   */
  async checkDomains(domains: readonly string[], options: RequestOptions = {}): Promise<DomainCheckResponse> {
    const results: DomainResult[] = [];
    const unique = new Set<string>();
    const bad = new Set<string>();
    for (const raw of domains) {
      const ascii = toAsciiDomain(String(raw));
      if (ascii && ascii.length <= MAX_DOMAIN_LENGTH) unique.add(ascii);
      else bad.add(String(raw));
    }
    const credits: Credits = { charged: 0, balance: 0 };
    const all = [...unique];
    for (let i = 0; i < all.length; i += MAX_DOMAINS_PER_REQUEST) {
      const batch = all.slice(i, i + MAX_DOMAINS_PER_REQUEST);
      let res: DomainCheckResponse;
      try {
        res = await this.#postDomains(batch, options.signal);
      } catch (err) {
        if (err instanceof GrumiError && i > 0) {
          throw new GrumiError(err.code, err.message, {
            ...err.details(),
            partial: { results: [...results], credits: { ...credits } },
            cause: err,
          });
        }
        throw err;
      }
      const byDomain = new Map(res.results.map((r) => [r.domain.toLowerCase(), r]));
      for (const d of batch) {
        const r = byDomain.get(d);
        results.push(r ? { ...r, domain: d } : { domain: d, status: 'unknown', reasons: ['SERVICE_ERROR'], providerType: 'unknown' });
      }
      credits.charged += res.credits.charged;
      credits.balance = res.credits.balance;
    }
    for (const b of bad) results.push(unparseable(b));
    return { results, credits };
  }

  /**
   * Checks addresses. The local checks run on every address; only the unique domains of the addresses that still need
   * a domain check are sent to the API. Addresses and local parts never leave your environment.
   * One result per input, in the same order.
   */
  async checkEmails(emails: readonly string[], options: RequestOptions = {}): Promise<EmailCheckResponse> {
    const locals = emails.map((e) => checkLocal(String(e)));
    const pending = [...new Set(locals.filter((l) => l.status === 'pending').map((l) => l.domain))];
    const domainResponse = pending.length ? await this.checkDomains(pending, options) : { results: [], credits: { charged: 0, balance: 0 } };
    const byDomain = new Map(domainResponse.results.map((r) => [r.domain, r]));
    return { results: locals.map((l) => mergeResult(l, byDomain.get(l.domain))), credits: domainResponse.credits };
  }

  /**
   * Verifies the key and reads the company name and credit balance. Free: costs no credits. The rate limits of the
   * key apply as for checkDomains.
   */
  async account(options: RequestOptions = {}): Promise<Account> {
    const b = (await this.#request('GET', '/api/v1/account', undefined, options.signal)) as Account | undefined;
    if (!b || typeof b.company?.name !== 'string' || typeof b.credits?.balance !== 'number') {
      throw new GrumiError('invalid_response', 'Grumi API returned an unexpected response');
    }
    return { company: { name: b.company.name }, credits: { balance: b.credits.balance } };
  }

  async #postDomains(domains: string[], signal: AbortSignal | undefined): Promise<DomainCheckResponse> {
    const b = (await this.#request('POST', '/api/v1/domains', JSON.stringify({ domains }), signal)) as DomainCheckResponse | undefined;
    if (!b || !Array.isArray(b.results) || !b.results.every(isDomainResult) || typeof b.credits?.charged !== 'number' || typeof b.credits?.balance !== 'number') {
      throw new GrumiError('invalid_response', 'Grumi API returned an unexpected response');
    }
    return b;
  }

  async #request(method: 'GET' | 'POST', path: string, body: string | undefined, signal: AbortSignal | undefined): Promise<unknown> {
    const fetchImpl = this.#fetch ?? (globalThis.fetch as unknown as FetchLike | undefined);
    if (!fetchImpl) throw new GrumiError('network_error', 'No fetch available: pass `fetch` to GrumiClient');
    const headers: Record<string, string> = { authorization: `Bearer ${this.#apiKey}`, accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    let res: Response;
    try {
      res = await fetchImpl(`${this.#baseUrl}${path}`, {
        method,
        headers,
        ...(body !== undefined && { body }),
        ...(signal && { signal }),
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      throw new GrumiError('network_error', `Grumi API request failed: ${(err as Error)?.message ?? String(err)}`, { cause: err });
    }
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      json = undefined;
    }
    if (!res.ok) {
      const e = (json ?? {}) as { error?: unknown; message?: unknown; retryAfter?: unknown; balance?: unknown; needed?: unknown };
      const serverError = typeof e.error === 'string' ? e.error : '';
      const code = errorCode(res.status, serverError);
      const detail = [serverError, typeof e.message === 'string' ? e.message : ''].filter(Boolean).join(': ');
      const details: GrumiErrorDetails = { status: res.status };
      if (code === 'rate_limited') {
        const retryAfter = nonNegative(res.headers?.get?.('retry-after')) ?? nonNegative(e.retryAfter);
        if (retryAfter !== undefined) details.retryAfter = retryAfter;
      }
      if (code === 'insufficient_credits') {
        const balance = nonNegative(e.balance);
        const needed = nonNegative(e.needed);
        if (balance !== undefined) details.balance = balance;
        if (needed !== undefined) details.needed = needed;
      }
      throw new GrumiError(code, `Grumi API error ${res.status}${detail ? `: ${detail}` : ''}`, details);
    }
    return json;
  }
}
