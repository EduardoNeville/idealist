# Scout notes — verified 2026-12-14 against the live origin

Read this before writing an endpoint handler. Everything here was measured from
this host, not copied from `BRIEF.md`.

## Origin and permission

- `https://www.idealist.org` is public HTML, no wall, no key.
- `robots.txt` (measured): `User-agent: *` disallows only
  `*/third-party-login?provider=*`; `Google-Extended` disallows `/en/careers/`.
  Every path we use (`/en/job/…`, `/en/internship/…`,
  `/en/volunteer-opportunity/…`, `/en/nonprofit/…`, search) is allowed.
- No CAPTCHA, no cookies, no session, no proxy. Same anonymous requests a browser
  makes; descriptive User-Agent is set in `endpoints/_lib.mjs`.
- `BRIEF.md` says robots disallows `/en/careers/` — that is only for
  `Google-Extended`, not `*`. We do not touch careers anyway.

## Upstream 1 — search: the site's own Algolia index

Every page ships public client config in
`window.Idealist.config.algolia`:

- appId `NSV3AUESS7`
- search-only key `c2730ea10ab82787f2f3cc961e8c1e06` (public, embedded in HTML;
  it cannot read every index and cannot write)
- index `idealist7-production`

Request (anonymous; same as the browser):

```
POST https://NSV3AUESS7-dsn.algolia.net/1/indexes/idealist7-production/query
x-algolia-application-id: NSV3AUESS7
x-algolia-api-key: c2730ea10ab82787f2f3cc961e8c1e06
content-type: application/json

{"query":"software","hitsPerPage":20,"page":0,"filters":"type:JOB"}
```

`algoliaSearch(params)` in `_lib.mjs` does exactly this. Response has
`hits`, `nbHits`, `page`, `nbPages`. `hit._highlightResult` must be dropped
(`cleanHit`).

### Record types in the index (filter `type:<X>`)

| type | filter count | use |
|---|---|---|
| `JOB` | 2 043 | `search_jobs`, `get_job_detail` ids |
| `INTERNSHIP` | 186 | `search_internships` |
| `VOLOP` | 251 097 | `search_volunteer_opportunities` |
| `ORG` | 40 575 | `search_organizations` |
| `EVENT` | 197 | org listing rows only (no search endpoint in BRIEF) |

### Filterable attributes (facet list from the index)

`type`, `fairs`, `state`, `locale`, `country`, `jobType`, `orgType`, `payment`,
`education`, `functions`, `hasSalary`, `remoteZone`, `remoteState`,
`areasOfFocus`, `locationType`, `remoteCountry`, `compdb.familyId`,
`professionalLevel`.

Other observed values:

- `jobType`: `FULL_TIME`, `PART_TIME`, `TEMPORARY`, `CONTRACT`
- `locationType`: `ONSITE`, `REMOTE`, `HYBRID`
- `orgType`: `NONPROFIT`, `CORPORATION`, `GOVERNMENT`, `CONSULTANT`,
  `COMMUNITY`, `RECRUITER`, `GROUP`. **`SOCIAL_ENTERPRISE` and `B_CORP` from
  `BRIEF.md` do not exist in this index** — allow them (input contract) but
  document that they return an empty list.
- `payment` (internships): `STIPEND`, `HOURLY`, `SALARY`
- `areasOfFocus`: `COMMUNITY_DEVELOPMENT`, `EDUCATION`, `VOLUNTEERING`,
  `HEALTH_MEDICINE`, `SENIORS_RETIREMENT`, `CHILDREN_YOUTH`, `ENVIRONMENT`,
  `ARTS_MUSIC`, `HUMAN_RIGHTS_CIVIL_LIBERTIES`, `MENTAL_HEALTH`, `WOMEN`,
  `DISABILITY`, `VETERANS`, `HOUSING_HOMELESSNESS`, `ECONOMIC_DEVELOPMENT`,
  `CIVIC_ENGAGEMENT`, `ANIMALS`, … (use the `CAUSE_AREA` list in `_lib.mjs`).

### Search parameters

- `hitsPerPage`: 20 (BRIEF says 20 per page).
- `page`: 0-indexed. The index caps at 1 000 retrievable hits, so `page` 50+
  returns `nbHits: 0` plus a `message` instead of an error. Cap input at
  `0..49` and treat a `message` response as `invalid_input`.
- `aroundLatLng: "lat,lng"` + `aroundRadius: <meters>` for `location`/`radius`.
  Verified: `40.7128,-74.0060` + `50000` + `type:JOB` → 456 hits, first in New
  York. If `location` is absent, ignore `radius`.
- `filters` syntax: `type:JOB AND jobType:FULL_TIME`, quoted values via
  `_lib.facet(attr, value)`. OR groups: `(areasOfFocus:EDUCATION OR
  areasOfFocus:ANIMALS)`.
- `jobType` is an array in records; `jobType:FULL_TIME` filtering works.

### Hit shapes (only the fields we return)

`JOB` hit: `objectID`, `name`, `orgID`, `orgName`, `orgType`, `city`, `state`,
`stateStr`, `country`, `locationType`, `remoteZone`, `remoteState`,
`remoteCountry`, `jobType[]`, `salaryMinimum`, `salaryMaximum`,
`salaryCurrency`, `salaryPeriod`, `hasSalary`, `professionalLevel`,
`education`, `areasOfFocus[]`, `functions[]`, `published` (unix seconds),
`url.en`, `logo`, `description` (plain text).

`INTERNSHIP` hit: same minus salary/professionalLevel, plus `payment`,
`education`.

`VOLOP` hit: `objectID`, `name`, `orgID`, `orgName`, `orgType`, `city`, `state`,
`country`, `locationType`, `remoteZone`, `remoteState`, `remoteCountry`,
`areasOfFocus[]`, `functions[]`, `welcome[]` (`GROUPS`, `INTL`, `AGE_55_PLUS`,
`PRIVATE_CORP_GROUPS`, …), `canBeDoneInADay`, `details*` booleans,
`actionText`, `published`, `url.en`.

`ORG` hit: `objectID`, `name`, `orgType`, `city`, `state`, `stateStr`,
`country`, `description` (plain text), `mission`, `areasOfFocus[]`,
`keywords[]`, `hiring`, `seekingVolunteers`, `hasUpcomingEvents`,
`hasPublishedListings`, `locationType`, `url.en`, `logo`, `published`.

## Upstream 2 — detail pages: one HTML page carries typed JSON

`https://www.idealist.org/en/job/<32-hex>` (also
`/en/internship/<id>`, `/en/volunteer-opportunity/<id>`, `/en/nonprofit/<id>`)
returns 200 for the record **without a slug**; `/en/nonprofit/<id>` also works
for CORPORATION/CONSULTANT orgs. Unknown id → HTTP 404 but still renders the
route with an empty record, so check `record.id`.

The page embeds its React Router single-fetch loader data as
`streamController.enqueue("…")` string chunks. `_lib.decodeLoader(html)`
decodes it; `_lib.fetchRecord(kind, id)` returns `{record, url}` where `kind` is
one of `job`, `internship`, `volop`, `org`. One request per call.

Measured page sizes: 120–200 KB; cache TTL in `_lib` is 5 min.

### `job` record fields (HTML descriptions included)

`id`, `name`, `type`, `isPublished`, `isArchived`, `expires`, `org` (id, name,
orgType, address, logo, url), `description` (HTML), `hasAts`, `applyEmail`,
`applyUrl`, `applyText` (HTML), `benefits` (HTML), `salaryMinimum`,
`salaryMaximum`, `salaryCurrency`, `salaryPeriod`, `salaryDetails`,
`professionalLevel`, `education`, `applicationDeadline`, `startDate`,
`endDate`, `isFullTime`, `isTemporary`, `isContract`, `remoteOptions`
(`{locationType, remoteZone, remoteState, remoteCountry}`), `address`
(`{full, line1, line2, city, state, stateCode, zipcode, country, latitude,
longitude, locationHidden}`), `firstPublished`, `functions[]`,
`areasOfFocus[]`, `languageProficiency`, `requestedAttachments[]`, `url`
(`{en, es}`).

### `internship` record fields

Same envelope plus: `academicCredits` (bool), `payment` (`STIPEND`/`HOURLY`/
`SALARY`), `wage` (free text), `hoursPerWeek`, `benefits` (HTML). No salary
fields, no `hasSalary`.

### `volop` record fields

`id`, `type`, `name`, `description` (HTML), `org`, `address`, `directions`,
`applyEmail`, `applyUrl`, `applyText` (HTML), `requestedAttachments[]`,
`welcomeGroups|welcomeFamilies|welcomeIntl|welcomeTeens|welcomeAge55Plus|
welcomePrivateCorpGroups`, `commitmentDetails`, `numVolunteersNeeded`,
`ageRequirement`, `otherRequirements`, `detailsStipendProvided|
detailsTrainingProvided|detailsHousingAvailable|detailsCulturalSupport|
detailsAcademicCreditAvailable|detailsWheelchairAccessible`, `feeRequired`,
`feeAmount`, `orientationRequired`, `backgroundCheckRequired`,
`driversLicenseRequired`, `canBeDoneInADay`, `remoteOptions`, `isRecurring`,
`startDate`, `endDate`, `startTime`, `endTime`, `timezone`, `timesOfDay[]`,
`expectedTime`, `image`, `functions[]`, `areasOfFocus[]`, `firstPublished`,
`lastPublished`, `expires`, `url`.

### `org` record fields

`id`, `created`, `name`, `orgType`, `description` (HTML), `mission` (HTML),
`links[]`, `phone`, `address`, `locationType`, `url`, `areasOfFocus` (display
names) **and** `areasOfFocusKeys` (uppercase — return these), `jobs[]`,
`jobCount`, `internships[]`, `internshipCount`, `volops[]`, `volopCount`,
`events[]`, `eventCount`, `logo`, `hiring`, `seekingVolunteers`,
`hasUpcomingEvents`, `memberCount`, `donationLink`.

Listing row shape inside those arrays (all types identical):
`{id, type, name, jobType, lastPublished, isPublished, expires, address:{city,
stateCode, country}, url:{en, es}, locationType, remoteZone, remoteState,
remoteCountry}` — `_lib.listingRow` normalizes it.

Verified live sample ids (they expire; prefer discovering ids from search in the
smoke test):

- job `54d54769d69244cb9d5fbe4145fad418` (Therapist, Onja)
- internship `dec3c14de67542f798ecfa4bf1e637cc` (Director, Sustainable Tahoe)
- volop `c6e60384dee648039f255fe62522c91b` (Furkids Sanctuary)
- org `18d65adf24b7417b8d9d7e12409544aa` (Onja — 7 jobs, 0 others)
- org `96c77c059a374d29a7da9be54735c74a` (Furkids — 3 volops, phone, links)

## Endpoint file contract

One file per handler, `endpoints/<endpoint-slug>.mjs`:

```js
import { fetchRecord, orgRef, /* … */ } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~search_jobs',          // exactly the BRIEF id, tilde included
  name: 'Search jobs',                    // exactly the BRIEF name
  description: '…',                       // exactly the BRIEF description
  input: { type: 'object', additionalProperties: false, properties: {…}, required: […] },
};

export async function run(input) { /* returns a plain object */ }
```

- `input` is the `queryParams` schema from `BRIEF.md`, verbatim: same parameter
  names, same types, same descriptions, `required` only where BRIEF has it.
- `run` validates its own input through `_lib` helpers (`assertId`,
  `enumValue`, `latLng`, `boundedInt`) and throws `ToolError` with
  `invalid_input`, `not_found`, `upstream_error`, or `upstream_invalid`.
- Exactly one upstream request per call: `algoliaSearch(...)` for search,
  `fetchRecord(...)` for details/org.
- Never return raw HTML as the only description; include `description_text`
  next to `description_html`. Never invent a field: use `null` when upstream
  omits it.
- No npm dependencies, Node 22 built-ins only, no console output in handlers.

## Return shapes (agreed, the reconciler and smoke test depend on them)

Search (`search_jobs`, `search_internships`, `search_volunteer_opportunities`,
`search_organizations`):

```js
{ query: string|null, page: int, total: int, pages: int, hits: [ … ] }
```

`search_jobs` hit:
`{ id, name, org_id, org_name, org_type, city, state, country, location_type,
job_types: [string], salary: {min,max,currency,period}|null,
professional_level, education, areas_of_focus: [string], functions: [string],
remote_zone, remote_state, remote_country, published_at, url }`

`search_internships` hit:
`{ id, name, org_id, org_name, org_type, city, state, country, location_type,
payment, education, areas_of_focus, functions, remote_zone, remote_state,
remote_country, published_at, url }`

`search_volunteer_opportunities` hit:
`{ id, name, org_id, org_name, org_type, city, state, country, location_type,
areas_of_focus, functions, welcome: [string], can_be_done_in_a_day: bool,
published_at, url }`

`search_organizations` hit:
`{ id, name, org_type, city, state, country, description, mission, hiring,
seeking_volunteers, has_upcoming_events, areas_of_focus, published_at, url }`

Details (`get_job_detail`, `get_internship_detail`,
`get_volunteer_opportunity_detail`, `get_organization_detail`) all start with
`{ id, name, url, … }` and use `_lib` helpers (`orgRef`, `address`, `remote`,
`application`, `logoUrl`, `plainText`, `salary`).

- job: `active`, `first_published_at`, `expires_at`, `org`, `description_html`,
  `description_text`, `salary`, `professional_level`, `education`,
  `language_proficiency`, `job_flags:{full_time,temporary,contract}`,
  `application`, `benefits_html`, `benefits_text`, `address`, `location_type`,
  `remote`, `functions`, `areas_of_focus`, `start_date`, `end_date`.
- internship: `active`, `first_published_at`, `expires_at`, `org`,
  `description_html`, `description_text`, `payment`, `wage`, `academic_credit`,
  `hours_per_week`, `benefits_html`, `benefits_text`, `application`, `address`,
  `location_type`, `remote`, `functions`, `areas_of_focus`, `start_date`,
  `end_date`.
- volop: `active`, `first_published_at`, `last_published_at`, `expires_at`,
  `org`, `description_html`, `description_text`, `address`, `location_type`,
  `remote`, `image_url`, `directions`,
  `schedule:{recurring,start_date,end_date,start_time,end_time,timezone,times_of_day,expected_time,commitment}`,
  `requirements:{age,other,background_check,drivers_license,orientation,fee_required,fee_amount}`,
  `welcome:{groups,families,international,teens,age_55_plus,private_corp_groups}`,
  `support:{stipend,training,housing,cultural_support,academic_credit,wheelchair_accessible}`,
  `volunteers_needed`, `application`, `functions`, `areas_of_focus`.
- org: `created_at`, `org_type`, `description_html`, `mission_html`, `phone`,
  `links`, `address`, `location_type`, `areas_of_focus` (uppercase keys),
  `logo_url`, `hiring`, `seeking_volunteers`, `has_upcoming_events`,
  `counts:{jobs,internships,volops,events}`.

`get_organization_listings` (`org_id` input):

```js
{ org: { id, name, url, org_type, areas_of_focus },
  counts: { jobs, internships, volops, events },
  total: int,
  listings: { jobs: [listingRow], internships: […], volops: […], events: […] } }
```

The org page renders at most 20 rows per type even when it reports more (e.g.
Environment America 40 jobs → 20 rows), so `counts` is the upstream active total,
`total` is the sum of `counts`, and each array can be shorter than its count.

## Smoke-test hints

- Search first, then feed the first hit's id into the matching detail endpoint —
  that asserts the documented drill-down contract and stays live.
- Broad queries that return hits today: jobs `q=manager`, internships `q=` (186
  total), volops `q=volunteer`, orgs `q=foundation`.
- Assert types, not just presence: ids are 32-hex, `total >= hits.length`,
  detail `id === requested id`, `description_html` starts with `<`.
