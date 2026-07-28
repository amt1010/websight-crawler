import type { PageRecord } from './types.js';
import { CrawlAbortedError } from './types.js';
import type { RobotsChecker } from './robots.js';
import { isSameHost, normalizeUrl } from './urlUtils.js';

export interface VisitFn {
  (url: string): Promise<{
    status: 'ok' | 'error';
    error?: string;
    html: string;
    screenshot: Buffer;
    links: string[];
    requestUrls: string[];
    scriptSrcs: string[];
  }>;
}

export interface CrawlQueueOptions {
  maxPages: number;
  maxDepth: number;
  delayMs: number;
  rootHost: string;
  robots: RobotsChecker;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runCrawlQueue(
  seedUrl: string,
  options: CrawlQueueOptions,
  visit: VisitFn,
  computeFingerprint: (html: string) => Record<string, number>
): Promise<PageRecord[]> {
  const seed = normalizeUrl(seedUrl);

  if (!options.robots.isAllowed(seed)) {
    throw new CrawlAbortedError(`Seed page ${seed} is disallowed by robots.txt`);
  }

  const visited = new Set<string>();
  const queue: { url: string; depth: number }[] = [{ url: seed, depth: 0 }];
  const pages: PageRecord[] = [];
  let isFirst = true;

  while (queue.length > 0 && pages.length < options.maxPages) {
    const next = queue.shift()!;
    if (visited.has(next.url)) continue;
    if (next.depth > options.maxDepth) continue;
    if (!options.robots.isAllowed(next.url)) continue;

    visited.add(next.url);

    if (!isFirst) await sleep(options.delayMs);
    isFirst = false;

    const result = await visit(next.url);

    if (result.status === 'error' && next.url === seed) {
      throw new CrawlAbortedError(`Seed page ${seed} could not be crawled: ${result.error}`);
    }

    pages.push({
      url: next.url,
      path: new URL(next.url).pathname,
      depth: next.depth,
      status: result.status,
      error: result.error,
      links: result.links,
      requestUrls: result.requestUrls,
      scriptSrcs: result.scriptSrcs,
      domFingerprint: result.status === 'ok' ? computeFingerprint(result.html) : {},
      html: result.html,
      screenshot: result.screenshot,
    });

    if (result.status === 'ok') {
      for (const link of result.links) {
        const normalized = normalizeUrl(link);
        if (!visited.has(normalized) && isSameHost(normalized, options.rootHost)) {
          queue.push({ url: normalized, depth: next.depth + 1 });
        }
      }
    }
  }

  return pages;
}
