import { algoliaSearch, boundedInt, CAUSE_AREA, cleanHit, enumValue, facet, filters, latLng, LOCATION_TYPE, pageMeta, ToolError, typeUrl, unixIso } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~search_volunteer_opportunities',
  name: 'Search volunteer opportunities',
  description:
    "Full-text search over Idealist's volunteer opportunity index. Supports keyword queries, geographic filtering via lat/lng + radius, cause area filtering, and location type filtering. Returns paginated results (20 per page, up to 50 pages). Each hit contains summary fields (name, orgName, city, locationType, objectID) suitable for display or drill-down via get_volunteer_opportunity_detail.",
  input: {
    additionalProperties: false,
    type: 'object',
    properties: {
      cause_areas: {
        description:
          'Comma-separated cause areas to filter by. Accepted values include: EDUCATION, HEALTH_MEDICINE, ENVIRONMENT, CHILDREN_YOUTH, ARTS_MUSIC, COMMUNITY_DEVELOPMENT, ANIMALS, HOUSING_HOMELESSNESS, HUMAN_RIGHTS_CIVIL_LIBERTIES, CLIMATE_CHANGE, VOLUNTEERING, SCIENCE_TECHNOLOGY',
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
  areas_of_focus: Array.isArray(h.areasOfFocus) ? h.areasOfFocus : [],
  functions: Array.isArray(h.functions) ? h.functions : [],
  welcome: Array.isArray(h.welcome) ? h.welcome : [],
  can_be_done_in_a_day: h.canBeDoneInADay === true,
  published_at: unixIso(h.published),
  url: typeUrl(h.url),
});

// cause_areas is a comma-separated OR list over the single-valued areasOfFocus facet.
const causeAreas = (value) => {
  if (value == null || value === '') return null;
  const parts = String(value).split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return null;
  const areas = [...new Set(parts.map((s) => enumValue(s, CAUSE_AREA, 'cause_areas')))];
  return `(${areas.map((a) => facet('areasOfFocus', a)).join(' OR ')})`;
};

export async function run(input = {}) {
  const q = input.q == null || input.q === '' ? null : String(input.q).trim() || null;
  const page = boundedInt(input.page, { field: 'page', min: 0, max: 49, fallback: 0 });
  const geo = latLng(input.location);
  const radius = geo ? boundedInt(input.radius, { field: 'radius', min: 1, max: 20_000_000 }) : null;
  const locationType = enumValue(input.location_type, LOCATION_TYPE, 'location_type');
  const areas = causeAreas(input.cause_areas);

  const res = await algoliaSearch({
    query: q ?? '',
    hitsPerPage: 20,
    page,
    filters: filters(facet('type', 'VOLOP'), locationType && facet('locationType', locationType), areas),
    ...(geo ? { aroundLatLng: `${geo.lat},${geo.lng}` } : {}),
    ...(geo && radius != null ? { aroundRadius: radius } : {}),
  });
  if (res.message) throw new ToolError('invalid_input', `page ${page} is beyond the 1000-hit limit for this query; narrow q or page down`);

  return { query: q, ...pageMeta(res, page), hits: (res.hits || []).map((h) => hit(cleanHit(h))) };
}
