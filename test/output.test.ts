import { describe, it, expect, afterEach } from 'vitest';
import { readFile, unlink } from 'node:fs/promises';
import { writeCrawlResult, defaultOutputPath } from '../src/output';
import type { CrawlResult } from '../src/types';

const TEST_PATH = './test-output.json';

afterEach(async () => {
  await unlink(TEST_PATH).catch(() => {});
});

describe('writeCrawlResult', () => {
  it('writes the crawl result as formatted JSON', async () => {
    const result: CrawlResult = {
      domain: 'example.com',
      crawledAt: '2026-07-27T00:00:00.000Z',
      pages: [],
      clusters: [],
      integrations: [],
      errors: [],
    };
    await writeCrawlResult(result, TEST_PATH);
    const written = JSON.parse(await readFile(TEST_PATH, 'utf-8'));
    expect(written.domain).toBe('example.com');
  });

  it('omits per-page html and screenshot from the written JSON', async () => {
    const result: CrawlResult = {
      domain: 'example.com',
      crawledAt: '2026-07-27T00:00:00.000Z',
      pages: [
        {
          url: 'https://example.com/',
          path: '/',
          depth: 0,
          status: 'ok',
          links: [],
          requestUrls: [],
          scriptSrcs: [],
          domFingerprint: {},
          html: '<html>big page content</html>',
          screenshot: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        },
      ],
      clusters: [],
      integrations: [],
      errors: [],
    };
    await writeCrawlResult(result, TEST_PATH);
    const written = JSON.parse(await readFile(TEST_PATH, 'utf-8'));
    expect(written.pages[0].html).toBeUndefined();
    expect(written.pages[0].screenshot).toBeUndefined();
    expect(written.pages[0].url).toBe('https://example.com/');
    expect(written.pages[0].status).toBe('ok');
  });
});

describe('defaultOutputPath', () => {
  it('produces a filesystem-safe path containing the domain', () => {
    const path = defaultOutputPath('example.com');
    expect(path).toContain('example.com');
    expect(path.endsWith('.json')).toBe(true);
  });
});
