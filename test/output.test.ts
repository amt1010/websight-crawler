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
});

describe('defaultOutputPath', () => {
  it('produces a filesystem-safe path containing the domain', () => {
    const path = defaultOutputPath('example.com');
    expect(path).toContain('example.com');
    expect(path.endsWith('.json')).toBe(true);
  });
});
