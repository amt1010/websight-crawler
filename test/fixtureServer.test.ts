import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startFixtureServer, type FixtureServer } from './fixtures/server';

let fixture: FixtureServer;

beforeAll(async () => {
  fixture = await startFixtureServer();
});

afterAll(async () => {
  await fixture.close();
});

describe('fixture server', () => {
  it('serves the home page', async () => {
    const res = await fetch(`${fixture.url}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Jane Doe');
  });

  it('serves robots.txt disallowing /private', async () => {
    const res = await fetch(`${fixture.url}/robots.txt`);
    expect(await res.text()).toContain('Disallow: /private');
  });
});
