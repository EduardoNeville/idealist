import { algoliaSearch, boundedInt, cleanHit, enumValue, facet, filters, latLng, ORG_TYPE, pageMeta, ToolError, typeUrl, unixIso } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~search_organizations',
  name: 'Search organizations',
  description:
    "Full-text search over Idealist's nonprofit organization index. Supports keyword queries, geographic filtering, and organization type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit includes name, city, orgType, description, hiring status, and objectID.",
  input: {
    additionalProperties: false,
    type: 'object',
    properties: {
      q: {
        description: 'Search query keyword',
        type: 'string',
      },
      org_type: {
        description: 'Organization type filter: NONPROFIT, SOCIAL_ENTERPRISE, B_CORP',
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
    },
  },
};

const hit = (h) => ({
  id: h.objectID ?? null,
  name: h.name ?? null,
  org_type: h.orgType ?? null,
  city: h.city ?? null,
  state: h.state ?? null,
  country: h.country ?? null,
  description: h.description ?? null,
  mission: h.mission ?? null,
  hiring: h.hiring === true,
  seeking_volunteers: h.seekingVolunteers === true,
  has_upcoming_events: h.hasUpcomingEvents === true,
  areas_of_focus: Array.isArray(h.areasOfFocus) ? h.areasOfFocus : [],
  published_at: unixIso(h.published),
  url: typeUrl(h.url),
});

export async function run(input = {}) {
  const q = input.q == null || input.q === '' ? null : String(input.q).trim() || null;
  const page = boundedInt(input.page, { field: 'page', min: 0, max: 49, fallback: 0 });
  const geo = latLng(input.location);
  const radius = geo ? boundedInt(input.radius, { field: 'radius', min: 1, max: 20_000_000 }) : null;
  // SOCIAL_ENTERPRISE / B_CORP are in the published contract but absent from the
  // index's orgType facet, so they validate and then match nothing.
  const orgType = enumValue(input.org_type, ORG_TYPE, 'org_type');

  const res = await algoliaSearch({
    query: q ?? '',
    hitsPerPage: 20,
    page,
    filters: filters(facet('type', 'ORG'), orgType && facet('orgType', orgType)),
    ...(geo ? { aroundLatLng: `${geo.lat},${geo.lng}` } : {}),
    ...(geo && radius != null ? { aroundRadius: radius } : {}),
  });
  if (res.message) throw new ToolError('invalid_input', `page ${page} is beyond the 1000-hit limit for this query; narrow q or page down`);

  return { query: q, ...pageMeta(res, page), hits: (res.hits || []).map((h) => hit(cleanHit(h))) };
}
