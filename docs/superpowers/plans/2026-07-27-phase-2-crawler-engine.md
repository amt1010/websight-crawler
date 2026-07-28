# Phase 2 Crawler Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone TypeScript CLI crawler that walks a domain with Playwright, clusters pages into templates via URL-pattern + DOM-structural fingerprinting, detects third-party integrations from network requests and script tags, and writes one JSON `CrawlResult` artifact — per `docs/superpowers/specs/2026-07-27-phase-2-crawler-design.md`.

**Architecture:** `crawl(domain, options)` orchestrates: `fetchRobots` → `runCrawlQueue` (BFS, injectable `visit` function) → per-page `visitPage` (Playwright: DOM, links, network requests, script srcs) → `buildClusters` (URL pattern grouping + DOM fingerprint cosine-similarity refinement) → `matchSignatures` (static signature list, unmatched externals bucketed as "unknown third-party") → `writeCrawlResult` (JSON to disk). All logic modules take injected dependencies so unit tests avoid Playwright; only `pageVisitor` and the end-to-end `crawl` test drive a real headless browser against a local fixture HTTP server.

**Tech Stack:** TypeScript 5, Node >=20, Vitest (test runner, matches the frontend repo's convention), Playwright (chromium only), cheerio (DOM parsing for fingerprinting), robots-parser (robots.txt), Node's built-in `util.parseArgs` (no CLI framework dependency).

## Global Constraints

- Repo: `C:\websight\websight-crawler`, fully separate from the frontend (`websight-base`) repo and its dependency tree.
- Language: TypeScript (unlike the plain-JSX frontend repo).
- Phase 2 explicitly excludes: persistence, job queue, API server, frontend wiring, auth, full rate-limiting/monitoring (Phases 3–5).
- Sequential BFS, single Playwright browser context — no worker pool/concurrency.
- Same-domain links only.
- Bounded by `maxPages` and `maxDepth`, sane defaults, overridable via CLI flags.
- Basic politeness: respect `robots.txt` disallows + fixed delay between page visits (full adaptive rate-limiting is deferred to Phase 5).
- Per-page failures are recorded on that page and do not abort the crawl. A domain-level failure (seed unreachable) aborts with a clear error and writes no output file.
- Automated tests run against a local static fixture HTTP server — deterministic, no real network dependency. Real-domain crawling is a manual CLI-only path, not part of the automated suite.
- Single CLI command produces one `CrawlResult` JSON file — no DB, no queue, no API, no UI.
- Branch `phase-2-crawler-engine` is already checked out; work happens there, not on `master`.

---

## File Structure

```
websight-crawler/
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── .gitignore
├── README.md
├── src/
│   ├── types.ts                    # CrawlResult, PageRecord, Cluster, etc.
│   ├── types/robots-parser.d.ts    # ambient module decl (untyped dep)
│   ├── urlUtils.ts                 # isSameHost, normalizeUrl, classifyPathPattern
│   ├── robots.ts                   # fetchRobots, RobotsChecker
│   ├── signatures.data.ts          # static third-party signature list
│   ├── signatures.ts               # matchSignatures
│   ├── clustering/
│   │   ├── domFingerprint.ts       # computeDomFingerprint, fingerprintSimilarity
│   │   └── index.ts                # buildClusters
│   ├── pageVisitor.ts              # visitPage (Playwright)
│   ├── crawlQueue.ts               # runCrawlQueue (BFS)
│   ├── output.ts                   # writeCrawlResult, defaultOutputPath
│   ├── crawl.ts                    # crawl() orchestrator
│   └── cli.ts                      # parseCliArgs, main()
└── test/
    ├── fixtures/
    │   └── server.ts                # local static fixture HTTP server
    ├── urlUtils.test.ts
    ├── robots.test.ts
    ├── signatures.test.ts
    ├── clustering/
    │   ├── domFingerprint.test.ts
    │   └── index.test.ts
    ├── fixtureServer.test.ts
    ├── pageVisitor.test.ts
    ├── crawlQueue.test.ts
    ├── output.test.ts
    ├── crawl.test.ts
    └── cli.test.ts
```

---

### Task 1: Project scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `README.md`

**Interfaces:**
- Produces: npm scripts `build`, `typecheck`, `test`, `crawl`; installed deps (`playwright`, `cheerio`, `robots-parser`, `typescript`, `vitest`, `tsx`, `@types/node`); Playwright chromium browser binary installed locally.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "websight-crawler",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=20" },
  "bin": { "websight-crawl": "./dist/cli.js" },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "crawl": "tsx src/cli.ts"
  },
  "dependencies": {
    "cheerio": "^1.0.0",
    "playwright": "^1.48.0",
    "robots-parser": "^3.0.1"
  },
  "devDependencies": {
    "@types/node": "^22.9.0",
    "typescript": "^5.6.3",
    "tsx": "^4.19.2",
    "vitest": "^2.1.4"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022", "DOM"],
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "sourceMap": true
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
```

- [ ] **Step 4: Create `.gitignore`**

```
node_modules/
dist/
crawl-*.json
test-output.json
```

- [ ] **Step 5: Create `README.md`**

```markdown
# websight-crawler

Standalone crawler engine for WebSight (Phase 2 of the WebSight roadmap).
Walks a domain with Playwright, clusters pages into templates, detects
third-party integrations, and writes one JSON `CrawlResult` file. No
database, job queue, or API server — see the design spec in
`docs/superpowers/specs/2026-07-27-phase-2-crawler-design.md`.

## Commands

    npm install
    npx playwright install chromium
    npm run build       # compile to dist/
    npm run typecheck   # tsc --noEmit
    npm test            # vitest run
    npm run crawl -- <domain> [--max-pages N] [--max-depth N] [--out path]
```

- [ ] **Step 6: Install dependencies**

Run: `npm install`
Expected: completes with no errors, `node_modules/` populated.

- [ ] **Step 7: Install Playwright's chromium browser**

Run: `npx playwright install chromium`
Expected: downloads and installs the chromium binary successfully.

- [ ] **Step 8: Verify tooling is wired up**

Run: `npx tsc --version` and `npx vitest --version`
Expected: both print version numbers with no errors.

- [ ] **Step 9: Commit**

```bash
git add package.json tsconfig.json vitest.config.ts .gitignore README.md package-lock.json
git commit -m "chore: scaffold TypeScript crawler project"
```

---

### Task 2: Core types

**Files:**
- Create: `src/types.ts`

**Interfaces:**
- Produces: `CrawlOptions`, `PageRecord`, `DetectedIntegration`, `Cluster`, `CrawlResult`, `CrawlAbortedError`

- [ ] **Step 1: Write `src/types.ts`**

```ts
export interface CrawlOptions {
  maxPages: number;
  maxDepth: number;
  delayMs: number;
}

export interface PageRecord {
  url: string;
  path: string;
  depth: number;
  status: 'ok' | 'error';
  error?: string;
  links: string[];
  requestUrls: string[];
  scriptSrcs: string[];
  domFingerprint: Record<string, number>;
}

export interface DetectedIntegration {
  name: string;
  category: string;
  matchedUrls: string[];
}

export interface Cluster {
  id: string;
  urlPattern: string;
  pageUrls: string[];
  representativeFingerprint: Record<string, number>;
}

export interface CrawlResult {
  domain: string;
  crawledAt: string;
  pages: PageRecord[];
  clusters: Cluster[];
  integrations: DetectedIntegration[];
  errors: { url: string; error: string }[];
}

export class CrawlAbortedError extends Error {}
```

- [ ] **Step 2: Verify it typechecks**

Run: `npm run typecheck`
Expected: passes with no errors.

- [ ] **Step 3: Commit**

```bash
git add src/types.ts
git commit -m "feat: add core crawl result types"
```

---

### Task 3: URL utilities

**Files:**
- Create: `src/urlUtils.ts`
- Test: `test/urlUtils.test.ts`

**Interfaces:**
- Produces: `isSameHost(url: string, rootHost: string): boolean`, `normalizeUrl(url: string): string`, `classifyPathPattern(pathname: string): string`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/urlUtils.test.ts`
Expected: FAIL — `src/urlUtils.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_RE = /^\d+$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)+$/i;

export function isSameHost(url: string, rootHost: string): boolean {
  try {
    return new URL(url).host === rootHost;
  } catch {
    return false;
  }
}

export function normalizeUrl(url: string): string {
  const u = new URL(url);
  u.hash = '';
  if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
    u.pathname = u.pathname.slice(0, -1);
  }
  return u.toString();
}

export function classifyPathPattern(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  const classified = segments.map((seg) => {
    if (UUID_RE.test(seg)) return '{uuid}';
    if (NUMERIC_RE.test(seg)) return '{n}';
    if (SLUG_RE.test(seg) || seg.length > 20) return '{slug}';
    return seg;
  });
  return '/' + classified.join('/');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/urlUtils.test.ts`
Expected: PASS (all 9 assertions).

- [ ] **Step 5: Commit**

```bash
git add src/urlUtils.ts test/urlUtils.test.ts
git commit -m "feat: add url normalization and path pattern classification"
```

---

### Task 4: robots.txt checker

**Files:**
- Create: `src/robots.ts`, `src/types/robots-parser.d.ts`
- Test: `test/robots.test.ts`

**Interfaces:**
- Produces: `RobotsChecker` (`{ isAllowed(url: string): boolean }`), `fetchRobots(rootUrl: string): Promise<RobotsChecker>`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/robots.test.ts`
Expected: FAIL — `src/robots.ts` does not exist.

- [ ] **Step 3: Write the ambient module declaration**

```ts
declare module 'robots-parser' {
  interface Robots {
    isAllowed(url: string, ua?: string): boolean | undefined;
  }
  function robotsParser(url: string, contents: string): Robots;
  export default robotsParser;
}
```

- [ ] **Step 4: Write `src/robots.ts`**

```ts
import robotsParser from 'robots-parser';

export interface RobotsChecker {
  isAllowed(url: string): boolean;
}

const USER_AGENT = 'WebSightCrawler';

export async function fetchRobots(rootUrl: string): Promise<RobotsChecker> {
  const robotsUrl = new URL('/robots.txt', rootUrl).toString();
  let body = '';
  try {
    const res = await fetch(robotsUrl);
    if (res.ok) {
      body = await res.text();
    }
  } catch {
    body = '';
  }
  const parser = robotsParser(robotsUrl, body);
  return {
    isAllowed(url: string): boolean {
      return parser.isAllowed(url, USER_AGENT) !== false;
    },
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/robots.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/robots.ts src/types/robots-parser.d.ts test/robots.test.ts
git commit -m "feat: add robots.txt fetching and allow/disallow checks"
```

---

### Task 5: Signature detection

**Files:**
- Create: `src/signatures.data.ts`, `src/signatures.ts`
- Test: `test/signatures.test.ts`

**Interfaces:**
- Consumes: `DetectedIntegration` (`src/types.ts`)
- Produces: `SIGNATURES: Signature[]`, `matchSignatures(urls: string[], ownHost: string): DetectedIntegration[]`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { matchSignatures } from '../src/signatures';

describe('matchSignatures', () => {
  it('detects known signatures', () => {
    const result = matchSignatures(
      [
        'https://maps.googleapis.com/maps/api/js?key=abc',
        'https://www.googletagmanager.com/gtm.js?id=GTM-X',
      ],
      'example.com'
    );
    expect(result.find((r) => r.name === 'Google Maps')).toBeTruthy();
    expect(result.find((r) => r.name === 'Google Tag Manager')).toBeTruthy();
  });

  it('buckets unmatched external domains as unknown third-party', () => {
    const result = matchSignatures(['https://totally-unknown-vendor.example.net/widget.js'], 'example.com');
    const unknown = result.find((r) => r.name === 'unknown third-party');
    expect(unknown?.matchedUrls).toContain('totally-unknown-vendor.example.net');
  });

  it('ignores same-host urls', () => {
    const result = matchSignatures(['https://example.com/app.js'], 'example.com');
    expect(result).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/signatures.test.ts`
Expected: FAIL — `src/signatures.ts` does not exist.

- [ ] **Step 3: Write `src/signatures.data.ts`**

```ts
export interface Signature {
  name: string;
  category: string;
  match: RegExp;
}

export const SIGNATURES: Signature[] = [
  { name: 'Google Maps', category: 'maps', match: /maps\.googleapis\.com|maps\.gstatic\.com/ },
  { name: 'Google Tag Manager', category: 'analytics', match: /googletagmanager\.com/ },
  { name: 'Google Analytics', category: 'analytics', match: /google-analytics\.com|analytics\.google\.com/ },
  { name: 'Segment', category: 'analytics', match: /cdn\.segment\.com/ },
  { name: 'Intercom', category: 'chat', match: /widget\.intercom\.io|intercom\.io/ },
  { name: 'Cloudflare CDN', category: 'cdn', match: /cdnjs\.cloudflare\.com/ },
  { name: 'jsDelivr CDN', category: 'cdn', match: /cdn\.jsdelivr\.net/ },
];
```

- [ ] **Step 4: Write `src/signatures.ts`**

```ts
import { SIGNATURES } from './signatures.data.js';
import type { DetectedIntegration } from './types.js';

export function matchSignatures(urls: string[], ownHost: string): DetectedIntegration[] {
  const byName = new Map<string, DetectedIntegration>();
  const unknownDomains = new Set<string>();

  for (const url of urls) {
    let host: string;
    try {
      host = new URL(url).host;
    } catch {
      continue;
    }
    if (host === ownHost) continue;

    const signature = SIGNATURES.find((s) => s.match.test(url));
    if (signature) {
      const existing = byName.get(signature.name);
      if (existing) {
        if (!existing.matchedUrls.includes(url)) existing.matchedUrls.push(url);
      } else {
        byName.set(signature.name, { name: signature.name, category: signature.category, matchedUrls: [url] });
      }
    } else {
      unknownDomains.add(host);
    }
  }

  const result = Array.from(byName.values());
  if (unknownDomains.size > 0) {
    result.push({ name: 'unknown third-party', category: 'unknown', matchedUrls: Array.from(unknownDomains) });
  }
  return result;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run test/signatures.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/signatures.data.ts src/signatures.ts test/signatures.test.ts
git commit -m "feat: add third-party signature detection"
```

---

### Task 6: DOM structural fingerprint

**Files:**
- Create: `src/clustering/domFingerprint.ts`
- Test: `test/clustering/domFingerprint.test.ts`

**Interfaces:**
- Produces: `computeDomFingerprint(html: string): Record<string, number>`, `fingerprintSimilarity(a: Record<string, number>, b: Record<string, number>): number`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { computeDomFingerprint, fingerprintSimilarity } from '../../src/clustering/domFingerprint';

const PAGE_A = '<html><body><header><nav></nav></header><main><section></section><section></section></main></body></html>';
const PAGE_B = '<html><body><header><nav></nav></header><main><section></section><section></section></main></body></html>';
const PAGE_C = '<html><body><header></header><article></article></body></html>';

describe('computeDomFingerprint', () => {
  it('produces identical fingerprints for structurally identical pages', () => {
    expect(computeDomFingerprint(PAGE_A)).toEqual(computeDomFingerprint(PAGE_B));
  });

  it('ignores text content', () => {
    const withText = '<html><body><header>Some Company</header></body></html>';
    const withoutText = '<html><body><header></header></body></html>';
    expect(computeDomFingerprint(withText)).toEqual(computeDomFingerprint(withoutText));
  });
});

describe('fingerprintSimilarity', () => {
  it('scores identical fingerprints as 1', () => {
    const fp = computeDomFingerprint(PAGE_A);
    expect(fingerprintSimilarity(fp, fp)).toBeCloseTo(1);
  });

  it('scores structurally different pages below 0.5', () => {
    const fpA = computeDomFingerprint(PAGE_A);
    const fpC = computeDomFingerprint(PAGE_C);
    expect(fingerprintSimilarity(fpA, fpC)).toBeLessThan(0.5);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/clustering/domFingerprint.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Write the implementation**

```ts
import * as cheerio from 'cheerio';

export function computeDomFingerprint(html: string): Record<string, number> {
  const $ = cheerio.load(html);
  const counts: Record<string, number> = {};

  function walk(el: any, path: string) {
    const tag = el.tagName ?? el.name;
    if (!tag) return;
    const nextPath = `${path}>${tag}`;
    counts[nextPath] = (counts[nextPath] ?? 0) + 1;
    for (const child of $(el).children().toArray()) {
      walk(child, nextPath);
    }
  }

  const bodyEl = $('body').get(0);
  if (bodyEl) walk(bodyEl, '');
  return counts;
}

export function fingerprintSimilarity(a: Record<string, number>, b: Record<string, number>): number {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const key of keys) {
    const va = a[key] ?? 0;
    const vb = b[key] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/clustering/domFingerprint.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/clustering/domFingerprint.ts test/clustering/domFingerprint.test.ts
git commit -m "feat: add DOM structural fingerprinting and cosine similarity"
```

---

### Task 7: Clustering (template detection)

**Files:**
- Create: `src/clustering/index.ts`
- Test: `test/clustering/index.test.ts`

**Interfaces:**
- Consumes: `PageRecord`, `Cluster` (`src/types.ts`); `classifyPathPattern` (`src/urlUtils.ts`); `fingerprintSimilarity` (`src/clustering/domFingerprint.ts`); `computeDomFingerprint` (test only, to build fixtures)
- Produces: `buildClusters(pages: PageRecord[]): Cluster[]`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { buildClusters } from '../../src/clustering';
import type { PageRecord } from '../../src/types';
import { computeDomFingerprint } from '../../src/clustering/domFingerprint';

function page(url: string, html: string): PageRecord {
  return {
    url,
    path: new URL(url).pathname,
    depth: 1,
    status: 'ok',
    links: [],
    requestUrls: [],
    scriptSrcs: [],
    domFingerprint: computeDomFingerprint(html),
  };
}

const TEMPLATE_A = '<html><body><header></header><main><h1></h1><p></p></main></body></html>';
const TEMPLATE_B = '<html><body><header></header><article></article></body></html>';

describe('buildClusters', () => {
  it('groups structurally identical pages under the same url pattern', () => {
    const pages = [
      page('http://example.com/physicians/jane-doe', TEMPLATE_A),
      page('http://example.com/physicians/john-smith', TEMPLATE_A),
      page('http://example.com/blog/hello-world', TEMPLATE_B),
    ];
    const clusters = buildClusters(pages);
    expect(clusters).toHaveLength(2);
    const physicianCluster = clusters.find((c) => c.urlPattern === '/physicians/{slug}');
    expect(physicianCluster?.pageUrls).toHaveLength(2);
  });

  it('merges near-identical fingerprints across different url patterns', () => {
    const pages = [
      page('http://example.com/physicians/jane-doe', TEMPLATE_A),
      page('http://example.com/staff/mary-jones', TEMPLATE_A),
    ];
    const clusters = buildClusters(pages);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].pageUrls).toHaveLength(2);
  });

  it('excludes failed pages from clustering', () => {
    const pages: PageRecord[] = [
      {
        url: 'http://example.com/broken',
        path: '/broken',
        depth: 1,
        status: 'error',
        error: 'timeout',
        links: [],
        requestUrls: [],
        scriptSrcs: [],
        domFingerprint: {},
      },
    ];
    expect(buildClusters(pages)).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/clustering/index.test.ts`
Expected: FAIL — `src/clustering/index.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
import type { PageRecord, Cluster } from '../types.js';
import { classifyPathPattern } from '../urlUtils.js';
import { fingerprintSimilarity } from './domFingerprint.js';

const SAME_GROUP_THRESHOLD = 0.85;
const CROSS_GROUP_MERGE_THRESHOLD = 0.95;

export function buildClusters(pages: PageRecord[]): Cluster[] {
  const okPages = pages.filter((p) => p.status === 'ok');

  const urlGroups = new Map<string, PageRecord[]>();
  for (const page of okPages) {
    const pattern = classifyPathPattern(new URL(page.url).pathname);
    const group = urlGroups.get(pattern) ?? [];
    group.push(page);
    urlGroups.set(pattern, group);
  }

  const clusters: Cluster[] = [];
  let nextId = 1;

  for (const [pattern, groupPages] of urlGroups) {
    for (const page of groupPages) {
      const match = clusters.find(
        (c) =>
          c.urlPattern === pattern &&
          fingerprintSimilarity(c.representativeFingerprint, page.domFingerprint) >= SAME_GROUP_THRESHOLD
      );
      if (match) {
        match.pageUrls.push(page.url);
      } else {
        clusters.push({
          id: `cluster-${nextId++}`,
          urlPattern: pattern,
          pageUrls: [page.url],
          representativeFingerprint: page.domFingerprint,
        });
      }
    }
  }

  const merged: Cluster[] = [];
  for (const cluster of clusters) {
    const target = merged.find(
      (m) => fingerprintSimilarity(m.representativeFingerprint, cluster.representativeFingerprint) >= CROSS_GROUP_MERGE_THRESHOLD
    );
    if (target) {
      target.pageUrls.push(...cluster.pageUrls);
    } else {
      merged.push(cluster);
    }
  }

  return merged;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/clustering/index.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/clustering/index.ts test/clustering/index.test.ts
git commit -m "feat: add url-pattern + dom-fingerprint page clustering"
```

---

### Task 8: Fixture HTTP server for tests

**Files:**
- Create: `test/fixtures/server.ts`
- Test: `test/fixtureServer.test.ts`

**Interfaces:**
- Produces: `FixtureServer` (`{ url: string; close(): Promise<void> }`), `startFixtureServer(): Promise<FixtureServer>`

- [ ] **Step 1: Write `test/fixtures/server.ts`**

```ts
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
```

- [ ] **Step 2: Write `test/fixtureServer.test.ts`**

```ts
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
```

- [ ] **Step 3: Run test to verify it passes**

Run: `npx vitest run test/fixtureServer.test.ts`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add test/fixtures/server.ts test/fixtureServer.test.ts
git commit -m "test: add local static fixture http server for crawler tests"
```

---

### Task 9: Page visitor (Playwright)

**Files:**
- Create: `src/pageVisitor.ts`
- Test: `test/pageVisitor.test.ts`

**Interfaces:**
- Consumes: `startFixtureServer`/`FixtureServer` (`test/fixtures/server.ts`, test only)
- Produces: `VisitResult`, `visitPage(browser: Browser, url: string, rootHost: string): Promise<VisitResult>`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/pageVisitor.test.ts`
Expected: FAIL — `src/pageVisitor.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
import type { Browser } from 'playwright';

export interface VisitResult {
  url: string;
  status: 'ok' | 'error';
  error?: string;
  html: string;
  links: string[];
  requestUrls: string[];
  scriptSrcs: string[];
}

export async function visitPage(browser: Browser, url: string, rootHost: string): Promise<VisitResult> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requestUrls: string[] = [];
  page.on('request', (req) => requestUrls.push(req.url()));

  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});

    const html = await page.content();

    const hrefs = await page.$$eval('a[href]', (els) => els.map((el) => (el as HTMLAnchorElement).href));
    const links = hrefs.filter((href) => {
      try {
        return new URL(href).host === rootHost;
      } catch {
        return false;
      }
    });

    const scriptSrcs = await page.$$eval('script[src]', (els) => els.map((el) => (el as HTMLScriptElement).src));

    return { url, status: 'ok', html, links, requestUrls, scriptSrcs };
  } catch (err) {
    return {
      url,
      status: 'error',
      error: err instanceof Error ? err.message : String(err),
      html: '',
      links: [],
      requestUrls,
      scriptSrcs: [],
    };
  } finally {
    await context.close();
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/pageVisitor.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pageVisitor.ts test/pageVisitor.test.ts
git commit -m "feat: add Playwright page visitor capturing links, requests, scripts"
```

---

### Task 10: Crawl queue (BFS)

**Files:**
- Create: `src/crawlQueue.ts`
- Test: `test/crawlQueue.test.ts`

**Interfaces:**
- Consumes: `PageRecord`, `CrawlAbortedError` (`src/types.ts`); `RobotsChecker` (`src/robots.ts`); `isSameHost`, `normalizeUrl` (`src/urlUtils.ts`)
- Produces: `VisitFn`, `CrawlQueueOptions`, `runCrawlQueue(seedUrl: string, options: CrawlQueueOptions, visit: VisitFn, computeFingerprint: (html: string) => Record<string, number>): Promise<PageRecord[]>`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { runCrawlQueue } from '../src/crawlQueue';
import { CrawlAbortedError } from '../src/types';

const allowAll = { isAllowed: () => true };

function fakeVisit(pages: Record<string, { links: string[] }>) {
  return async (url: string) => {
    const page = pages[url];
    if (!page) return { status: 'error' as const, error: 'not found', html: '', links: [], requestUrls: [], scriptSrcs: [] };
    return { status: 'ok' as const, html: '<html></html>', links: page.links, requestUrls: [], scriptSrcs: [] };
  };
}

describe('runCrawlQueue', () => {
  it('crawls same-host links breadth-first up to maxDepth', async () => {
    const site = {
      'http://example.com/': { links: ['http://example.com/a', 'http://example.com/b'] },
      'http://example.com/a': { links: ['http://example.com/a/deep'] },
      'http://example.com/b': { links: [] },
      'http://example.com/a/deep': { links: [] },
    };
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 10, maxDepth: 1, delayMs: 0, rootHost: 'example.com', robots: allowAll },
      fakeVisit(site),
      () => ({})
    );
    const urls = pages.map((p) => p.url);
    expect(urls).toContain('http://example.com/a');
    expect(urls).toContain('http://example.com/b');
    expect(urls).not.toContain('http://example.com/a/deep');
  });

  it('stops at maxPages', async () => {
    const site = {
      'http://example.com/': { links: ['http://example.com/a', 'http://example.com/b', 'http://example.com/c'] },
      'http://example.com/a': { links: [] },
      'http://example.com/b': { links: [] },
      'http://example.com/c': { links: [] },
    };
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 2, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots: allowAll },
      fakeVisit(site),
      () => ({})
    );
    expect(pages).toHaveLength(2);
  });

  it('skips urls disallowed by robots.txt', async () => {
    const site = {
      'http://example.com/': { links: ['http://example.com/private', 'http://example.com/public'] },
      'http://example.com/private': { links: [] },
      'http://example.com/public': { links: [] },
    };
    const robots = { isAllowed: (url: string) => !url.includes('/private') };
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 10, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots },
      fakeVisit(site),
      () => ({})
    );
    expect(pages.map((p) => p.url)).not.toContain('http://example.com/private');
  });

  it('aborts with CrawlAbortedError when the seed page fails', async () => {
    await expect(
      runCrawlQueue(
        'http://example.com/',
        { maxPages: 10, maxDepth: 5, delayMs: 0, rootHost: 'example.com', robots: allowAll },
        fakeVisit({}),
        () => ({})
      )
    ).rejects.toThrow(CrawlAbortedError);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/crawlQueue.test.ts`
Expected: FAIL — `src/crawlQueue.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
import type { PageRecord } from './types.js';
import { CrawlAbortedError } from './types.js';
import type { RobotsChecker } from './robots.js';
import { isSameHost, normalizeUrl } from './urlUtils.js';

export interface VisitFn {
  (url: string): Promise<{
    status: 'ok' | 'error';
    error?: string;
    html: string;
    links: string[];
    requestUrls: string[];
    scriptSrcs: string[];
  }>;
}

export interface CrawlQueueOptions {
  maxPages: number;
  maxDepth: number;
  delayMs: number;
  rootHost: string;
  robots: RobotsChecker;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runCrawlQueue(
  seedUrl: string,
  options: CrawlQueueOptions,
  visit: VisitFn,
  computeFingerprint: (html: string) => Record<string, number>
): Promise<PageRecord[]> {
  const seed = normalizeUrl(seedUrl);
  const visited = new Set<string>();
  const queue: { url: string; depth: number }[] = [{ url: seed, depth: 0 }];
  const pages: PageRecord[] = [];
  let isFirst = true;

  while (queue.length > 0 && pages.length < options.maxPages) {
    const next = queue.shift()!;
    if (visited.has(next.url)) continue;
    if (next.depth > options.maxDepth) continue;
    if (!options.robots.isAllowed(next.url)) continue;

    visited.add(next.url);

    if (!isFirst) await sleep(options.delayMs);
    isFirst = false;

    const result = await visit(next.url);

    if (result.status === 'error' && next.url === seed) {
      throw new CrawlAbortedError(`Seed page ${seed} could not be crawled: ${result.error}`);
    }

    pages.push({
      url: next.url,
      path: new URL(next.url).pathname,
      depth: next.depth,
      status: result.status,
      error: result.error,
      links: result.links,
      requestUrls: result.requestUrls,
      scriptSrcs: result.scriptSrcs,
      domFingerprint: result.status === 'ok' ? computeFingerprint(result.html) : {},
    });

    if (result.status === 'ok') {
      for (const link of result.links) {
        const normalized = normalizeUrl(link);
        if (!visited.has(normalized) && isSameHost(normalized, options.rootHost)) {
          queue.push({ url: normalized, depth: next.depth + 1 });
        }
      }
    }
  }

  return pages;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/crawlQueue.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/crawlQueue.ts test/crawlQueue.test.ts
git commit -m "feat: add BFS crawl queue with maxPages/maxDepth/robots bounds"
```

---

### Task 11: Output writer

**Files:**
- Create: `src/output.ts`
- Test: `test/output.test.ts`

**Interfaces:**
- Consumes: `CrawlResult` (`src/types.ts`)
- Produces: `defaultOutputPath(domain: string): string`, `writeCrawlResult(result: CrawlResult, outPath: string): Promise<void>`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/output.test.ts`
Expected: FAIL — `src/output.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
import { writeFile } from 'node:fs/promises';
import type { CrawlResult } from './types.js';

export function defaultOutputPath(domain: string): string {
  const safe = domain.replace(/[^a-z0-9.-]/gi, '_');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `./crawl-${safe}-${timestamp}.json`;
}

export async function writeCrawlResult(result: CrawlResult, outPath: string): Promise<void> {
  await writeFile(outPath, JSON.stringify(result, null, 2), 'utf-8');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/output.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/output.ts test/output.test.ts
git commit -m "feat: add crawl result JSON output writer"
```

---

### Task 12: Crawl orchestrator

**Files:**
- Create: `src/crawl.ts`
- Test: `test/crawl.test.ts`

**Interfaces:**
- Consumes: `fetchRobots` (`src/robots.ts`); `runCrawlQueue` (`src/crawlQueue.ts`); `visitPage` (`src/pageVisitor.ts`); `computeDomFingerprint` (`src/clustering/domFingerprint.ts`); `buildClusters` (`src/clustering/index.ts`); `matchSignatures` (`src/signatures.ts`); `CrawlOptions`, `CrawlResult`, `CrawlAbortedError` (`src/types.ts`); `startFixtureServer` (test only)
- Produces: `crawl(domain: string, options?: Partial<CrawlOptions>): Promise<CrawlResult>`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startFixtureServer, type FixtureServer } from './fixtures/server';
import { crawl } from '../src/crawl';
import { CrawlAbortedError } from '../src/types';

let fixture: FixtureServer;

beforeAll(async () => {
  fixture = await startFixtureServer();
}, 30000);

afterAll(async () => {
  await fixture.close();
});

describe('crawl (end-to-end against fixture server)', () => {
  it('crawls the fixture site and produces a full CrawlResult', async () => {
    const result = await crawl(fixture.url, { maxPages: 20, maxDepth: 3, delayMs: 0 });

    expect(result.pages.length).toBeGreaterThanOrEqual(5);
    expect(result.pages.some((p) => p.url === `${fixture.url}/private/secret`)).toBe(false);

    const physicianCluster = result.clusters.find((c) => c.urlPattern === '/physicians/{slug}');
    expect(physicianCluster?.pageUrls).toHaveLength(2);

    expect(result.integrations.some((i) => i.name === 'Google Maps')).toBe(true);
    expect(result.integrations.some((i) => i.name === 'Google Tag Manager')).toBe(true);
    expect(result.integrations.some((i) => i.name === 'unknown third-party')).toBe(true);
  }, 30000);

  it('aborts when the seed domain is unreachable', async () => {
    await expect(crawl('http://127.0.0.1:9')).rejects.toThrow(CrawlAbortedError);
  }, 15000);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/crawl.test.ts`
Expected: FAIL — `src/crawl.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
import { chromium } from 'playwright';
import type { CrawlOptions, CrawlResult } from './types.js';
import { fetchRobots } from './robots.js';
import { runCrawlQueue } from './crawlQueue.js';
import { visitPage } from './pageVisitor.js';
import { computeDomFingerprint } from './clustering/domFingerprint.js';
import { buildClusters } from './clustering/index.js';
import { matchSignatures } from './signatures.js';

const DEFAULT_OPTIONS: CrawlOptions = {
  maxPages: 50,
  maxDepth: 3,
  delayMs: 250,
};

export async function crawl(domain: string, options: Partial<CrawlOptions> = {}): Promise<CrawlResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const seedUrl = domain.startsWith('http') ? domain : `https://${domain}`;
  const rootHost = new URL(seedUrl).host;

  const robots = await fetchRobots(seedUrl);
  const browser = await chromium.launch();

  try {
    const pages = await runCrawlQueue(
      seedUrl,
      { maxPages: opts.maxPages, maxDepth: opts.maxDepth, delayMs: opts.delayMs, rootHost, robots },
      (url) => visitPage(browser, url, rootHost),
      computeDomFingerprint
    );

    const clusters = buildClusters(pages);
    const allUrls = pages.flatMap((p) => [...p.requestUrls, ...p.scriptSrcs]);
    const integrations = matchSignatures(allUrls, rootHost);
    const errors = pages
      .filter((p) => p.status === 'error')
      .map((p) => ({ url: p.url, error: p.error ?? 'unknown error' }));

    return {
      domain: rootHost,
      crawledAt: new Date().toISOString(),
      pages,
      clusters,
      integrations,
      errors,
    };
  } finally {
    await browser.close();
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/crawl.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/crawl.ts test/crawl.test.ts
git commit -m "feat: wire up crawl() orchestrator end-to-end"
```

---

### Task 13: CLI

**Files:**
- Create: `src/cli.ts`
- Test: `test/cli.test.ts`

**Interfaces:**
- Consumes: `crawl` (`src/crawl.ts`); `writeCrawlResult`, `defaultOutputPath` (`src/output.ts`); `CrawlAbortedError`, `CrawlOptions` (`src/types.ts`)
- Produces: `ParsedCliArgs`, `parseCliArgs(argv: string[]): ParsedCliArgs`, `main()`

- [ ] **Step 1: Write the failing test**

```ts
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/cli.test.ts`
Expected: FAIL — `src/cli.ts` does not exist.

- [ ] **Step 3: Write the implementation**

```ts
#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { crawl } from './crawl.js';
import { writeCrawlResult, defaultOutputPath } from './output.js';
import { CrawlAbortedError } from './types.js';
import type { CrawlOptions } from './types.js';

export interface ParsedCliArgs {
  domain: string;
  options: Partial<CrawlOptions>;
  outPath?: string;
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'max-pages': { type: 'string' },
      'max-depth': { type: 'string' },
      out: { type: 'string' },
    },
  });

  const domain = positionals[0];
  if (!domain) {
    throw new Error('Usage: crawl <domain> [--max-pages N] [--max-depth N] [--out path]');
  }

  return {
    domain,
    options: {
      ...(values['max-pages'] ? { maxPages: Number(values['max-pages']) } : {}),
      ...(values['max-depth'] ? { maxDepth: Number(values['max-depth']) } : {}),
    },
    outPath: values.out,
  };
}

async function main() {
  let parsed: ParsedCliArgs;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
    return;
  }

  try {
    const result = await crawl(parsed.domain, parsed.options);
    const outPath = parsed.outPath ?? defaultOutputPath(result.domain);
    await writeCrawlResult(result, outPath);
    console.log(
      `Crawl complete: ${result.pages.length} pages, ${result.clusters.length} clusters, ${result.integrations.length} integrations.`
    );
    console.log(`Written to ${outPath}`);
  } catch (err) {
    if (err instanceof CrawlAbortedError) {
      console.error(`Crawl aborted: ${err.message}`);
    } else {
      console.error(`Crawl failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/cli.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/cli.ts test/cli.test.ts
git commit -m "feat: add crawl CLI entry point"
```

---

### Task 14: Full suite, build, and manual end-to-end verification

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Run the full automated test suite**

Run: `npm test`
Expected: all test files pass (urlUtils, robots, signatures, clustering/domFingerprint, clustering/index, fixtureServer, pageVisitor, crawlQueue, output, crawl, cli).

- [ ] **Step 2: Run the production build**

Run: `npm run build`
Expected: compiles cleanly to `dist/`, no type errors.

- [ ] **Step 3: Manually crawl a small real site to confirm end-to-end wiring**

Run: `npm run crawl -- example.com --max-pages 5 --max-depth 1`
Expected: prints a summary line and writes a `crawl-example.com-*.json` file; open it and confirm it has non-empty `pages`, and `clusters`/`integrations` arrays (may be empty depending on the site, but must be present and well-formed).

- [ ] **Step 4: Update `README.md` with a real usage example and note the manual-verification step**

Add a "Verified" note under Commands in `README.md`:

```markdown
## Status

Automated: `npm test` covers url utilities, robots.txt handling, signature
detection, DOM fingerprinting/clustering, and an end-to-end crawl against a
local fixture server. Real-domain crawling (`npm run crawl -- <domain>`) is
manual-only per the Phase 2 design spec — not part of CI.
```

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: note verified end-to-end crawl and test coverage"
```

---

## Self-Review Notes

- **Spec coverage:** BFS single-context crawl (Task 10), same-domain only (Task 3 `isSameHost` + Task 10), maxPages/maxDepth bounds + CLI overrides (Tasks 10, 13), robots.txt + fixed delay (Tasks 4, 10), page visitor capturing DOM/network/scripts (Task 9), two-pass clustering (Tasks 6, 7), data-driven signature detection with "unknown third-party" bucket (Task 5), single JSON CLI output with no DB/queue/API (Tasks 11, 13), per-page vs domain-level error handling (Task 10 `CrawlAbortedError`), fixture-server-based deterministic tests (Task 8) — all covered.
- **Placeholder scan:** no TBD/"add error handling"/"similar to Task N" placeholders; every step has full code.
- **Type consistency:** `PageRecord`, `Cluster`, `DetectedIntegration`, `CrawlResult`, `CrawlOptions`, `CrawlAbortedError` (Task 2) are consumed with matching field names throughout Tasks 5–13; `VisitResult`/`VisitFn` shape (Task 9) matches what `crawlQueue.ts` (Task 10) and `crawl.ts` (Task 12) expect.
