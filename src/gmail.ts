const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);

/**
 * The mailbox an address really reaches. For gmail.com and googlemail.com, Gmail ignores dots and a `+tag` in the
 * local part, and googlemail.com is the same as gmail.com. Other addresses are only trimmed and lowercased.
 */
export function gmailCanonical(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf('@');
  if (at < 1) return lower;
  const domain = lower.slice(at + 1).replace(/\.$/, '');
  if (!GMAIL_DOMAINS.has(domain)) return lower;
  const local = lower.slice(0, at).split('+')[0]!.replace(/\./g, '');
  return local ? `${local}@gmail.com` : lower;
}
