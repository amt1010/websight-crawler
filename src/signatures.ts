import { SIGNATURES } from './signatures.data.js';
import type { DetectedIntegration } from './types.js';

export function matchSignatures(urls: string[], ownHost: string): DetectedIntegration[] {
  const byName = new Map<string, DetectedIntegration>();
  const unknownDomains = new Set<string>();

  for (const url of urls) {
    let host: string;
    try {
      host = new URL(url).host;
    } catch {
      continue;
    }
    if (host === ownHost) continue;

    const signature = SIGNATURES.find((s) => s.match.test(url));
    if (signature) {
      const existing = byName.get(signature.name);
      if (existing) {
        if (!existing.matchedUrls.includes(url)) existing.matchedUrls.push(url);
      } else {
        byName.set(signature.name, { name: signature.name, category: signature.category, matchedUrls: [url] });
      }
    } else {
      unknownDomains.add(host);
    }
  }

  const result = Array.from(byName.values());
  if (unknownDomains.size > 0) {
    result.push({ name: 'unknown third-party', category: 'unknown', matchedUrls: Array.from(unknownDomains) });
  }
  return result;
}
