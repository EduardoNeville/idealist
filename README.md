# idealist — free stand-in

Replaces the paid `idealist` listing in the Openoid catalog (9 endpoints,
$0.01/call each) with native free handlers hosted at
`https://gateway.openoid.eduardoneville.com` as provider `idealist` (keyless).
No key, no payment, no markup.

The endpoint list, input schemas, runtime contract, agent metadata and hosting
facts live in [BRIEF.md](BRIEF.md) (inputs also in
[UPSTREAM.md](UPSTREAM.md) and the gateway `/v1/inspect`). Detail endpoints take
the 32-hex `objectID` returned by the matching search endpoint;
`get_organization_listings` takes the same id as `get_organization_detail` under
the field name `org_id` rather than `id`.

## How it works

Two anonymous upstreams, both read-only, no credentials:

1. **Search** — the site's own Algolia index (`idealist7-production`), queried
   with the public search-only key every Idealist page ships in
   `window.Idealist.config.algolia`. One POST per search call; `filters` carry
   `type:JOB|INTERNSHIP|VOLOP|ORG` plus the requested facets, and `location` +
   `radius` become `aroundLatLng` / `aroundRadius`. The key is public and
   read-only, but it is the site's key: if Idealist rotates it, all four search
   endpoints fail until `ALGOLIA` in `endpoints/_lib.mjs` is refreshed from any
   page's config.
2. **Detail** — the public page (`/en/job/<id>`, `/en/internship/<id>`,
   `/en/volunteer-opportunity/<id>`, `/en/nonprofit/<id>`), whose React Router
   single-fetch loader stream contains the record as typed JSON. One HTML fetch
   per call, 120–200 KB, cached for 5 minutes in `endpoints/_lib.mjs`.

`handler.mjs` exports `{ PROVIDER, ENDPOINTS, HANDLERS }` with nine rows
(`price_micros: 0`, `category: "jobs"`) and one `async (input) => object` handler
per row; each handler makes exactly one upstream request. `server.mjs` exposes
the HTTP surface; `UPSTREAM.md` records the paid spec and input schemas, and
`SCOUT.md` the upstream reconnaissance.

## What differs from the paid version

- **Descriptions are the site's HTML plus a text rendering.** `description_html`
  (and `benefits_html`, `mission_html`, …) is what the author wrote, tags
  included; a matching `*_text` field strips the tags. There is no Markdown
  version and no truncation.
- **`org_type: SOCIAL_ENTERPRISE` / `B_CORP` return an empty list.** Those values
  are in the published contract and still validate, but Idealist's index only
  facets `NONPROFIT, CORPORATION, GOVERNMENT, CONSULTANT, COMMUNITY, RECRUITER,
  GROUP`. Asking for either returns `total: 0, hits: []`, never an error.
- **Page 0..49 only.** Algolia caps retrievable hits at 1 000, so `page` is
  validated to `0..49` (20 per page, matching the paid 50-page promise) and a
  response past the cap surfaces as `invalid_input` instead of an empty page.
  `total` is the upstream `nbHits`, which can exceed 20 × 50 (the volunteer
  index alone reports hundreds of thousands); `pages` is capped at 50 upstream.
- **Organization listings stop at 20 rows per type.** The public org page renders
  at most 20 rows of each type even when it reports more, so
  `get_organization_listings` returns those rows and the upstream `counts`
  unchanged (`total` is the sum of `counts`, arrays can be shorter). The paid
  listing claims "all active listings"; for organizations with more than 20
  postings of one type this stand-in cannot match that without an org filter the
  search index does not expose.
- **No paid-only fields.** Anything the public page does not carry is `null`
  rather than guessed. Events have no search endpoint in the paid listing either;
  they appear only in `get_organization_listings`.
- **No auth, no x402, no API key.** Calls are the same anonymous requests a
  browser makes, with a descriptive `User-Agent`, no session, no proxy, no
  CAPTCHA solving. `robots.txt` for `User-agent: *` disallows only
  `*/third-party-login?provider=*`; every path used here (`/en/job/…`,
  `/en/internship/…`, `/en/volunteer-opportunity/…`, `/en/nonprofit/…`, search)
  is allowed. (`UPSTREAM.md`'s "disallows `/en/careers/`" applies to
  `Google-Extended`, not `*`.)
- **Async over POST.** The paid endpoints are `GET` with query params; here the
  input is the same JSON object, posted to `/v1/run`.
- **Live origin required.** Both upstreams are the real site: results, ids and
  counts change daily, and the smoke test fails without network access.

## Run it

Node 22+, no dependencies.

```sh
node server.mjs                  # PORT=8080 by default
node test/smoke.mjs              # live: prints "10 ok", exits 0 (9 origin requests, shapes asserted)
node test/contract.mjs           # offline: mocked upstreams, prints "contract ok", exits 0

curl -s -X POST localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"idealist--~search_jobs","input":{"q":"manager","page":0}}'
# -> { ok: true, endpoint, data: { query, page, total, pages, hits: [...] } }
```

Handler errors map to `400 invalid_input`, `404 not_found`, or `502`
(`upstream_error`, `upstream_invalid`, …); unknown endpoint → `404`; malformed
body → `400 invalid_body`. `GET /health` answers `{"ok":true}` and
`GET /openapi.json` lists every endpoint with its schema; the full runtime
contract is in [BRIEF.md](BRIEF.md).
