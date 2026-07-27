# Phase 2 — Real Crawler Engine: Design

Status: approved
Date: 2026-07-27
Repo: websight-crawler (new, separate from the websight frontend repo)

## Context

websight is currently a fully mocked frontend demo: a
single React SPA whose "website X-ray" dashboard is rendered from one
hardcoded object (`BSW` in `src/lib/mockData.js`). The project roadmap
(`ROADMAP.md` in the websight repo) calls for replacing that mock, phase by
phase:

- Phase 0 — ship the demo (done)
- Phase 1 — frontend hardening (done)
- **Phase 2 — real crawler engine (this spec)**
- Phase 3 — data + jobs (Postgres, job queue, object storage)
- Phase 4 — wire the frontend to the real backend
- Phase 5 — production hardening (incl. full rate-limiting/robots.txt compliance)

This spec covers Phase 2 only: producing a real, standalone crawler engine
that can walk a domain and emit structured crawl data (pages, detected
templates, detected third-party integrations) shaped closely enough to what
`BSW` provides that Phase 4 can eventually wire it into the frontend.
**Phase 2 explicitly does not include persistence, a job queue, an API
server, or any frontend wiring** — those are Phase 3 and Phase 4.

## Repo

A new, separate git repo at `C:\websight-crawler` (sibling to `C:\websight`),
git-initialized locally now, pushed to GitHub later once there's something
worth sharing. Kept separate from the frontend repo so the crawler's
server-side dependencies (Playwright, a real HTTP fixture server, etc.) never
touch the Vite frontend's dependency tree, and so the two repos can version
and deploy independently.

Language: **TypeScript**. Unlike the frontend repo (plain JSX by
convention), this repo has real algorithmic logic — DOM clustering, signature
matching, crawl queue state — where types catch mistakes early and document
data shapes for whoever wires Phase 4 later.

## Architecture

```
crawl(domain, options) → CrawlResult (single JSON artifact)

┌─────────────┐    ┌──────────────┐    ┌────────────────┐    ┌──────────────┐
│  Crawl Queue │ →  │ Page Visitor │ →  │   Clustering    │ →  │   Output      │
│ (BFS, same-  │    │ (Playwright, │    │ (URL groups →   │    │ (CrawlResult  │
│  domain,     │    │  DOM +       │    │  DOM structural │    │  JSON file)   │
│  robots.txt) │    │  network     │    │  fingerprint)   │    │              │
└─────────────┘    │  capture)    │    └────────────────┘    └──────────────┘
                    └──────┬───────┘
                           ↓
                    ┌──────────────┐
                    │  Signature    │
                    │  Detection    │
                    │ (static list) │
                    └──────────────┘
```

### Crawl queue

- Sequential BFS traversal of one domain, single Playwright browser context
  — no concurrent workers. A worker pool would crawl faster but adds
  coordination complexity (shared-queue races, per-worker rate limiting) that
  this phase doesn't need; Phase 3 introduces a real job queue, which is the
  natural place to revisit parallelism.
- Same-domain links only (no crawling off-domain).
- Bounded by `maxPages` and `maxDepth` options (sane defaults, overridable via
  CLI flags).
- **Basic politeness now**: fetches and respects `robots.txt` (skips
  disallowed paths) and applies a fixed delay between page visits. This is
  intentionally *not* the full rate-limiting/compliance story — see
  "Deferred to Phase 5" below.

### Page visitor

- For each queued URL, loads the page in Playwright, waits for
  network-idle-ish settling, and captures:
  - The rendered DOM (for clustering).
  - All outgoing network requests (for signature detection).
  - All injected `<script>` tags / src domains (for signature detection).
- Records per-page metadata: URL, path, DOM fingerprint, discovered links,
  detected integrations.

### Clustering (template detection)

Hybrid approach, in two passes:

1. **URL pattern grouping** (coarse pass): group pages by normalized
   path shape (e.g. `/physician/{slug}` vs `/blog/{slug}`), using
   segment-level heuristics (numeric/slug/UUID segments become wildcards).
2. **DOM structural similarity** (refinement pass): within each URL group,
   compute a structural fingerprint per page (normalized tag-tree shape,
   ignoring text content) and split the group if fingerprints diverge
   significantly, or merge pages from *different* URL groups whose
   fingerprints are near-identical.

Output per cluster: an id, representative URL pattern, member page count,
and the shared structural shape — analogous to a `templates[]` entry in
`BSW`, but Phase 2 does not need to match that shape exactly (Phase 4 will
own that mapping).

### Signature detection

Generic, data-driven — **not** hand-picked healthcare vendors:

- A static list of signatures: `{ name, match: domain/script-pattern,
  category }[]` covering common real-world third parties (Google Maps,
  GTM/GA4, Segment, Intercom, common CDNs, etc.).
- Every observed network request and injected script during a page visit is
  matched against this list.
- Anything that doesn't match is bucketed as `unknown third-party` rather
  than dropped — keeps the detector honest about what it doesn't recognize,
  and makes the list easy to extend later (add a row, no code changes).

### Output

- A single CLI command, e.g. `crawl <domain> [--max-pages] [--max-depth]
  [--out <path>]`, that runs the pipeline end-to-end and writes one JSON
  `CrawlResult` artifact to disk (pages, clusters/templates, detected
  integrations, crawl metadata).
- No database, no job queue, no API server, no UI. That JSON file is the
  entire Phase 2 deliverable — Phase 3 decides how it gets persisted, Phase
  4 decides how it reaches the frontend.

## Error handling

- Per-page failures (timeout, 4xx/5xx, navigation error) are recorded on
  that page's record and do not abort the crawl — the queue moves on.
- A domain-level failure (unreachable, robots.txt disallows everything)
  aborts the crawl with a clear error and no partial output file.
- Signature matching and clustering are pure post-processing over already-
  captured data, so they can't fail on network conditions — only on
  malformed captured data, which should be treated as a bug, not a runtime
  condition to swallow.

## Testing

- Automated tests run against a **local static fixture server** started in
  the test suite: a handful of synthetic "page types" (to exercise
  clustering) and fake third-party `<script>` tags / requests (to exercise
  signature detection). Deterministic, fast, no network dependency, no risk
  of hammering a real site from CI.
- Real-domain crawling remains a manual, CLI-only path for local development
  and is not part of the automated test suite.

## Deferred to Phase 5

The roadmap's Phase 5 already lists "crawler rate-limiting and `robots.txt`
compliance." Phase 2 ships a basic version early (respecting robots.txt
disallows, fixed delay between requests) because the crawler will be pointed
at real domains manually during development. Explicitly **not** built in
Phase 2, left as pending Phase 5 work:

- Per-vendor / adaptive rate limiting.
- Configurable crawl-rate policy beyond a fixed delay.
- Monitoring/alerting on crawl politeness violations.

## Out of scope for Phase 2 (confirmed)

- Persistence (Postgres) — Phase 3.
- Job queue / async crawl status — Phase 3.
- Object storage for screenshots/HTML snapshots — Phase 3.
- REST/GraphQL API, frontend wiring, loading/error states in the UI — Phase 4.
- Auth — Phase 4.
- Full rate-limiting/robots.txt compliance, error monitoring — Phase 5.
