# Phase 3 Prerequisite: Screenshot + HTML Capture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `crawl()` capture a full-page screenshot and retain each page's full HTML, without bloating the existing synchronous CLI's JSON output file.

**Architecture:** Extend `visitPage` (Playwright) to grab a screenshot buffer alongside the HTML it already fetches. Thread both fields through `runCrawlQueue` into `PageRecord`. Strip both fields back out when the CLI writes its JSON artifact, since that file has no consumer for multi-megabyte binary/text blobs — only the in-memory `CrawlResult` (consumed directly by `websight-data`, see `docs/superpowers/specs/2026-07-28-phase-3-data-jobs-design.md` in the `websight-data` repo) needs them.

**Tech Stack:** TypeScript, Playwright (already a dependency), Vitest.

## Global Constraints

- Node >=20, ESM (`"type": "module"` in package.json) — matches existing repo config.
- No new dependencies needed; `Buffer` is available via `@types/node` (already a devDependency).
- Existing Phase 2 behavior (per-page failures don't abort the crawl, robots.txt handling, clustering, signature detection) is untouched.
- `npm run typecheck` and `npm test` must pass after every task.

---

### Task 1: Capture a full-page screenshot in `visitPage`

**Files:**
- Modify: `src/pageVisitor.ts`
- Test: `test/pageVisitor.test.ts`

**Interfaces:**
- Produces: `VisitResult` gains `screenshot: Buffer` — PNG bytes of a full-page screenshot on success, `Buffer.alloc(0)` on error. `html` was already part of `VisitResult`'s type but is now guaranteed meaningful (previously computed then thrown away by the caller — this task doesn't change that yet, Task 2 does).

- [ ] **Step 1: Write the failing tests**

Add to `test/pageVisitor.test.ts` (after the existing `'captures external script sources'` test, before `'returns an error result...'`):

```ts
  it('captures a full-page screenshot', async () => {
    const rootHost = new URL(fixture.url).host;
    const result = await visitPage(browser, `${fixture.url}/`, rootHost);
    expect(result.status).toBe('ok');
    expect(Buffer.isBuffer(result.screenshot)).toBe(true);
    expect(result.screenshot.length).toBeGreaterThan(0);
    // PNG magic bytes
    expect(result.screenshot.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
  });
```

And replace the existing `'returns an error result when the page cannot be reached'` test with (adds a screenshot assertion to the existing error case):

```ts
  it('returns an error result when the page cannot be reached', async () => {
    const result = await visitPage(browser, 'http://127.0.0.1:9/', '127.0.0.1:9');
    expect(result.status).toBe('error');
    expect(result.error).toBeTruthy();
    expect(Buffer.isBuffer(result.screenshot)).toBe(true);
    expect(result.screenshot.length).toBe(0);
  }, 20000);
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- pageVisitor`
Expected: FAIL — `result.screenshot` is `undefined`, so `Buffer.isBuffer(result.screenshot)` is `false`.

- [ ] **Step 3: Implement the screenshot capture**

Replace `src/pageVisitor.ts` in full:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- pageVisitor`
Expected: PASS (all tests in the file, including the two new/modified ones).

- [ ] **Step 5: Commit**

```bash
git add src/pageVisitor.ts test/pageVisitor.test.ts
git commit -m "feat: capture full-page screenshot in visitPage"
```

---

### Task 2: Thread `html` and `screenshot` through the crawl queue into `PageRecord`

**Files:**
- Modify: `src/crawlQueue.ts`
- Modify: `src/types.ts`
- Test: `test/crawlQueue.test.ts`

**Interfaces:**
- Consumes: `VisitResult` shape from Task 1 (`screenshot: Buffer`, `html: string`).
- Produces: `PageRecord` gains `html: string` and `screenshot: Buffer`, populated on every page (empty string / empty buffer for error pages, same as the other per-page fields).

- [ ] **Step 1: Write the failing test**

Add to `test/crawlQueue.test.ts`, after the `'crawls same-host links...'` test:

```ts
  it('carries html and screenshot through to PageRecord', async () => {
    const screenshotBuf = Buffer.from('fake-png-bytes');
    const visit = async () => ({
      status: 'ok' as const,
      html: '<html>hi</html>',
      screenshot: screenshotBuf,
      links: [],
      requestUrls: [],
      scriptSrcs: [],
    });
    const pages = await runCrawlQueue(
      'http://example.com/',
      { maxPages: 10, maxDepth: 1, delayMs: 0, rootHost: 'example.com', robots: allowAll },
      visit,
      () => ({})
    );
    expect(pages[0].html).toBe('<html>hi</html>');
    expect(pages[0].screenshot).toBe(screenshotBuf);
  });
```

Also update the existing `fakeVisit` helper at the top of the file so its two return branches stay valid against the widened `VisitFn` type from Step 3 below:

```ts
function fakeVisit(pages: Record<string, { links: string[] }>) {
  return async (url: string) => {
    const page = pages[url];
    if (!page)
      return {
        status: 'error' as const,
        error: 'not found',
        html: '',
        screenshot: Buffer.alloc(0),
        links: [],
        requestUrls: [],
        scriptSrcs: [],
      };
    return {
      status: 'ok' as const,
      html: '<html></html>',
      screenshot: Buffer.alloc(0),
      links: page.links,
      requestUrls: [],
      scriptSrcs: [],
    };
  };
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- crawlQueue`
Expected: FAIL — `pages[0].html` is `undefined` (not `'<html>hi</html>'`), since `runCrawlQueue` doesn't copy `html`/`screenshot` into the pushed `PageRecord` yet.

- [ ] **Step 3: Implement the pass-through**

In `src/types.ts`, update `PageRecord`:

```ts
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
  html: string;
  screenshot: Buffer;
}
```

In `src/crawlQueue.ts`, update the `VisitFn` interface to add `screenshot: Buffer;` (it already declares `html: string;`):

```ts
export interface VisitFn {
  (url: string): Promise<{
    status: 'ok' | 'error';
    error?: string;
    html: string;
    screenshot: Buffer;
    links: string[];
    requestUrls: string[];
    scriptSrcs: string[];
  }>;
}
```

And update the `pages.push({...})` block inside `runCrawlQueue` to carry both fields through:

```ts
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
      html: result.html,
      screenshot: result.screenshot,
    });
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- crawlQueue`
Expected: PASS (all tests in the file).

Then run the full suite and typecheck to confirm nothing else broke:

Run: `npm run typecheck && npm test`
Expected: both PASS.

- [ ] **Step 5: Commit**

```bash
git add src/crawlQueue.ts src/types.ts test/crawlQueue.test.ts
git commit -m "feat: carry html and screenshot through to PageRecord"
```

---

### Task 3: Exclude `html`/`screenshot` from the synchronous CLI's JSON output

**Files:**
- Modify: `src/output.ts`
- Test: `test/output.test.ts`

**Interfaces:**
- Consumes: `CrawlResult` with `PageRecord.html`/`PageRecord.screenshot` from Task 2.
- Produces: `writeCrawlResult` writes JSON identical in shape to before this phase, minus per-page `html` and `screenshot` — those exist only on the in-memory `CrawlResult` for `websight-data`'s worker to read directly.

- [ ] **Step 1: Write the failing test**

Add to `test/output.test.ts`, inside the `describe('writeCrawlResult', ...)` block:

```ts
  it('omits per-page html and screenshot from the written JSON', async () => {
    const result: CrawlResult = {
      domain: 'example.com',
      crawledAt: '2026-07-27T00:00:00.000Z',
      pages: [
        {
          url: 'https://example.com/',
          path: '/',
          depth: 0,
          status: 'ok',
          links: [],
          requestUrls: [],
          scriptSrcs: [],
          domFingerprint: {},
          html: '<html>big page content</html>',
          screenshot: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        },
      ],
      clusters: [],
      integrations: [],
      errors: [],
    };
    await writeCrawlResult(result, TEST_PATH);
    const written = JSON.parse(await readFile(TEST_PATH, 'utf-8'));
    expect(written.pages[0].html).toBeUndefined();
    expect(written.pages[0].screenshot).toBeUndefined();
    expect(written.pages[0].url).toBe('https://example.com/');
    expect(written.pages[0].status).toBe('ok');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- output`
Expected: FAIL — `written.pages[0].html` is `'<html>big page content</html>'`, not `undefined`.

- [ ] **Step 3: Implement the strip**

Replace `src/output.ts` in full:

```ts
import { writeFile } from 'node:fs/promises';
import type { CrawlResult } from './types.js';

export function defaultOutputPath(domain: string): string {
  const safe = domain.replace(/[^a-z0-9.-]/gi, '_');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `./crawl-${safe}-${timestamp}.json`;
}

export async function writeCrawlResult(result: CrawlResult, outPath: string): Promise<void> {
  const forOutput = {
    ...result,
    pages: result.pages.map(({ html, screenshot, ...rest }) => rest),
  };
  await writeFile(outPath, JSON.stringify(forOutput, null, 2), 'utf-8');
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- output`
Expected: PASS (all tests in the file).

- [ ] **Step 5: Commit**

```bash
git add src/output.ts test/output.test.ts
git commit -m "fix: exclude per-page html and screenshot from CLI JSON output"
```

---

### Task 4: Add a package entry point so this repo is consumable as a dependency

`websight-data` (Phase 3's data/queue/storage repo) depends on
`websight-crawler` as a git dependency and does `import { crawl } from
'websight-crawler'` / `import type { CrawlResult, CrawlOptions } from
'websight-crawler'`. Right now `package.json` has no `main`, `types`, or
`exports` field and there's no `src/index.ts` — nothing resolves. This task
fixes that.

**Files:**
- Create: `src/index.ts`
- Modify: `package.json`
- Test: `test/index.test.ts`

**Interfaces:**
- Produces: the package's public surface — `crawl`, `CrawlAbortedError`,
  and the types `CrawlOptions`, `CrawlResult`, `PageRecord`, `Cluster`,
  `DetectedIntegration` — importable as `from 'websight-crawler'` once this
  package is installed as a dependency elsewhere (i.e. from `websight-data`).

- [ ] **Step 1: Write the failing test**

`test/index.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { crawl, CrawlAbortedError } from '../src/index.js';

describe('package entry point', () => {
  it('exports crawl and CrawlAbortedError', () => {
    expect(typeof crawl).toBe('function');
    expect(typeof CrawlAbortedError).toBe('function');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- index`
Expected: FAIL — `src/index.ts` doesn't exist, import error.

- [ ] **Step 3: Create `src/index.ts`**

```ts
export { crawl } from './crawl.js';
export { CrawlAbortedError } from './types.js';
export type { CrawlOptions, CrawlResult, PageRecord, Cluster, DetectedIntegration } from './types.js';
```

- [ ] **Step 4: Update `package.json`**

Add `main`, `types`, `exports`, and `files` fields, and a `prepare` script
so a fresh git-dependency install builds `dist/` automatically (npm runs
`prepare` for git dependencies on install):

```json
{
  "name": "websight-crawler",
  "version": "0.1.0",
  "private": false,
  "type": "module",
  "engines": { "node": ">=20" },
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "default": "./dist/index.js"
    }
  },
  "files": ["dist"],
  "bin": { "websight-crawl": "./dist/cli.js" },
  "scripts": {
    "prepare": "npm run build",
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

Note `"private": false` — a git dependency install works either way, but
`private: true` is misleading now that another repo depends on this one.
Keep every other field (name, engines, dependencies, etc.) exactly as it
already was; only the fields listed above are new or changed.

- [ ] **Step 5: Run tests and build to verify**

Run: `npm test -- index`
Expected: PASS.

Run: `npm run build`
Expected: succeeds, produces `dist/index.js` and `dist/index.d.ts`.

Run: `node --input-type=module -e "import { crawl } from './dist/index.js'; console.log(typeof crawl)"`
Expected: prints `function`.

- [ ] **Step 6: Commit**

```bash
git add src/index.ts package.json
git commit -m "feat: add package entry point for consumption as a dependency"
```

---

### Task 5: Version bump, README update, full verification

**Files:**
- Modify: `package.json`
- Modify: `README.md`

**Interfaces:** None — docs/metadata only, no code interface changes.

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.1.0",
```

to:

```json
  "version": "0.2.0",
```

- [ ] **Step 2: Update the README**

In `README.md`, replace the first paragraph:

```markdown
Standalone crawler engine for WebSight (Phase 2 of the WebSight roadmap).
Walks a domain with Playwright, clusters pages into templates, detects
third-party integrations, and writes one JSON `CrawlResult` file. No
database, job queue, or API server — see the design spec in
`docs/superpowers/specs/2026-07-27-phase-2-crawler-design.md`.
```

with:

```markdown
Standalone crawler engine for WebSight (Phase 2 of the WebSight roadmap).
Walks a domain with Playwright, clusters pages into templates, detects
third-party integrations, and writes one JSON `CrawlResult` file. No
database, job queue, or API server — see the design spec in
`docs/superpowers/specs/2026-07-27-phase-2-crawler-design.md`.

As of v0.2.0, `crawl()`'s in-memory `CrawlResult` also includes a full-page
screenshot and the full HTML for each successfully visited page
(`PageRecord.screenshot` / `PageRecord.html`), for `websight-data`'s Phase 3
worker to upload to object storage. The synchronous CLI's JSON output file
excludes both fields — see
`docs/superpowers/plans/2026-07-28-phase-3-screenshot-capture.md`.
```

- [ ] **Step 3: Run full verification**

Run: `npm run typecheck && npm test && npm run build`
Expected: all three PASS.

- [ ] **Step 4: Commit**

```bash
git add package.json README.md
git commit -m "chore: bump to v0.2.0 for screenshot/html capture"
```

---

## After this plan is executed

This branch (`phase-3-screenshot-capture`) should be opened as a PR against `master` and merged, same as Phase 2's PR. **After merging**, tag the merge commit and push the tag — `websight-data`'s `package.json` git dependency is pinned to this tag:

```bash
git checkout master && git pull origin master
git tag v0.2.0
git push origin v0.2.0
```
