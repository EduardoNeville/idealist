# idealist — hosted server brief

Brief v1, 2026-12-15. Hosted server `idealist` in the shared `openoid-servers` image, registered at `https://gateway.openoid.eduardoneville.com` as provider `idealist` (keyless).

## Identity

- provider id: `idealist`
- directory: `~/projects/openoid-servers/idealist`
- display name: Idealist
- replaces: the paid `idealist` catalog listing (9 endpoints, $0.01/call, x402)
- category: `jobs`

## Agent metadata

- keywords: nonprofit jobs, nonprofit job search, volunteer opportunities, internships, social impact jobs, charity jobs, ngo jobs, volunteer work, nonprofit organizations, organization search, job search, social good jobs
- aliases: idealist, nonprofit careers, volunteering, social good jobs, charity careers, social impact careers
- not_for: no application submission, accounts or saved searches; no events search endpoint (events appear only inside organization listings); detail endpoints need the 32-hex id (objectID) returned by a search endpoint; page 0..49 only; `B_CORP`/`SOCIAL_ENTERPRISE` organization filters validate but return an empty list; organization listings stop at 20 rows per type even when upstream counts are higher

## Endpoints

9 endpoints, canonical ids `idealist--<operation>`. Raw repo ids carry a tilde
(`idealist--~search_jobs`); they differ only by that `~` and are accepted as
aliases by the gateway. Table generated from `handler.mjs` (first sentence of each
description; input schemas live in `UPSTREAM.md` and the gateway `/v1/inspect`).

| canonical id | name | one-line |
|---|---|---|
| `idealist--search_jobs` | Search jobs | Full-text search over Idealist's nonprofit job index. |
| `idealist--search_internships` | Search internships | Full-text search over Idealist's internship index. |
| `idealist--search_volunteer_opportunities` | Search volunteer opportunities | Full-text search over Idealist's volunteer opportunity index. |
| `idealist--search_organizations` | Search organizations | Full-text search over Idealist's nonprofit organization index. |
| `idealist--get_job_detail` | Get job detail | Fetch the full detail record for a single job listing by its ID (objectID from search results). |
| `idealist--get_internship_detail` | Get internship detail | Fetch the full detail record for a single internship by its ID (objectID from search results). |
| `idealist--get_volunteer_opportunity_detail` | Get volunteer opportunity | Fetch the full detail record for a single volunteer opportunity by its ID (objectID from search results). |
| `idealist--get_organization_detail` | Get organization detail | Fetch the full detail record for a single organization by its ID (objectID from search results). |
| `idealist--get_organization_listings` | List organization postings | Get all active listings (volunteer opportunities, jobs, internships, events) for a specific organization. |

## Runtime contract

- `PORT` env: container sets `8080` (repo default `8080`); `HOST` env: container sets `0.0.0.0` (repo default `0.0.0.0`)
- `GET /health` → `{"ok":true}` (no provider or endpoint count fields)
- `GET /openapi.json` → OpenAPI 3.0.3; one `POST /<endpoint-id>` path per endpoint with its full input schema (the runtime route is still `POST /v1/run`)
- `POST /v1/run` `{"endpoint":"<id>","input":{…}}` → `200 {"ok":true,"endpoint":"<id>","data":{…}}` or `{"ok":false,"error":{"code","message"}}`. The server's own keys are the raw repo ids (`idealist--~search_jobs`); the gateway accepts canonical and raw ids and sends the raw repo id to the backend.
- status map: `400 invalid_body` (malformed body, non-object, or body > 1,000,000 bytes) or `400 invalid_input` (handler); `404 not_found` (unknown endpoint or unknown handler entity); `502` for any other handler error code (e.g. `upstream_error`, `upstream_invalid`)
- body limit 1,000,000 bytes; no handler timeout wrapper; upstream timeouts 20 s for both Algolia search and detail page fetch, 4 MB response cap
- pacing/cache: detail pages (and shared GETs) cached in process for 5 min, max 100 entries, LRU eviction (expired entries purged before eviction), single-flight for concurrent identical URLs; Algolia search POSTs are not cached; one upstream request per handler call

## Upstream

- search: `https://<appId>-dsn.algolia.net/1/indexes/idealist7-production/query` (Idealist's own public Algolia index, queried with the search-only key every Idealist page ships in `window.Idealist.config.algolia`; currently baked into `endpoints/_lib.mjs`); one POST per search call, 20 hits per page
- detail: public HTML pages on `https://www.idealist.org` (`/en/job/<id>`, `/en/internship/<id>`, `/en/volunteer-opportunity/<id>`, `/en/nonprofit/<id>`), 120–200 KB each; the React Router single-fetch loader stream carries the record as typed JSON
- UA: `OpenoidFree/0.1 (+https://openoid.eduardoneville.com; free idealist stand-in)`
- robots/ToS: `robots.txt` for `User-agent: *` disallows only `*/third-party-login?provider=*`; every path used here is allowed (the `/en/careers/` disallow is under `Google-Extended`, not `*`). Idealist's terms still apply to the data; no resale.
- quirks: Algolia caps retrievable hits at 1,000 so `page` is validated to 0..49; `total` is upstream `nbHits` (can exceed 20 × 50) and `pages` is capped at 50; organization pages render at most 20 rows per listing type while `counts` can be larger; `org_type` values `SOCIAL_ENTERPRISE`/`B_CORP` return `total: 0, hits: []`; descriptions are the site's HTML plus a `*_text` rendering; detail `id` matches the searched objectID; results and ids change daily

## Secrets

None as environment variables. The public Algolia search-only key and app id are baked into `endpoints/_lib.mjs` from Idealist's own page config (read-only, no account); if Idealist rotates it, all four search endpoints fail until `ALGOLIA` is refreshed from any page's config.

## Hosting

- compose service `idealist` in `openoid-gateway/deploy/docker-compose.yml` (project `openoid-gateway`); internal port `8080`; shared image `ghcr.io/eduardoneville/openoid-servers` (built from `deploy/Dockerfile.servers`, Node built-ins only)
- container healthcheck: `GET /health` every 15 s (Dockerfile `HEALTHCHECK`); limits 192 MB RAM / 0.5 CPU; restart `unless-stopped`; no host port published, reachable only on `openoid-gw-net`
- gateway route `https://gateway.openoid.eduardoneville.com` as provider `idealist`, keyless; registered from the generated registry at boot
- deploy/update: push the updated submodule commit to `openoid-gateway` `main`; CI rebuilds the image and runs `docker compose up -d`

## Verification

- `node test/smoke.mjs` → live idealist.org + Algolia, all nine handlers; prints `10 ok` (measured 2026-12-15) and exits 0
- `node test/contract.mjs` → offline hermetic HTTP contract suite (spawns the server with `PORT=0` and mocked upstreams); prints `contract ok` and exits 0
- contract check (server running on port 8080):
  - `curl -s localhost:8080/health` → `{"ok":true}`
  - `curl -s localhost:8080/openapi.json` → OpenAPI JSON with 9 endpoint paths
  - `curl -s -X POST localhost:8080/v1/run -H 'content-type: application/json' -d '{"endpoint":"idealist--~search_jobs","input":{"q":"manager","page":0}}'` → `200` with `ok:true`, `endpoint`, `data.hits` non-empty
- all pass before the gateway registers it

## Pointers

`UPSTREAM.md` (historical reverse-engineering brief, paid listing spec, input schemas), `SCOUT.md` (upstream reconnaissance), `README.md` (run it, measured gaps vs the paid listing), `AGENTS.md` (rules for editing this repo).
