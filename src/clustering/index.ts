import type { PageRecord, Cluster } from '../types.js';
import { classifyPathPattern } from '../urlUtils.js';
import { fingerprintSimilarity } from './domFingerprint.js';

const SAME_GROUP_THRESHOLD = 0.85;
const CROSS_GROUP_MERGE_THRESHOLD = 0.95;

export function buildClusters(pages: PageRecord[]): Cluster[] {
  const okPages = pages.filter((p) => p.status === 'ok');

  const urlGroups = new Map<string, PageRecord[]>();
  for (const page of okPages) {
    const pattern = classifyPathPattern(new URL(page.url).pathname);
    const group = urlGroups.get(pattern) ?? [];
    group.push(page);
    urlGroups.set(pattern, group);
  }

  const clusters: Cluster[] = [];
  let nextId = 1;

  for (const [pattern, groupPages] of urlGroups) {
    for (const page of groupPages) {
      const match = clusters.find(
        (c) =>
          c.urlPattern === pattern &&
          fingerprintSimilarity(c.representativeFingerprint, page.domFingerprint) >= SAME_GROUP_THRESHOLD
      );
      if (match) {
        match.pageUrls.push(page.url);
      } else {
        clusters.push({
          id: `cluster-${nextId++}`,
          urlPattern: pattern,
          pageUrls: [page.url],
          representativeFingerprint: page.domFingerprint,
        });
      }
    }
  }

  const merged: Cluster[] = [];
  for (const cluster of clusters) {
    const target = merged.find(
      (m) => fingerprintSimilarity(m.representativeFingerprint, cluster.representativeFingerprint) >= CROSS_GROUP_MERGE_THRESHOLD
    );
    if (target) {
      target.pageUrls.push(...cluster.pageUrls);
    } else {
      merged.push(cluster);
    }
  }

  return merged;
}
