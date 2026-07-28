import http from 'node:http';
import type { AddressInfo } from 'node:net';

const PAGES: Record<string, string> = {
  '/': `<html><body>
    <header><nav>
      <a href="/physicians/jane-doe">Jane Doe</a>
      <a href="/physicians/john-smith">John Smith</a>
      <a href="/blog/hello-world">Hello World</a>
      <a href="/blog/second-post">Second Post</a>
      <a href="/contact">Contact</a>
      <a href="/private/secret">Secret</a>
    </nav></header>
    <main><h1>Home</h1></main>
  </body></html>`,
  '/physicians/jane-doe': `<html><body><header><nav></nav></header><main><h1>Jane Doe</h1><p>Bio</p></main>
    <script src="https://maps.googleapis.com/maps/api/js?key=test"></script>
  </body></html>`,
  '/physicians/john-smith': `<html><body><header><nav></nav></header><main><h1>John Smith</h1><p>Bio</p></main>
    <script src="https://maps.googleapis.com/maps/api/js?key=test"></script>
  </body></html>`,
  '/blog/hello-world': `<html><body><header><nav></nav></header><article><h1>Hello World</h1></article>
    <script src="https://www.googletagmanager.com/gtm.js?id=GTM-TEST"></script>
  </body></html>`,
  '/blog/second-post': `<html><body><header><nav></nav></header><article><h1>Second Post</h1></article>
    <script src="https://www.googletagmanager.com/gtm.js?id=GTM-TEST"></script>
  </body></html>`,
  '/contact': `<html><body><header><nav></nav></header><section><h1>Contact us</h1></section>
    <script src="https://totally-unknown-vendor.example.net/widget.js"></script>
  </body></html>`,
  '/private/secret': `<html><body><h1>Should never be crawled</h1></body></html>`,
};

const ROBOTS_TXT = 'User-agent: *\nDisallow: /private\n';

export interface FixtureServer {
  url: string;
  close(): Promise<void>;
}

export function startFixtureServer(): Promise<FixtureServer> {
  const server = http.createServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(ROBOTS_TXT);
      return;
    }
    const body = PAGES[req.url ?? ''];
    if (body) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(body);
    } else {
      res.writeHead(404);
      res.end('not found');
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
