/** Final status of an address. Same values as the Grumi app. */
export type ValidationStatus = 'valid' | 'invalid' | 'suspicious' | 'unknown';

export const REASON_CODES = [
  'SYNTAX_INVALID',
  'RESERVED_DOMAIN',
  'BLOCKLISTED_DOMAIN',
  'TEST_DOMAIN',
  'PLACEHOLDER_ADDRESS',
  'DISPOSABLE_DOMAIN',
  'DISPOSABLE_MAIL_SERVER',
  'PARKED_DOMAIN',
  'POSSIBLE_TYPO',
  'ROLE_ACCOUNT',
  'DOMAIN_REJECTS_MAIL',
  'NO_MX_RECORD',
  'DOMAIN_NOT_FOUND',
  'DNS_TEMPORARY_FAILURE',
  'SERVICE_ERROR',
  'NOT_VALIDATED',
  'EMPTY_VALUE',
  'DUPLICATE',
] as const;

export type ReasonCode = (typeof REASON_CODES)[number];

export const PROVIDER_TYPES = ['webmail', 'google_workspace', 'microsoft_365', 'gateway', 'other', 'unknown'] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

/** One domain as the Grumi API returns it. */
export interface DomainResult {
  /** The domain as the client sent it. */
  domain: string;
  status: ValidationStatus;
  /** Domain-level reason codes only. */
  reasons: ReasonCode[];
  /** Suggested replacement domain, never applied automatically. */
  suggestion?: string;
  providerType: ProviderType;
}

/** Result of the checks that run without any network access. */
export interface LocalResult {
  /** The input as given. */
  email: string;
  /** Cleaned-up address (see normalizeEmail). */
  normalized: string;
  /** Lowercase ASCII (punycode) domain, '' when the syntax is invalid. */
  domain: string;
  /** 'invalid' when decided locally, 'pending' when the domain still needs a check. */
  status: 'invalid' | 'pending';
  reasons: ReasonCode[];
  /** Suggested corrected address for a likely typo in a popular domain, never applied automatically. */
  suggestion?: string;
  /** True for shared role mailboxes such as info@ or sales@. */
  role: boolean;
}

/** Result for one address after the local checks and the domain check are merged. */
export interface EmailResult {
  email: string;
  normalized: string;
  domain: string;
  status: ValidationStatus;
  reasons: ReasonCode[];
  /** Suggested corrected address, never applied automatically. */
  suggestion?: string;
  role: boolean;
  providerType: ProviderType;
}
