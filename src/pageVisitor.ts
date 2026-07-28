import type { Browser, BrowserContext } from 'playwright';

export interface VisitResult {
  url: string;
  status: 'ok' | 'error';
  error?: string;
  html: string;
  screenshot: Buffer;
  links: string[];
  requestUrls: string[];
  scriptSrcs: string[];
}

export async function visitPage(browser: Browser, url: string, rootHost: string): Promise<VisitResult> {
  let context: BrowserContext | undefined;
  const requestUrls: string[] = [];

  try {
    context = await browser.newContext();
    const page = await context.newPage();
    page.on('request', (req) => requestUrls.push(req.url()));

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});

    const html = await page.content();
    const screenshot = await page.screenshot({ fullPage: true });

    const hrefs = await page.$$eval('a[href]', (els) => els.map((el) => (el as HTMLAnchorElement).href));
    const links = hrefs.filter((href) => {
      try {
        return new URL(href).host === rootHost;
      } catch {
        return false;
      }
    });

    const scriptSrcs = await page.$$eval('script[src]', (els) => els.map((el) => (el as HTMLScriptElement).src));

    return { url, status: 'ok', html, screenshot, links, requestUrls, scriptSrcs };
  } catch (err) {
    return {
      url,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
      html: '',
      screenshot: Buffer.alloc(0),
      links: [],
      requestUrls,
      scriptSrcs: [],
    };
  } finally {
    if (context) await context.close();
  }
}
