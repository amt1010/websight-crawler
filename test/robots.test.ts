import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchRobots } from '../src/robots';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchRobots', () => {
  it('disallows paths blocked for all agents', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      text: async () => 'User-agent: *\nDisallow: /private\n',
    })));
    const robots = await fetchRobots('http://example.com');
    expect(robots.isAllowed('http://example.com/private/x')).toBe(false);
    expect(robots.isAllowed('http://example.com/public')).toBe(true);
  });

  it('allows everything when robots.txt is missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, text: async () => '' })));
    const robots = await fetchRobots('http://example.com');
    expect(robots.isAllowed('http://example.com/anything')).toBe(true);
  });
});
