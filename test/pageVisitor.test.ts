import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { startFixtureServer, type FixtureServer } from './fixtures/server';
import { visitPage } from '../src/pageVisitor';

let browser: Browser;
let fixture: FixtureServer;

beforeAll(async () => {
  fixture = await startFixtureServer();
  browser = await chromium.launch();
}, 30000);

afterAll(async () => {
  await browser.close();
  await fixture.close();
});

describe('visitPage', () => {
  it('captures same-host links', async () => {
    const rootHost = new URL(fixture.url).host;
    const result = await visitPage(browser, `${fixture.url}/`, rootHost);
    expect(result.status).toBe('ok');
    expect(result.links).toContain(`${fixture.url}/physicians/jane-doe`);
    expect(result.links).toContain(`${fixture.url}/contact`);
  });

  it('captures external script sources', async () => {
    const rootHost = new URL(fixture.url).host;
    const result = await visitPage(browser, `${fixture.url}/physicians/jane-doe`, rootHost);
    expect(result.scriptSrcs).toContain('https://maps.googleapis.com/maps/api/js?key=test');
  });

  it('returns an error result when the page cannot be reached', async () => {
    const result = await visitPage(browser, 'http://127.0.0.1:9/', '127.0.0.1:9');
    expect(result.status).toBe('error');
    expect(result.error).toBeTruthy();
  }, 20000);
});
