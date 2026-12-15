import { fetchRecord, assertId, orgRef, address, remote, application, plainText, logoUrl } from './_lib.mjs';

// The loader returns null or an empty object where a block was never filled.
const html = (v) => (typeof v === 'string' && v.trim() ? v : null);
const flag = (v) => v === true;

export const endpoint = {
  id: 'idealist--~get_volunteer_opportunity_detail',
  name: 'Get volunteer opportunity',
  description:
    'Fetch the full detail record for a single volunteer opportunity by its ID (objectID from search results). Returns comprehensive information including HTML description, organization info, location, schedule, application requirements, and remote options.',
  input: {
    type: 'object',
    additionalProperties: false,
    properties: {
      id: {
        description: 'Volunteer opportunity ID (objectID from search_volunteer_opportunities results)',
        type: 'string',
      },
    },
    required: ['id'],
  },
};

export async function run(input = {}) {
  const id = assertId(input?.id);
  const { record, url } = await fetchRecord('volop', id);
  const description = html(record.description);
  return {
    id: record.id,
    name: record.name ?? null,
    url,
    active: record.isPublished === true && record.isArchived !== true,
    first_published_at: record.firstPublished ?? null,
    last_published_at: record.lastPublished ?? null,
    expires_at: record.expires ?? null,
    org: orgRef(record.org),
    description_html: description,
    description_text: description ? plainText(description) : null,
    address: address(record.address),
    location_type: record.remoteOptions?.locationType ?? null,
    remote: remote(record.remoteOptions),
    image_url: logoUrl(record.image),
    directions: record.directions ?? null,
    schedule: {
      recurring: flag(record.isRecurring),
      start_date: record.startDate ?? null,
      end_date: record.endDate ?? null,
      start_time: record.startTime ?? null,
      end_time: record.endTime ?? null,
      timezone: record.timezone ?? null,
      times_of_day: record.timesOfDay ?? [],
      expected_time: record.expectedTime ?? null,
      commitment: record.commitmentDetails ?? null,
    },
    requirements: {
      age: record.ageRequirement ?? null,
      other: record.otherRequirements ?? null,
      background_check: flag(record.backgroundCheckRequired),
      drivers_license: flag(record.driversLicenseRequired),
      orientation: flag(record.orientationRequired),
      fee_required: flag(record.feeRequired),
      fee_amount: record.feeAmount ?? null,
    },
    welcome: {
      groups: flag(record.welcomeGroups),
      families: flag(record.welcomeFamilies),
      international: flag(record.welcomeIntl),
      teens: flag(record.welcomeTeens),
      age_55_plus: flag(record.welcomeAge55Plus),
      private_corp_groups: flag(record.welcomePrivateCorpGroups),
    },
    support: {
      stipend: flag(record.detailsStipendProvided),
      training: flag(record.detailsTrainingProvided),
      housing: flag(record.detailsHousingAvailable),
      cultural_support: flag(record.detailsCulturalSupport),
      academic_credit: flag(record.detailsAcademicCreditAvailable),
      wheelchair_accessible: flag(record.detailsWheelchairAccessible),
    },
    volunteers_needed: record.numVolunteersNeeded ?? null,
    application: application(record),
    functions: record.functions ?? [],
    areas_of_focus: record.areasOfFocus ?? [],
  };
}
