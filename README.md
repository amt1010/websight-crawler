# websight-crawler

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

## Commands

    npm install
    npx playwright install chromium
    npm run build       # compile to dist/
    npm run typecheck   # tsc --noEmit
    npm test            # vitest run
    npm run crawl -- <domain> [--max-pages N] [--max-depth N] [--out path]

## Status

Automated: `npm test` covers url utilities, robots.txt handling, signature
detection, DOM fingerprinting/clustering, and an end-to-end crawl against a
local fixture server. Real-domain crawling (`npm run crawl -- <domain>`) is
manual-only per the Phase 2 design spec — not part of CI.
