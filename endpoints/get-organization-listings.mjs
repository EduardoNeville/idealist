import { fetchRecord, listingRow } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~get_organization_listings',
  name: 'List organization postings',
  description:
    'Get all active listings (volunteer opportunities, jobs, internships, events) for a specific organization. Extracts listing arrays from the organization detail endpoint and returns them in a flat structure with organization metadata.',
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      org_id: {
        description: 'Organization ID (objectID from search_organizations results)',
        type: 'string',
      },
    },
    required: ['org_id'],
  },
};

const rows = (list) => (Array.isArray(list) ? list.map(listingRow) : []);

export async function run(input) {
  const { record: r, url } = await fetchRecord('org', input?.org_id);
  const counts = {
    jobs: r.jobCount ?? 0,
    internships: r.internshipCount ?? 0,
    volops: r.volopCount ?? 0,
    events: r.eventCount ?? 0,
  };
  return {
    org: {
      id: r.id,
      name: r.name ?? null,
      url,
      org_type: r.orgType ?? null,
      areas_of_focus: Array.isArray(r.areasOfFocusKeys) ? r.areasOfFocusKeys : [],
    },
    counts,
    total: counts.jobs + counts.internships + counts.volops + counts.events,
    listings: {
      jobs: rows(r.jobs),
      internships: rows(r.internships),
      volops: rows(r.volops),
      events: rows(r.events),
    },
  };
}
