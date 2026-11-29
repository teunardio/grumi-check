/**
 * Popular consumer mail domains, most common first (ties in distance go to the earlier entry). Exact matches are never
 * corrected. Short domains (under 8 characters, such as aol.com or web.de) are protected from correction but are never
 * offered as a suggestion: too many real company domains are one letter away from them.
 */
export const POPULAR_DOMAINS: readonly string[] = [
  // Global
  'gmail.com', 'googlemail.com', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com',
  'rocketmail.com', 'aol.com', 'aim.com', 'icloud.com', 'me.com', 'mac.com', 'protonmail.com', 'protonmail.ch',
  'proton.me', 'pm.me', 'zoho.com', 'yandex.com', 'yandex.ru', 'mail.ru', 'gmx.com', 'gmx.net', 'gmx.de', 'gmx.at',
  'gmx.ch', 'web.de', 'mail.com', 'email.com', 'hey.com', 'fastmail.com', 'tutanota.com', 'tuta.io', 'titan.email',
  'qq.com', '163.com', '126.com',
  // North America, UK, Oceania
  'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'bellsouth.net', 'cox.net', 'charter.net', 'earthlink.net',
  'optonline.net', 'telus.net', 'shaw.ca', 'rogers.com', 'sympatico.ca', 'btinternet.com', 'sky.com',
  'virginmedia.com', 'talktalk.net', 'ntlworld.com', 'hotmail.co.uk', 'yahoo.co.uk', 'live.co.uk', 'bigpond.com',
  'optusnet.com.au', 'xtra.co.nz',
  // Netherlands
  'ziggo.nl', 'kpnmail.nl', 'kpnplanet.nl', 'hotmail.nl', 'outlook.nl', 'live.nl', 'xs4all.nl', 'upcmail.nl',
  'zeelandnet.nl', 'quicknet.nl', 'planet.nl', 'home.nl', 'hetnet.nl', 'casema.nl', 'chello.nl',
  // Belgium
  'telenet.be', 'skynet.be', 'proximus.be', 'scarlet.be', 'hotmail.be', 'outlook.be', 'live.be',
  // Germany, Austria, Switzerland
  't-online.de', 'freenet.de', 'posteo.de', 'outlook.de', 'hotmail.de', 'yahoo.de', 'mailbox.org', 'arcor.de',
  'bluewin.ch',
  // France
  'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'hotmail.fr', 'outlook.fr', 'live.fr', 'yahoo.fr',
  'numericable.fr', 'neuf.fr',
  // Spain, Portugal, Italy
  'telefonica.net', 'movistar.es', 'hotmail.es', 'outlook.es', 'yahoo.es', 'netcabo.pt', 'outlook.pt', 'sapo.pt',
  'libero.it', 'virgilio.it', 'tiscali.it', 'alice.it', 'hotmail.it', 'yahoo.it',
  // Central Europe
  'seznam.cz', 'wp.pl', 'o2.pl', 'onet.pl', 'interia.pl',
];

/** Brand names that are often mistyped and live on many TLDs: hotmial.co.uk becomes hotmail.co.uk. */
const POPULAR_SLDS = ['hotmail', 'outlook', 'yahoo'];

/** Mistyped TLDs that are not used for mail in practice. Real TLDs that look similar (.co, .om) are left alone. */
const TLD_TYPOS: Readonly<Record<string, string>> = {
  con: 'com', cmo: 'com', ocm: 'com', vom: 'com', xom: 'com', cpm: 'com', comm: 'com', coom: 'com', cm: 'com',
  nte: 'net', ent: 'net', nett: 'net',
  ogr: 'org', rog: 'org', orgg: 'org',
};

const MIN_TARGET_LENGTH = 8;

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev2: number[] = [];
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur.push(v);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length]!;
}

/** One edit for targets up to 9 characters (gmail.com), two for longer ones (hotmail.com). */
const thresholdFor = (target: string) => (target.length >= 10 ? 2 : 1);

function closest(value: string, candidates: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = editDistance(value, c);
    if (d <= thresholdFor(c) && d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

export interface SuggestOptions {
  /** Replaces the bundled POPULAR_DOMAINS list. */
  domains?: readonly string[];
}

/**
 * Suggests a popular mail domain for a likely typo (gmial.com becomes gmail.com), or undefined. Works offline on a
 * bundled list. A suggestion is a hint: it is never applied automatically.
 */
export function suggestDomain(domain: string, options: SuggestOptions = {}): string | undefined {
  const d = domain.trim().toLowerCase().replace(/\.$/, '');
  const dot = d.indexOf('.');
  if (dot < 1 || dot === d.length - 1) return undefined;
  const list = options.domains ? options.domains.map((x) => x.toLowerCase()) : POPULAR_DOMAINS;
  if (list.includes(d)) return undefined;

  const full = closest(d, list.filter((c) => c.length >= MIN_TARGET_LENGTH));
  if (full) return full;

  const sld = d.slice(0, dot);
  const tld = d.slice(dot + 1);
  const sldFix = POPULAR_SLDS.includes(sld) ? sld : closest(sld, POPULAR_SLDS) ?? sld;
  const tldFix = TLD_TYPOS[tld] ?? tld;
  const fixed = `${sldFix}.${tldFix}`;
  return fixed !== d ? fixed : undefined;
}
