# idealist

Free stand-in for the paid `idealist` listing in the Openoid catalog (9
endpoints, $0.01/call each). Same endpoint ids and same input parameter names as
`BRIEF.md`; no key, no payment, no markup.

## What it replaces

| endpoint id | input |
|---|---|
| `idealist--~search_jobs` | `q`, `job_type`, `location`, `page`, `radius`, `location_type` |
| `idealist--~search_internships` | `q`, `location`, `page`, `radius`, `location_type` |
| `idealist--~search_volunteer_opportunities` | `q`, `cause_areas`, `location`, `page`, `radius`, `location_type` |
| `idealist--~search_organizations` | `q`, `org_type`, `location`, `page`, `radius` |
| `idealist--~get_job_detail` | `id` |
| `idealist--~get_internship_detail` | `id` |
| `idealist--~get_volunteer_opportunity_detail` | `id` |
| `idealist--~get_organization_detail` | `id` |
| `idealist--~get_organization_listings` | `org_id` |

Detail ids are the 32-hex `objectID`s returned by the matching search endpoint;
`get_organization_listings` takes the same id as `get_organization_detail`
(`org_id` rather than `id`, as in the paid spec).

## How it works

Two anonymous upstreams, both read-only, no credentials:

1. **Search** — the site's own Algolia index (`idealist7-production`), queried
   with the public search-only key every Idealist page ships in
   `window.Idealist.config.algolia`. One POST per search call; `filters` carry
   `type:JOB|INTERNSHIP|VOLOP|ORG` plus the requested facets, and `location` +
   `radius` become `aroundLatLng` / `aroundRadius`. The key is public and
   read-only, but it is the site's key: if Idealist rotates it, all four search
   endpoints fail until `ALGOLIA.apiKey` in `endpoints/_lib.mjs` is refreshed from
   any page's config.
2. **Detail** — the public page (`/en/job/<id>`, `/en/internship/<id>`,
   `/en/volunteer-opportunity/<id>`, `/en/nonprofit/<id>`), whose React Router
   single-fetch loader stream contains the record as typed JSON. One HTML fetch
   per call, 120–200 KB, cached for 5 minutes in `endpoints/_lib.mjs`.

`handler.mjs` exports `{ PROVIDER, ENDPOINTS, HANDLERS }` in the shape of
`~/projects/openoid/src/free-data.mjs`: nine rows (`price_micros: 0`,
`category: "jobs"`) and one `async (input) => object` handler per row. Each
handler makes exactly one upstream request.

## What differs from the paid version

- **Descriptions are the site's HTML plus a text rendering.** `description_html`
  (and `benefits_html`, `mission_html`, …) is what the author wrote, tags
  included; a matching `*_text` field strips the tags. There is no Markdown
  version and no truncation.
- **`org_type: SOCIAL_ENTERPRISE` / `B_CORP` return an empty list.** Those values
  are in `BRIEF.md` and still validate, but Idealist's index only facets
  `NONPROFIT, CORPORATION, GOVERNMENT, CONSULTANT, COMMUNITY, RECRUITER, GROUP`.
  Asking for either returns `total: 0, hits: []`, never an error.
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
  CAPTCHA solving. `SCOUT.md` measured `robots.txt`: `User-agent: *` disallows
  only `*/third-party-login?provider=*`; every path used here (`/en/job/…`,
  `/en/internship/…`, `/en/volunteer-opportunity/…`, `/en/nonprofit/…`, search)
  is allowed. (`BRIEF.md`'s "disallows `/en/careers/`" applies to
  `Google-Extended`, not `*`.)
- **Async over POST.** The paid endpoints are `GET` with query params; here the
  input is the same JSON object, posted to `/v1/run`.
- **Live origin required.** Both upstreams are the real site: results, ids and
  counts change daily, and the smoke test fails without network access.

## Run it

Node 22+, no dependencies.

```sh
node server.mjs                  # PORT=8080 by default
curl localhost:8080/health       # {"ok":true}
curl localhost:8080/openapi.json # OpenAPI 3, one path per endpoint
curl -X POST localhost:8080/v1/run -H 'content-type: application/json' \
  -d '{"endpoint":"idealist--~search_jobs","input":{"q":"manager","page":0}}'
# -> { ok: true, endpoint, data: { query, page, total, pages, hits: [...] } }
# handler error -> 400 invalid_input, 404 not_found, 502 upstream_*/other; unknown endpoint -> 404; malformed body -> 400
```

```sh
node test/smoke.mjs   # live: prints "10 ok", exits 0
```

The smoke test makes 9 origin requests (5 searches, 4 pages) — one per handler,
plus a `B_CORP` filter check — and asserts shapes, not status codes: 32-hex ids,
integer `total`, HTML descriptions, detail `id` equal to the searched id,
integer org counts, and a `total` equal to the sum of the four counts (each array
no longer than its count).
