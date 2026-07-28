import { describe, it, expect } from 'vitest';
import { runCrawlQueue } from '../src/crawlQueue';
import { CrawlAbortedError } from '../src/types';

const allowAll = { isAllowed: () => true };

function fakeVisit(pages: Record<string, { links: string[] }>) {
  return async (url: string) => {
    const page = pages[url];
    if (!page) return { status: 'error' as const, error: 'not found', html: '', links: [], requestUrls: [], scriptSrcs: [] };
    return { status: 'ok' as const, html: '<html></html>', links: page.links, requestUrls: [], scriptSrcs: [] };
  };
}

describe('runCrawlQueue', () => {
  it('crawls same-host links breadth-first up to maxDepth', async () => {
    const site = {
      'http://example.com/': { links: ['http://example.com/a', 'http://example.com/b'] },
      'http://example.com/a': { links: ['http://example.com/a/deep'] },
      'http://example.com/b': { links: [] },
      'http://example.com/a/deep': { links: [] },
    };
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 10, maxDepth: 1, delayMs: 0, rootHost: 'example.com', robots: allowAll },
      fakeVisit(site),
      () => ({})
    );
    const urls = pages.map((p) => p.url);
    expect(urls).toContain('http://example.com/a');
    expect(urls).toContain('http://example.com/b');
    expect(urls).not.toContain('http://example.com/a/deep');
  });

  it('stops at maxPages', async () => {
    const site = {
      'http://example.com/': { links: ['http://example.com/a', 'http://example.com/b', 'http://example.com/c'] },
      'http://example.com/a': { links: [] },
      'http://example.com/b': { links: [] },
      'http://example.com/c': { links: [] },
    };
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 2, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots: allowAll },
      fakeVisit(site),
      () => ({})
    );
    expect(pages).toHaveLength(2);
  });

  it('skips urls disallowed by robots.txt', async () => {
    const site = {
      'http://example.com/': { links: ['http://example.com/private', 'http://example.com/public'] },
      'http://example.com/private': { links: [] },
      'http://example.com/public': { links: [] },
    };
    const robots = { isAllowed: (url: string) => !url.includes('/private') };
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 10, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots },
      fakeVisit(site),
      () => ({})
    );
    expect(pages.map((p) => p.url)).not.toContain('http://example.com/private');
  });

  it('aborts with CrawlAbortedError when the seed page fails', async () => {
    await expect(
      runCrawlQueue(
        'http://example.com/',
        { maxPages: 10, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots: allowAll },
        fakeVisit({}),
        () => ({})
      )
    ).rejects.toThrow(CrawlAbortedError);
  });

  it('aborts with CrawlAbortedError when the seed is disallowed by robots.txt', async () => {
    const robots = { isAllowed: () => false };
    await expect(
      runCrawlQueue(
        'http://example.com/',
        { maxPages: 10, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots },
        fakeVisit({ 'http://example.com/': { links: [] } }),
        () => ({})
      )
    ).rejects.toThrow(CrawlAbortedError);
  });
});
