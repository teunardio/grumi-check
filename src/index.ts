export { normalizeEmail, dedupeKey } from './normalize.js';
export { gmailCanonical } from './gmail.js';
export { isSyntaxValid, splitAddress } from './syntax.js';
export { toAsciiDomain, isReservedDomain, matchesDomain } from './domain.js';
export { ROLE_LOCALS, PLACEHOLDER_LOCALS, isRoleLocal, isPlaceholderLocal } from './lists.js';
export { suggestDomain, editDistance, POPULAR_DOMAINS, type SuggestOptions } from './suggest.js';
export { checkLocal } from './local.js';
export { REASON_EFFECTS, statusFromReasons, type ReasonEffect } from './reasons.js';
export {
  GrumiClient,
  GrumiError,
  mergeResult,
  MAX_DOMAINS_PER_REQUEST,
  MAX_DOMAIN_LENGTH,
  type Account,
  type GrumiErrorDetails,
  type GrumiClientOptions,
  type GrumiErrorCode,
  type Credits,
  type DomainCheckResponse,
  type EmailCheckResponse,
  type FetchLike,
  type RequestOptions,
} from './client.js';
export {
  REASON_CODES,
  PROVIDER_TYPES,
  type ReasonCode,
  type ProviderType,
  type ValidationStatus,
  type DomainResult,
  type LocalResult,
  type EmailResult,
} from './types.js';
