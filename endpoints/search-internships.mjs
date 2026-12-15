import { algoliaSearch, boundedInt, cleanHit, enumValue, facet, filters, latLng, LOCATION_TYPE, pageMeta, ToolError, typeUrl, unixIso } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~search_internships',
  name: 'Search internships',
  description:
    "Full-text search over Idealist's internship index. Supports keyword queries, geographic filtering, and location type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit includes name, orgName, city, locationType, payment status, and objectID.",
  input: {
    additionalProperties: false,
    type: 'object',
    properties: {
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
  payment: h.payment ?? null,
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
  const locationType = enumValue(input.location_type, LOCATION_TYPE, 'location_type');

  const res = await algoliaSearch({
    query: q ?? '',
    hitsPerPage: 20,
    page,
    filters: filters(facet('type', 'INTERNSHIP'), locationType && facet('locationType', locationType)),
    ...(geo ? { aroundLatLng: `${geo.lat},${geo.lng}` } : {}),
    ...(geo && radius != null ? { aroundRadius: radius } : {}),
  });
  if (res.message) throw new ToolError('invalid_input', `page ${page} is beyond the 1000-hit limit for this query; narrow q or page down`);

  return { query: q, ...pageMeta(res, page), hits: (res.hits || []).map((h) => hit(cleanHit(h))) };
}
