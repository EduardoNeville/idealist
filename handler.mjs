// Free stand-in for the paid `idealist` catalog rows, in the shape Openoid's
// free-data loader expects. Each row runs a native handler instead of calling a
// paid upstream: the site's own public Algolia index for search, and the
// public detail page's React Router loader data for one record (see SCOUT.md).
import * as searchJobs from './endpoints/search-jobs.mjs';
import * as searchInternships from './endpoints/search-internships.mjs';
import * as searchVolunteerOpportunities from './endpoints/search-volunteer-opportunities.mjs';
import * as searchOrganizations from './endpoints/search-organizations.mjs';
import * as getJobDetail from './endpoints/get-job-detail.mjs';
import * as getInternshipDetail from './endpoints/get-internship-detail.mjs';
import * as getVolunteerOpportunityDetail from './endpoints/get-volunteer-opportunity-detail.mjs';
import * as getOrganizationDetail from './endpoints/get-organization-detail.mjs';
import * as getOrganizationListings from './endpoints/get-organization-listings.mjs';

export { ToolError } from './endpoints/_lib.mjs';

export const PROVIDER = {
  id: 'idealist',
  name: 'Idealist',
  description:
    'Nonprofit and social-impact jobs, internships, volunteer opportunities and organization profiles from Idealist, read from the public site. No key, no markup.',
  url: 'https://www.idealist.org',
  docs_url: 'https://www.idealist.org/en/jobs',
};

const TAGS = ['free', 'no-markup', 'jobs'];

const modules = [
  searchJobs,
  searchInternships,
  searchVolunteerOpportunities,
  searchOrganizations,
  getJobDetail,
  getInternshipDetail,
  getVolunteerOpportunityDetail,
  getOrganizationDetail,
  getOrganizationListings,
];

export const ENDPOINTS = modules.map(({ endpoint }) => ({
  id: endpoint.id,
  provider: PROVIDER.id,
  name: endpoint.name,
  description: endpoint.description,
  price_micros: 0,
  category: 'jobs',
  tags: TAGS,
  handler: endpoint.id,
  input: endpoint.input,
}));

export const HANDLERS = Object.fromEntries(modules.map(({ endpoint, run }) => [endpoint.id, run]));
