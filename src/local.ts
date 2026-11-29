import { isReservedDomain, toAsciiDomain } from './domain.js';
import { isPlaceholderLocal, isRoleLocal } from './lists.js';
import { normalizeEmail } from './normalize.js';
import { suggestDomain } from './suggest.js';
import { isSyntaxValid } from './syntax.js';
import type { LocalResult, ReasonCode } from './types.js';

/**
 * Every check that needs no network: normalization, syntax, reserved domains (example.com, *.test), placeholder and
 * role local parts, and a typo suggestion for popular mail domains. `status` is 'invalid' when the address is decided
 * here and 'pending' when only a domain check (DNS, disposable lists) can decide it.
 */
export function checkLocal(email: string): LocalResult {
  const normalized = normalizeEmail(email);
  const base = { email, normalized, domain: '', role: false };
  if (!normalized) return { ...base, status: 'invalid', reasons: ['EMPTY_VALUE'] };
  if (!isSyntaxValid(normalized)) return { ...base, status: 'invalid', reasons: ['SYNTAX_INVALID'] };
  const at = normalized.lastIndexOf('@');
  const local = normalized.slice(0, at);
  const domain = toAsciiDomain(normalized.slice(at + 1));
  if (!domain) return { ...base, status: 'invalid', reasons: ['SYNTAX_INVALID'] };
  const role = isRoleLocal(local);
  if (isReservedDomain(domain)) return { ...base, domain, role, status: 'invalid', reasons: ['RESERVED_DOMAIN'] };

  const reasons: ReasonCode[] = [];
  if (isPlaceholderLocal(local)) reasons.push('PLACEHOLDER_ADDRESS');
  if (role) reasons.push('ROLE_ACCOUNT');
  const suggested = suggestDomain(domain);
  const result: LocalResult = { ...base, domain, role, status: 'pending', reasons };
  if (suggested) {
    reasons.push('POSSIBLE_TYPO');
    result.suggestion = `${local}@${suggested}`;
  }
  return result;
}
