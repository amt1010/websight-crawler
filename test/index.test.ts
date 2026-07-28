import { describe, it, expect } from 'vitest';
import { crawl, CrawlAbortedError } from '../src/index.js';

describe('package entry point', () => {
  it('exports crawl and CrawlAbortedError', () => {
    expect(typeof crawl).toBe('function');
    expect(typeof CrawlAbortedError).toBe('function');
  });
});
