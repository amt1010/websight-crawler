import { chromium } from 'playwright';
import type { CrawlOptions, CrawlResult } from './types.js';
import { fetchRobots } from './robots.js';
import { runCrawlQueue } from './crawlQueue.js';
import { visitPage } from './pageVisitor.js';
import { computeDomFingerprint } from './clustering/domFingerprint.js';
import { buildClusters } from './clustering/index.js';
import { matchSignatures } from './signatures.js';

const DEFAULT_OPTIONS: CrawlOptions = {
  maxPages: 50,
  maxDepth: 3,
  delayMs: 250,
};

export async function crawl(domain: string, options: Partial<CrawlOptions> = {}): Promise<CrawlResult> {
  const opts: CrawlOptions = {
    maxPages: options.maxPages ?? DEFAULT_OPTIONS.maxPages,
    maxDepth: options.maxDepth ?? DEFAULT_OPTIONS.maxDepth,
    delayMs: options.delayMs ?? DEFAULT_OPTIONS.delayMs,
  };
  const seedUrl = /^https?:\/\//i.test(domain) ? domain : `https://${domain}`;
  const rootHost = new URL(seedUrl).host;

  const robots = await fetchRobots(seedUrl);
  const browser = await chromium.launch();

  try {
    const pages = await runCrawlQueue(
      seedUrl,
      { maxPages: opts.maxPages, maxDepth: opts.maxDepth, delayMs: opts.delayMs, rootHost, robots },
      (url) => visitPage(browser, url, rootHost),
      computeDomFingerprint
    );

    const clusters = buildClusters(pages);
    const allUrls = pages.flatMap((p) => [...p.requestUrls, ...p.scriptSrcs]);
    const integrations = matchSignatures(allUrls, rootHost);
    const errors = pages
      .filter((p) => p.status === 'error')
      .map((p) => ({ url: p.url, error: p.error ?? 'unknown error' }));

    return {
      domain: rootHost,
      crawledAt: new Date().toISOString(),
      pages,
      clusters,
      integrations,
      errors,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}
