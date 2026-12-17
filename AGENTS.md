# AGENTS — hosted server repo (`idealist`)

`idealist` is a hosted free stand-in for the paid `idealist` listing: a Node 22
ESM HTTP service (built-ins only) that the gateway at
`https://gateway.openoid.eduardoneville.com` calls as provider `idealist`.
`BRIEF.md` is normative for hosting, runtime and agent metadata; `UPSTREAM.md`
holds the historical reverse-engineering brief and input schemas (`SCOUT.md` is
the upstream reconnaissance); `README.md` lists the measured gaps vs the paid listing.

## Commands

- `node --check handler.mjs server.mjs endpoints/*.mjs` — syntax check changed files
- `node test/smoke.mjs` — live idealist.org + Algolia smoke test; must exit 0 and print `10 ok`
- `node test/unit.mjs` — offline transport/cache unit tests; must exit 0 and print `unit ok`
- `node server.mjs` — run locally (`PORT=8080 HOST=0.0.0.0`; override `PORT` to avoid clashes)
- Contract spot check while running: `GET /health`, `GET /openapi.json`, one `POST /v1/run`

## Never change

- Endpoint ids. The repo keys are `idealist--~<operation>`; canonical ids drop
  the `~` (`idealist--search_jobs`) and are resolved by the gateway. Keep both
  spellings stable, and keep provider id `idealist`.
- Input field names (`q`, `job_type`, `location`, `page`, `radius`,
  `location_type`, `cause_areas`, `org_type`, `id`, `org_id`), enums and
  validation semantics (`ENDPOINTS[].input`), including the 32-hex id rule and
  page 0..49 bounds.
- Response envelope: `POST /v1/run` → `{ok:true,endpoint,data}` or
  `{ok:false,error:{code,message}}`; `/health` and `/openapi.json` shapes in `BRIEF.md`.
- The two upstreams and the allowed paths (`www.idealist.org` public pages and
  the site's own Algolia index). Never bypass a block, CAPTCHA, robots rule or paywall.

## Rules

- Node 22 built-ins only: no npm dependencies, no build step, ESM.
- One upstream request per handler call. Keep the detail cache bounded (5 min TTL,
  max 100 entries); never cache Algolia search POSTs.
- Typed JSON only: keep the authored `description_html` and its `*_text`
  rendering; missing values are `null`, never guessed. Keep the descriptive User-Agent.
- `ALGOLIA` in `endpoints/_lib.mjs` is Idealist's public search-only key copied
  from a page's `window.Idealist.config.algolia`; refresh it from a page if
  searches start failing with an auth/HTTP error.
- New endpoint: add `endpoints/…mjs`, wire it in `handler.mjs`, add its table row
  to `BRIEF.md` and its assertions to `test/smoke.mjs`.

## Where facts live

- `BRIEF.md` — identity, agent metadata, endpoint table, runtime contract, upstream, hosting, verification
- `UPSTREAM.md` / `SCOUT.md` — paid listing spec and input schemas / upstream reconnaissance
- `README.md` — what it replaces, how to run/smoke, measured gaps vs paid
- `test/smoke.mjs` — the live assertions; `endpoints/_lib.mjs` — transport, cache, facets, Algolia config

## Done

- `node --check` passes on changed files
- `node test/contract.mjs` passes offline and prints `contract ok`
- `node test/smoke.mjs` exits 0 and prints `10 ok` (live origin)
- `git status` is clean and the commit message names the change
