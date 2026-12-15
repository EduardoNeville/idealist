import { fetchRecord, assertId, orgRef, address, remote, application, salary, plainText } from './_lib.mjs';

// The loader returns null or an empty object where a block was never filled.
const html = (v) => (typeof v === 'string' && v.trim() ? v : null);

export const endpoint = {
  id: 'idealist--~get_job_detail',
  name: 'Get job detail',
  description:
    'Fetch the full detail record for a single job listing by its ID (objectID from search results). Returns comprehensive information including HTML description, organization, salary, benefits, application info, professional level, and remote options.',
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: {
        description: 'Job listing ID (objectID from search_jobs results)',
        type: 'string',
      },
    },
    required: ['id'],
  },
};

export async function run(input = {}) {
  const id = assertId(input?.id);
  const { record, url } = await fetchRecord('job', id);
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
    salary: salary(record.salaryMinimum, record.salaryMaximum, record.salaryCurrency, record.salaryPeriod, record.salaryDetails),
    professional_level: record.professionalLevel ?? null,
    education: record.education ?? null,
    language_proficiency: record.languageProficiency ?? null,
    job_flags: {
      full_time: record.isFullTime === true,
      temporary: record.isTemporary === true,
      contract: record.isContract === true,
    },
    application: application(record),
    benefits_html: benefits,
    benefits_text: benefits ? plainText(benefits) : null,
    address: address(record.address),
    location_type: record.remoteOptions?.locationType ?? null,
    remote: remote(record.remoteOptions),
    functions: record.functions ?? [],
    areas_of_focus: record.areasOfFocus ?? [],
    start_date: record.startDate ?? null,
    end_date: record.endDate ?? null,
  };
}
