import { describe, it, expect } from 'vitest';
import { isSameHost, normalizeUrl, classifyPathPattern } from '../src/urlUtils';

describe('isSameHost', () => {
  it('returns true for same host and port', () => {
    expect(isSameHost('http://example.com:8080/a', 'example.com:8080')).toBe(true);
  });
  it('returns false for different host', () => {
    expect(isSameHost('http://other.com/a', 'example.com')).toBe(false);
  });
  it('returns false for invalid urls', () => {
    expect(isSameHost('not a url', 'example.com')).toBe(false);
  });
});

describe('normalizeUrl', () => {
  it('strips hash and trailing slash', () => {
    expect(normalizeUrl('http://example.com/foo/#section')).toBe('http://example.com/foo');
  });
  it('keeps root path as a single slash', () => {
    expect(normalizeUrl('http://example.com')).toBe('http://example.com/');
  });
  it('returns invalid url unchanged', () => {
    expect(normalizeUrl('not a valid url')).toBe('not a valid url');
  });
});

describe('classifyPathPattern', () => {
  it('classifies numeric segments', () => {
    expect(classifyPathPattern('/blog/2024/07')).toBe('/blog/{n}/{n}');
  });
  it('classifies slug segments', () => {
    expect(classifyPathPattern('/physicians/jane-doe')).toBe('/physicians/{slug}');
  });
  it('classifies uuid segments', () => {
    expect(classifyPathPattern('/orders/550e8400-e29b-41d4-a716-446655440000')).toBe('/orders/{uuid}');
  });
  it('leaves plain segments alone', () => {
    expect(classifyPathPattern('/contact')).toBe('/contact');
  });
});
