import { describe, it, expect } from 'vitest';
import { parseCliArgs } from '../src/cli';

describe('parseCliArgs', () => {
  it('parses a bare domain', () => {
    const parsed = parseCliArgs(['example.com']);
    expect(parsed.domain).toBe('example.com');
    expect(parsed.options).toEqual({});
  });

  it('parses max-pages, max-depth and out flags', () => {
    const parsed = parseCliArgs(['example.com', '--max-pages', '10', '--max-depth', '2', '--out', 'result.json']);
    expect(parsed.options).toEqual({ maxPages: 10, maxDepth: 2 });
    expect(parsed.outPath).toBe('result.json');
  });

  it('throws when no domain is given', () => {
    expect(() => parseCliArgs([])).toThrow();
  });

  it('throws when --max-pages is not numeric', () => {
    expect(() => parseCliArgs(['example.com', '--max-pages', 'notanumber'])).toThrow();
  });

  it('throws when --max-depth is not numeric', () => {
    expect(() => parseCliArgs(['example.com', '--max-depth', 'notanumber'])).toThrow();
  });

  it('throws when --max-pages is non-positive', () => {
    expect(() => parseCliArgs(['example.com', '--max-pages', '0'])).toThrow();
  });
});
