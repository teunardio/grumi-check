# grumi-check

Privacy-first email address checks for browsers and Node. `grumi-check` runs the checks that need no network (syntax,
typos in popular mail domains, role and placeholder addresses, reserved domains) right where your data is. When you
want the domain checks too (DNS, MX, disposable and parked domains, provider type), it sends **only the unique domains**
to the [Grumi](https://grumi.app) API. Addresses and local parts never leave your environment, and the local checks
work fully offline. It is the same engine that powers grumi.app, and you can see for yourself what leaves the browser
on [grumi.app/proof/](https://grumi.app/proof/).

- Zero runtime dependencies, ESM with TypeScript types.
- Works in modern browsers and Node 20+.
- MIT licensed.

## Install

```sh
npm install grumi-check
```

## Examples

Local checks only, no network, no account:

```ts
import { checkLocal, suggestDomain } from 'grumi-check';

checkLocal('Info@Acme.nl');
// { email: 'Info@Acme.nl', normalized: 'Info@acme.nl', domain: 'acme.nl', status: 'pending',
//   reasons: ['ROLE_ACCOUNT'], role: true }

checkLocal('jan@gmial.com').suggestion; // 'jan@gmail.com'
checkLocal('not-an-email').status;      // 'invalid' (reasons: ['SYNTAX_INVALID'])
suggestDomain('hotmial.com');           // 'hotmail.com'
```

With an API key (a company owner creates one in the Grumi app under API):

```ts
import { GrumiClient } from 'grumi-check';

const grumi = new GrumiClient({ apiKey: process.env.GRUMI_API_KEY! });
const { company, credits: { balance } } = await grumi.account(); // free: checks the key
const { results, credits } = await grumi.checkEmails(['jan@acme.nl', 'test@yopmail.com', 'piet@gmial.com']);
// The API only received ["acme.nl", "yopmail.com", "gmial.com"].
for (const r of results) console.log(r.email, r.status, r.reasons, r.suggestion ?? '');
console.log(`charged ${credits.charged} credits, ${credits.balance} left`);
```

Keep API keys on a server. Do not ship a key in public frontend code.

## What the checks do

| Check | Where | What it does |
| --- | --- | --- |
| Normalization | local | Trims spaces, NBSP and zero-width characters; strips `mailto:`, `<...>` and quotes around the value; lowercases the domain. |
| Syntax | local | RFC-style address syntax with a real TLD; no IP literals; 64 character local part, 254 character total. |
| Reserved domains | local | `example.com`, `*.test`, `*.invalid`, `*.localhost`, `*.local`: never real mail. |
| Placeholder and role | local | `test@`, `noemail@`, `john.doe@` are placeholders; `info@`, `sales@`, `noreply@` are role mailboxes (info only). |
| Typo suggestion | local and API | Close to a popular mail domain (`gmial.com`), or an obvious TLD typo (`.con`). A suggestion is never applied automatically. |
| Gmail canonical form | local | `gmailCanonical` maps `J.an+news@googlemail.com` to `jan@gmail.com`, for finding duplicates. |
| DNS and MX | API | Domain exists, accepts mail (MX), does not reject mail (null MX). |
| Disposable and parked | API | Known throwaway domains and mail servers, parked domains, test domains. |
| Provider type | API | Webmail, Google Workspace, Microsoft 365, mail gateway or other. |

What it does **not** do: it never contacts a mailbox. There is no SMTP check, no "does this mailbox exist" probe, and no
sending. A valid result means the address is well formed and its domain can receive mail, not that the person exists.

## Status rules

Every address ends with one status, derived from its reason codes:

- `invalid`: a reason with an invalid effect (`SYNTAX_INVALID`, `RESERVED_DOMAIN`, `DOMAIN_NOT_FOUND`, `DOMAIN_REJECTS_MAIL`, ...).
- `suspicious`: otherwise a suspicious reason (`DISPOSABLE_DOMAIN`, `POSSIBLE_TYPO`, `NO_MX_RECORD`, `PLACEHOLDER_ADDRESS`, ...).
- `unknown`: otherwise a temporary problem (`DNS_TEMPORARY_FAILURE`, `SERVICE_ERROR`, `NOT_VALIDATED`). Retry later.
- `valid`: none of the above. `ROLE_ACCOUNT` is information only.

`REASON_EFFECTS` and `statusFromReasons` are exported so you can apply the same rules yourself.

## API reference

### Local functions

- `normalizeEmail(raw: string): string` cleans up a pasted address (see above).
- `dedupeKey(normalized: string): string` is the lowercase key for finding duplicates.
- `gmailCanonical(email: string): string` is the Gmail mailbox an address really reaches; other addresses are lowercased.
- `isSyntaxValid(email: string): boolean` checks the syntax of a normalized address.
- `splitAddress(email: string): { local, domain } | null` splits at the last `@`.
- `toAsciiDomain(domain: string): string | null` gives the lowercase ASCII (punycode) form, or null when it is not a hostname.
- `isReservedDomain(domain)`, `matchesDomain(set, domain)` (domain or subdomain of a set entry).
- `isRoleLocal(local)`, `isPlaceholderLocal(local)`, `ROLE_LOCALS`, `PLACEHOLDER_LOCALS`.
- `suggestDomain(domain: string, options?: { domains?: string[] }): string | undefined` suggests a popular domain for a typo.
  `POPULAR_DOMAINS` is the bundled list; `editDistance(a, b)` is the distance used.
- `checkLocal(email: string): LocalResult` runs all local checks:

```ts
interface LocalResult {
  email: string;        // the input
  normalized: string;
  domain: string;       // lowercase ASCII, '' when the syntax is invalid
  status: 'invalid' | 'pending'; // 'pending': only a domain check can decide
  reasons: ReasonCode[];
  suggestion?: string;  // corrected address, for a likely typo
  role: boolean;
}
```

### `new GrumiClient({ apiKey, baseUrl?, fetch? })`

- `apiKey`: your Grumi API key (`grumi_...`).
- `baseUrl`: defaults to `https://grumi.app`.
- `fetch`: a custom fetch implementation; defaults to the global `fetch`.

`checkDomains(domains, { signal? })` returns `{ results: DomainResult[], credits: { charged, balance } }`. Domains are
converted to lowercase ASCII and deduplicated, then sent to `POST /api/v1/domains` in batches of 1000. Values that are
not hostnames (or longer than 253 characters) are answered locally with `DOMAIN_NOT_FOUND` and never sent. One credit
per unique domain. The credits of a batch are taken before its checks run; when the balance is too low, nothing in that
batch is checked or charged.

`checkEmails(emails, { signal? })` returns `{ results: EmailResult[], credits }`, one result per input in the same
order. It runs `checkLocal` on every address and sends only the unique domains of the addresses that still need a
domain check. When everything is decided locally, no request is made at all.

```ts
interface EmailResult {
  email: string;
  normalized: string;
  domain: string;
  status: 'valid' | 'invalid' | 'suspicious' | 'unknown';
  reasons: ReasonCode[];
  suggestion?: string;
  role: boolean;
  providerType: 'webmail' | 'google_workspace' | 'microsoft_365' | 'gateway' | 'other' | 'unknown';
}
```

`account({ signal? })` calls the free `GET /api/v1/account` and returns `{ company: { name }, credits: { balance } }`.
Use it to test a key. It costs no credits; the rate limits of the key apply.

`mergeResult(local, domainResult)` is the merge step on its own, for when you call the API yourself.

### Errors

Failed calls throw a `GrumiError` with a `code`:

| `code` | When |
| --- | --- |
| `invalid_key` | HTTP 401: the key is missing, unknown or revoked. |
| `insufficient_credits` | HTTP 402: not enough credits; nothing in that batch was checked or charged. `balance` and `needed` hold the numbers. |
| `invalid_request` | HTTP 400, 413 or 415: the request did not match the schema. The message holds the server's explanation. |
| `address_not_allowed` | HTTP 400: a value contained an `@`. The client never sends one; you only see this when calling the API another way. |
| `rate_limited` | HTTP 429: 60 requests a minute per key, plus a limit per IP address. `retryAfter` holds the seconds to wait. |
| `internal` | HTTP 5xx: a server error. Retry later. |
| `http_error` | Any other HTTP error. |
| `network_error` | The request did not reach the API. |
| `invalid_response` | The API answered with something unexpected. |

Every API error carries the HTTP `status`.

When a later batch of a large `checkDomains` call fails, `error.partial` holds the results (and spent credits) of the
batches that succeeded.

## How it relates to grumi.app

[grumi.app](https://grumi.app) is a hosted list cleaner for CSV and Excel files that runs these same checks in your
browser. `grumi-check` gives developers the same building blocks. API documentation, limits and pricing are on
[grumi.app/developers/](https://grumi.app/developers/).

Related: [n8n-nodes-grumi](https://github.com/teunardio/n8n-nodes-grumi) brings the same checks to n8n workflows.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The syntax check contains a reduced copy of validator.js (MIT); see [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES).
