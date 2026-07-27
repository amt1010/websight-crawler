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

## Status

Automated: `npm test` covers url utilities, robots.txt handling, signature
detection, DOM fingerprinting/clustering, and an end-to-end crawl against a
local fixture server. Real-domain crawling (`npm run crawl -- <domain>`) is
manual-only per the Phase 2 design spec — not part of CI.
