// Test-only preload: `node --import ./test/mock-fetch.mjs server.mjs` replaces
// globalThis.fetch in the spawned server so the contract suite never touches
// the live network. Deterministic triggers:
//   Algolia query "upstream_error"   -> HTTP 500
//   Algolia query "upstream_invalid" -> HTTP 200 with invalid JSON
//   detail id 0123456789abcdef0123456789abcdef -> 200 with a JOB loader record
//   detail id ffffffffffffffffffffffffffffffff -> 404
//   detail id eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee -> 500
//   detail id dddddddddddddddddddddddddddddddd -> 200 HTML without loader data

const FIXTURE_JOB_ID = '0123456789abcdef0123456789abcdef';
const FIXTURE_ORG_ID = 'fedcba9876543210fedcba9876543210';
const MISSING_JOB_ID = 'f'.repeat(32);
const ERROR_JOB_ID = 'e'.repeat(32);
const INVALID_JOB_ID = 'd'.repeat(32);

const searchHit = {
  objectID: FIXTURE_JOB_ID,
  name: 'Program Manager',
  orgID: FIXTURE_ORG_ID,
  orgName: 'Example Nonprofit',
  orgType: 'NONPROFIT',
  city: 'New York',
  state: 'NY',
  country: 'US',
  locationType: 'HYBRID',
  jobType: ['FULL_TIME'],
  salaryMinimum: 60000,
  salaryMaximum: 70000,
  salaryCurrency: 'USD',
  salaryPeriod: 'YEARLY',
  professionalLevel: 'MID_LEVEL',
  education: 'BACHELORS',
  areasOfFocus: ['EDUCATION'],
  functions: ['PROGRAM_MANAGEMENT'],
  published: 1767225600,
  url: { en: `/en/job/${FIXTURE_JOB_ID}` },
};

const searchResponse = { hits: [searchHit], nbHits: 1, page: 0, nbPages: 1 };

const jobRecord = {
  id: FIXTURE_JOB_ID,
  name: 'Program Manager',
  type: 'JOB',
  isPublished: true,
  isArchived: false,
  firstPublished: '2026-01-01T00:00:00.000Z',
  expires: '2026-12-31T00:00:00.000Z',
  org: {
    id: FIXTURE_ORG_ID,
    name: 'Example Nonprofit',
    orgType: 'NONPROFIT',
    url: { en: `/en/nonprofit/${FIXTURE_ORG_ID}` },
    logo: null,
    address: { full: '1 Main St, New York, NY', city: 'New York', state: 'NY', stateCode: 'NY', country: 'US' },
  },
  description: '<p>Lead community programs.</p>',
  benefits: '<p>Health insurance.</p>',
  applyUrl: 'https://example.org/apply',
  applyEmail: 'jobs@example.org',
  applyText: '<p>Send a resume.</p>',
  applicationDeadline: '2026-11-30T00:00:00.000Z',
  requestedAttachments: [{ label: 'Resume', type: 'RESUME', isRequired: true }],
  salaryMinimum: 60000,
  salaryMaximum: 70000,
  salaryCurrency: 'USD',
  salaryPeriod: 'YEARLY',
  salaryDetails: 'Based on experience',
  professionalLevel: 'MID_LEVEL',
  education: 'BACHELORS',
  languageProficiency: 'ENGLISH',
  isFullTime: true,
  isTemporary: false,
  isContract: false,
  address: {
    full: '1 Main St, New York, NY',
    line1: '1 Main St',
    city: 'New York',
    state: 'NY',
    stateCode: 'NY',
    zipcode: '10001',
    country: 'US',
    latitude: 40.7128,
    longitude: -74.006,
    locationHidden: false,
  },
  remoteOptions: { locationType: 'HYBRID', remoteZone: 'EASTERN', remoteState: 'NY', remoteCountry: 'US' },
  functions: ['PROGRAM_MANAGEMENT'],
  areasOfFocus: ['EDUCATION'],
  startDate: '2026-02-01',
  endDate: null,
  url: { en: `/en/job/${FIXTURE_JOB_ID}` },
};

// Mirrors _lib.decodeLoader's token stream: objects map `_<keyIndex>` to a
// value index, arrays hold value indices, and negative indices are null.
function encodeValue(value, tokens) {
  if (value === null || value === undefined) return -5;
  if (typeof value !== 'object') {
    tokens.push(value);
    return tokens.length - 1;
  }
  if (Array.isArray(value)) {
    const arr = [];
    tokens.push(arr);
    const index = tokens.length - 1;
    for (const item of value) arr.push(encodeValue(item, tokens));
    return index;
  }
  const map = {};
  tokens.push(map);
  const index = tokens.length - 1;
  for (const [key, val] of Object.entries(value)) {
    const keyIndex = encodeValue(key, tokens);
    map[`_${keyIndex}`] = encodeValue(val, tokens);
  }
  return index;
}

function loaderHtml(root) {
  const tokens = [];
  encodeValue(root, tokens);
  const stream = JSON.stringify(tokens);
  return `<!doctype html><html><body><script>window.__reactRouterContext.streamController.enqueue(${JSON.stringify(stream)});</script></body></html>`;
}

const jsonResponse = (value, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

const htmlResponse = (html) => new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });

globalThis.fetch = async (input, init = {}) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(href);

  if (url.hostname.endsWith('-dsn.algolia.net')) {
    const params = JSON.parse(init.body ?? '{}');
    if (params.query === 'upstream_error') return new Response('upstream failed', { status: 500 });
    if (params.query === 'upstream_invalid') return new Response('not json', { status: 200, headers: { 'content-type': 'application/json' } });
    return jsonResponse(searchResponse);
  }

  if (url.hostname === 'www.idealist.org') {
    const match = /^\/en\/(?:job|internship|volunteer-opportunity|nonprofit)\/([0-9a-f]{32})$/.exec(url.pathname);
    if (!match) return new Response('not found', { status: 404 });
    const id = match[1];
    if (id === FIXTURE_JOB_ID) {
      return htmlResponse(loaderHtml({ loaderData: { 'routes/job.$id': { type: 'JOB', job: jobRecord } } }));
    }
    if (id === MISSING_JOB_ID) return new Response('not found', { status: 404 });
    if (id === ERROR_JOB_ID) return new Response('upstream failed', { status: 500 });
    if (id === INVALID_JOB_ID) return htmlResponse('<html><body>no loader data</body></html>');
    return new Response('not found', { status: 404 });
  }

  return new Response(`unexpected upstream url: ${href}`, { status: 500 });
};
