# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-11-29

First release.

### Added

- Local checks with no network access: `normalizeEmail`, `dedupeKey`, `gmailCanonical`, `isSyntaxValid`,
  `splitAddress`, `toAsciiDomain`, `isReservedDomain`, role and placeholder detection, `suggestDomain` with a bundled
  list of popular mail domains, and `checkLocal`.
- `GrumiClient` with `checkDomains` and `checkEmails` for the Grumi API v1 (`POST /api/v1/domains`). Only unique
  domains are sent, never addresses.
- `GrumiClient.account()` for the free `GET /api/v1/account`: company name and credit balance, to test a key.
- Typed errors (`GrumiError` with a `code` matching the API: `invalid_key`, `insufficient_credits` with `balance` and
  `needed`, `invalid_request`, `address_not_allowed`, `rate_limited` with `retryAfter`, `internal`), the reason codes
  and the status rules of the Grumi app.
