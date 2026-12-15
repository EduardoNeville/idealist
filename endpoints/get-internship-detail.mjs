import { fetchRecord, assertId, orgRef, address, remote, application, plainText } from './_lib.mjs';

// The loader returns null or an empty object where a block was never filled.
const html = (v) => (typeof v === 'string' && v.trim() ? v : null);

export const endpoint = {
  id: 'idealist--~get_internship_detail',
  name: 'Get internship detail',
  description:
    'Fetch the full detail record for a single internship by its ID (objectID from search results). Returns comprehensive information including HTML description, organization, compensation/payment, benefits, hours, application details, and remote options.',
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: {
        description: 'Internship ID (objectID from search_internships results)',
        type: 'string',
      },
    },
    required: ['id'],
  },
};

export async function run(input = {}) {
  const id = assertId(input?.id);
  const { record, url } = await fetchRecord('internship', id);
  const description = html(record.description);
  const benefits = html(record.benefits);
  return {
    id: record.id,
    name: record.name ?? null,
    url,
    active: record.isPublished === true && record.isArchived !== true,
    first_published_at: record.firstPublished ?? null,
    expires_at: record.expires ?? null,
    org: orgRef(record.org),
    description_html: description,
    description_text: description ? plainText(description) : null,
    payment: record.payment ?? null,
    wage: record.wage ?? null,
    academic_credit: record.academicCredits === true,
    hours_per_week: record.hoursPerWeek ?? null,
    benefits_html: benefits,
    benefits_text: benefits ? plainText(benefits) : null,
    application: application(record),
    address: address(record.address),
    location_type: record.remoteOptions?.locationType ?? null,
    remote: remote(record.remoteOptions),
    functions: record.functions ?? [],
    areas_of_focus: record.areasOfFocus ?? [],
    start_date: record.startDate ?? null,
    end_date: record.endDate ?? null,
  };
}
