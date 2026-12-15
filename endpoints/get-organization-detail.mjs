import { fetchRecord, address, logoUrl, plainText } from './_lib.mjs';

export const endpoint = {
  id: 'idealist--~get_organization_detail',
  name: 'Get organization detail',
  description:
    'Fetch the full detail record for a single organization by its ID (objectID from search results). Returns comprehensive information including description, mission, address, areas of focus, active listing counts (jobs, internships, volops, events), and contact info.',
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: {
        description: 'Organization ID (objectID from search_organizations results)',
        type: 'string',
      },
    },
    required: ['id'],
  },
};

export async function run(input) {
  const { record: r, url } = await fetchRecord('org', input?.id);
  return {
    id: r.id,
    name: r.name ?? null,
    url,
    created_at: r.created ?? null,
    org_type: r.orgType ?? null,
    description_html: r.description ?? null,
    description_text: r.description ? plainText(r.description) : null,
    mission_html: r.mission ?? null,
    mission_text: r.mission ? plainText(r.mission) : null,
    phone: r.phone ?? null,
    links: Array.isArray(r.links) ? r.links : [],
    address: address(r.address),
    location_type: r.locationType ?? null,
    areas_of_focus: Array.isArray(r.areasOfFocusKeys) ? r.areasOfFocusKeys : [],
    logo_url: logoUrl(r.logo),
    hiring: r.hiring ?? null,
    seeking_volunteers: r.seekingVolunteers ?? null,
    has_upcoming_events: r.hasUpcomingEvents ?? null,
    counts: {
      jobs: r.jobCount ?? 0,
      internships: r.internshipCount ?? 0,
      volops: r.volopCount ?? 0,
      events: r.eventCount ?? 0,
    },
  };
}
