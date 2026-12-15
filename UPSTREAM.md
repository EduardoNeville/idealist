# Idealist (`idealist`) — UPSTREAM — reverse-engineering brief (historical)

Generated 2026-12-14 from `~/projects/openoid/data/catalog.json` and
`data/harvest/details.jsonl`. Everything below was measured from this host; re-verify before trusting it.

## What the paid listing sells

Nonprofit and social-impact jobs, volunteer opportunities, internships and organization profiles from Idealist.

- catalog: **9 endpoints**, `access: x402`, billed x402 on eip155:8453, eip155:143
- price range: 0.01 – 0.01 USD per call
- the marketplace documents it at `https://parse.bot/marketplace/idealist-org-api` — a generated scraper page, not an API

## The origin

- base URLs: `https://www.idealist.org`
- wall: none — public HTML

| url | measured 2026-12-14 | note |
|---|---|---|
| `https://www.idealist.org/en/jobs?q=software` | 200 text/html 126551B | listing page, SSR |
| `https://www.idealist.org/robots.txt` | 200 text/plain | one disallow: /en/careers/ |

## What the workspace already verified

- verdict: **keyless** — Job, internship, and volunteer opportunity search and detail

- `keyless` Arbeitnow Job Board API — https://www.arbeitnow.com/api/job-board-api (200, 2415106B) Returns ~2.4MB of job listings; no auth, no rate limit documented. German/EU focus but includes remote roles.
- `keyless` Remotive API — https://remotive.com/api/remote-jobs?limit=2 (200, 242258B) Returns all remote jobs; paginate with limit/offset. No key required.
- `keyless` Himalayas Jobs API — https://himalayas.app/jobs/api?limit=2 (200, 13186B) Cursor-based pagination preferred. Returns remote jobs with full detail.
- `keyless` Hacker News "Who is Hiring" via Algolia — https://hn.algolia.com/api/v1/search?query=hiring&tags=comment (200, 53641B) Searches HN comments tagged 'hiring'. Unofficial but stable Algolia endpoint. Good for tech/startup roles.
- `keyless` We Work Remotely RSS — https://weworkremotely.com/categories/remote-programming-jobs.rss (200, 234496B) RSS 2.0 feed for programming category; other categories available. Parse with any RSS library.
- `keyless` Greenhouse Public Job Board API — https://boards-api.greenhouse.io/v1/boards/<company>/jobs (200, 458655B) Replace <company> with board slug (e.g., 'stripe', 'coinbase', 'airbnb'). No key; rate limits apply per IP.

## The specification you must reproduce

### `idealist--~get_internship_detail`
- **Get internship detail** — `GET /get_internship_detail`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Fetch the full detail record for a single internship by its ID (objectID from search results). Returns comprehensive information including HTML description, organization, compensation/payment, benefits, hours, application details, and remote options.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "id": {
    "description": "Internship ID (objectID from search_internships results)",
    "type": "string"
   }
  },
  "required": [
   "id"
  ]
 }
}
```
### `idealist--~get_job_detail`
- **Get job detail** — `GET /get_job_detail`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Fetch the full detail record for a single job listing by its ID (objectID from search results). Returns comprehensive information including HTML description, organization, salary, benefits, application info, professional level, and remote options.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "id": {
    "description": "Job listing ID (objectID from search_jobs results)",
    "type": "string"
   }
  },
  "required": [
   "id"
  ]
 }
}
```
### `idealist--~get_organization_detail`
- **Get organization detail** — `GET /get_organization_detail`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Fetch the full detail record for a single organization by its ID (objectID from search results). Returns comprehensive information including description, mission, address, areas of focus, active listing counts (jobs, internships, volops, events), and contact info.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "id": {
    "description": "Organization ID (objectID from search_organizations results)",
    "type": "string"
   }
  },
  "required": [
   "id"
  ]
 }
}
```
### `idealist--~get_organization_listings`
- **List organization postings** — `GET /get_organization_listings`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Get all active listings (volunteer opportunities, jobs, internships, events) for a specific organization. Extracts listing arrays from the organization detail endpoint and returns them in a flat structure with organization metadata.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "org_id": {
    "description": "Organization ID (objectID from search_organizations results)",
    "type": "string"
   }
  },
  "required": [
   "org_id"
  ]
 }
}
```
### `idealist--~get_volunteer_opportunity_detail`
- **Get volunteer opportunity** — `GET /get_volunteer_opportunity_detail`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Fetch the full detail record for a single volunteer opportunity by its ID (objectID from search results). Returns comprehensive information including HTML description, organization info, location, schedule, application requirements, and remote options.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "id": {
    "description": "Volunteer opportunity ID (objectID from search_volunteer_opportunities results)",
    "type": "string"
   }
  },
  "required": [
   "id"
  ]
 }
}
```
### `idealist--~search_internships`
- **Search internships** — `GET /search_internships`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Full-text search over Idealist's internship index. Supports keyword queries, geographic filtering, and location type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit includes name, orgName, city, locationType, payment status, and objectID.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "q": {
    "description": "Search query keyword",
    "type": "string"
   },
   "location": {
    "description": "Latitude,longitude for geo search (e.g. '40.7128,-74.0060')",
    "type": "string"
   },
   "page": {
    "description": "Page number (0-indexed)",
    "type": "integer"
   },
   "radius": {
    "description": "Search radius in meters from location",
    "type": "integer"
   },
   "location_type": {
    "description": "Location type filter: ONSITE, REMOTE, HYBRID",
    "type": "string"
   }
  }
 }
}
```
### `idealist--~search_jobs`
- **Search jobs** — `GET /search_jobs`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Full-text search over Idealist's nonprofit job index. Supports keyword queries, geographic filtering, job type filtering, and location type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit includes summary fields (name, orgName, city, jobType, salary, objectID).
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "job_type": {
    "description": "Job type filter: FULL_TIME, PART_TIME, TEMPORARY, CONTRACT",
    "type": "string"
   },
   "q": {
    "description": "Search query keyword",
    "type": "string"
   },
   "location": {
    "description": "Latitude,longitude for geo search (e.g. '40.7128,-74.0060')",
    "type": "string"
   },
   "page": {
    "description": "Page number (0-indexed)",
    "type": "integer"
   },
   "radius": {
    "description": "Search radius in meters from location",
    "type": "integer"
   },
   "location_type": {
    "description": "Location type filter: ONSITE, REMOTE, HYBRID",
    "type": "string"
   }
  }
 }
}
```
### `idealist--~search_organizations`
- **Search organizations** — `GET /search_organizations`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Full-text search over Idealist's nonprofit organization index. Supports keyword queries, geographic filtering, and organization type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit includes name, city, orgType, description, hiring status, and objectID.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "q": {
    "description": "Search query keyword",
    "type": "string"
   },
   "org_type": {
    "description": "Organization type filter: NONPROFIT, SOCIAL_ENTERPRISE, B_CORP",
    "type": "string"
   },
   "location": {
    "description": "Latitude,longitude for geo search (e.g. '40.7128,-74.0060')",
    "type": "string"
   },
   "page": {
    "description": "Page number (0-indexed)",
    "type": "integer"
   },
   "radius": {
    "description": "Search radius in meters from location",
    "type": "integer"
   }
  }
 }
}
```
### `idealist--~search_volunteer_opportunities`
- **Search volunteer opportunities** — `GET /search_volunteer_opportunities`
- price: $0.0100 (fixed), category `data`, tags `jobs` `lead-generation`
- Full-text search over Idealist's volunteer opportunity index. Supports keyword queries, geographic filtering via lat/lng + radius, cause area filtering, and location type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit contains summary fields (name, orgName, city, locationType, objectID) suitable for display or drill-down via get_volunteer_opportunity_detail.
- input spec (ODP, verbatim):
```json
{
 "queryParams": {
  "additionalProperties": false,
  "type": "object",
  "properties": {
   "cause_areas": {
    "description": "Comma-separated cause areas to filter by. Accepted values include: EDUCATION, HEALTH_MEDICINE, ENVIRONMENT, CHILDREN_YOUTH, ARTS_MUSIC, COMMUNITY_DEVELOPMENT, ANIMALS, HOUSING_HOMELESSNESS, HUMAN_RIGHTS_CIVIL_LIBERTIES, CLIMATE_CHANGE, VOLUNTEERING, SCIENCE_TECHNOLOGY",
    "type": "string"
   },
   "q": {
    "description": "Search query keyword",
    "type": "string"
   },
   "location": {
    "description": "Latitude,longitude for geo search (e.g. '40.7128,-74.0060')",
    "type": "string"
   },
   "page": {
    "description": "Page number (0-indexed)",
    "type": "integer"
   },
   "radius": {
    "description": "Search radius in meters from location",
    "type": "integer"
   },
   "location_type": {
    "description": "Location type filter: ONSITE, REMOTE, HYBRID",
    "type": "string"
   }
  }
 }
}
```
