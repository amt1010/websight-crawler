import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startFixtureServer, type FixtureServer } from './fixtures/server';
import { crawl } from '../src/crawl';
import { CrawlAbortedError } from '../src/types';

let fixture: FixtureServer;

beforeAll(async () => {
  fixture = await startFixtureServer();
}, 30000);

afterAll(async () => {
  await fixture.close();
});

describe('crawl (end-to-end against fixture server)', () => {
  it('crawls the fixture site and produces a full CrawlResult', async () => {
    const result = await crawl(fixture.url, { maxPages: 20, maxDepth: 3, delayMs: 0 });

    expect(result.pages.length).toBeGreaterThanOrEqual(5);
    expect(result.pages.some((p) => p.url === `${fixture.url}/private/secret`)).toBe(false);

    const physicianCluster = result.clusters.find((c) => c.urlPattern === '/physicians/{slug}');
    expect(physicianCluster?.pageUrls).toHaveLength(2);

    expect(result.integrations.some((i) => i.name === 'Google Maps')).toBe(true);
    expect(result.integrations.some((i) => i.name === 'Google Tag Manager')).toBe(true);
    expect(result.integrations.some((i) => i.name === 'unknown third-party')).toBe(true);
  }, 30000);

  it('aborts when the seed domain is unreachable', async () => {
    await expect(crawl('http://127.0.0.1:9')).rejects.toThrow(CrawlAbortedError);
  }, 15000);
});
