import { algoliaSearch, boundedInt, cleanHit, enumValue, facet, filters, JOB_TYPE, latLng, LOCATION_TYPE, pageMeta, salary, ToolError, typeUrl, unixIso } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~search_jobs',
  name: 'Search jobs',
  description:
    "Full-text search over Idealist's nonprofit job index. Supports keyword queries, geographic filtering, job type filtering, and location type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit includes summary fields (name, orgName, city, jobType, salary, objectID).",
  input: {
    additionalProperties: false,
    type: 'object',
    properties: {
      job_type: {
        description: 'Job type filter: FULL_TIME, PART_TIME, TEMPORARY, CONTRACT',
        type: 'string',
      },
      q: {
        description: 'Search query keyword',
        type: 'string',
      },
      location: {
        description: "Latitude,longitude for geo search (e.g. '40.7128,-74.0060')",
        type: 'string',
      },
      page: {
        description: 'Page number (0-indexed)',
        type: 'integer',
      },
      radius: {
        description: 'Search radius in meters from location',
        type: 'integer',
      },
      location_type: {
        description: 'Location type filter: ONSITE, REMOTE, HYBRID',
        type: 'string',
      },
    },
  },
};

const hit = (h) => ({
  id: h.objectID ?? null,
  name: h.name ?? null,
  org_id: h.orgID ?? null,
  org_name: h.orgName ?? null,
  org_type: h.orgType ?? null,
  city: h.city ?? null,
  state: h.state ?? null,
  country: h.country ?? null,
  location_type: h.locationType ?? null,
  job_types: Array.isArray(h.jobType) ? h.jobType : [],
  salary: salary(h.salaryMinimum, h.salaryMaximum, h.salaryCurrency, h.salaryPeriod),
  professional_level: h.professionalLevel ?? null,
  education: h.education ?? null,
  areas_of_focus: Array.isArray(h.areasOfFocus) ? h.areasOfFocus : [],
  functions: Array.isArray(h.functions) ? h.functions : [],
  remote_zone: h.remoteZone ?? null,
  remote_state: h.remoteState ?? null,
  remote_country: h.remoteCountry ?? null,
  published_at: unixIso(h.published),
  url: typeUrl(h.url),
});

export async function run(input = {}) {
  const q = input.q == null || input.q === '' ? null : String(input.q).trim() || null;
  const page = boundedInt(input.page, { field: 'page', min: 0, max: 49, fallback: 0 });
  const geo = latLng(input.location);
  const radius = geo ? boundedInt(input.radius, { field: 'radius', min: 1, max: 20_000_000 }) : null;
  const jobType = enumValue(input.job_type, JOB_TYPE, 'job_type');
  const locationType = enumValue(input.location_type, LOCATION_TYPE, 'location_type');

  const res = await algoliaSearch({
    query: q ?? '',
    hitsPerPage: 20,
    page,
    filters: filters(facet('type', 'JOB'), jobType && facet('jobType', jobType), locationType && facet('locationType', locationType)),
    ...(geo ? { aroundLatLng: `${geo.lat},${geo.lng}` } : {}),
    ...(geo && radius != null ? { aroundRadius: radius } : {}),
  });
  // Past the 1000-hit cap Algolia answers with `message` instead of hits.
  if (res.message) throw new ToolError('invalid_input', `page ${page} is beyond the 1000-hit limit for this query; narrow q or page down`);

  return { query: q, ...pageMeta(res, page), hits: (res.hits || []).map((h) => hit(cleanHit(h))) };
}
