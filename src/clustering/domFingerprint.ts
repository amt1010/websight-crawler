import * as cheerio from 'cheerio';

export function computeDomFingerprint(html: string): Record<string, number> {
  const $ = cheerio.load(html);
  const counts: Record<string, number> = {};

  function walk(el: any, path: string) {
    const tag = el.tagName ?? el.name;
    if (!tag) return;
    const nextPath = `${path}>${tag}`;
    counts[nextPath] = (counts[nextPath] ?? 0) + 1;
    for (const child of $(el).children().toArray()) {
      walk(child, nextPath);
    }
  }

  const bodyEl = $('body').get(0);
  if (bodyEl) walk(bodyEl, '');
  return counts;
}

export function fingerprintSimilarity(a: Record<string, number>, b: Record<string, number>): number {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const key of keys) {
    const va = a[key] ?? 0;
    const vb = b[key] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
