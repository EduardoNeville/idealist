// Shared helpers for the idealist free stand-in. Node 22 built-ins only.
//
// Two upstreams, both anonymous and read-only:
//   1. The site's own Algolia index, queried with the search-only key that
//      every page ships in `window.Idealist.config.algolia` (search pages).
//   2. The public HTML page of one record, whose React Router single-fetch
//      stream carries the record as typed JSON (detail pages).
// There is no SSRF surface: both hosts are constants and caller input can only
// become a 32-hex id, an enum value or a number inside an Algolia body.

export class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const ORIGIN = 'https://www.idealist.org';
const UA = 'OpenoidFree/0.1 (+https://openoid.eduardoneville.com; free idealist stand-in)';
const TTL_MS = 5 * 60_000;
const CACHE_MAX = 100;
const cache = new Map();
const inflight = new Map();

const isTimeout = (err) => err?.name === 'TimeoutError' || err?.name === 'AbortError';
const upstreamFailure = (err, timeoutMessage) =>
  err instanceof ToolError ? err : new ToolError('upstream_error', isTimeout(err) ? timeoutMessage : err?.message || 'upstream request failed');

async function readBody(res, maxBytes) {
  const length = res.headers?.get?.('content-length');
  if (length != null && Number(length) > maxBytes) {
    try {
      await res.body?.cancel?.();
    } catch {}
    throw new ToolError('upstream_invalid', 'upstream response exceeded 4 MB');
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        try {
          await reader.cancel();
        } catch {}
        throw new ToolError('upstream_invalid', 'upstream response exceeded 4 MB');
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

// One request per handler call; the short cache stops the smoke test and
// repeat callers from re-fetching the same 120-200 KB page.
async function fetchText(url, { accept, timeoutMs, maxBytes }) {
  let res;
  try {
    res = await fetch(url, { headers: { 'user-agent': UA, accept, 'accept-language': 'en' }, signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  } catch (err) {
    throw upstreamFailure(err, 'upstream request timed out');
  }
  if (!res.ok) throw new ToolError(res.status === 404 ? 'not_found' : 'upstream_error', `upstream responded ${res.status}`);
  let body;
  try {
    body = await readBody(res, maxBytes);
  } catch (err) {
    throw upstreamFailure(err, 'upstream request timed out');
  }
  const now = Date.now();
  // A long-lived server must not keep every detail page it ever fetched.
  if (cache.size >= CACHE_MAX) {
    for (const [k, v] of cache) if (now - v.at >= TTL_MS) cache.delete(k);
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  cache.set(url, { at: now, body });
  return body;
}

async function getText(url, { accept = 'text/html,application/json;q=0.9,*/*;q=0.8', timeoutMs = 20_000, maxBytes = 4_000_000 } = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) {
    cache.delete(url);
    cache.set(url, hit); // recency refresh keeps the original fetched-at for TTL
    return hit.body;
  }
  if (hit) cache.delete(url);
  let pending = inflight.get(url);
  if (!pending) {
    pending = fetchText(url, { accept, timeoutMs, maxBytes });
    if (inflight.size < CACHE_MAX) {
      inflight.set(url, pending);
      pending.then(() => inflight.delete(url), () => inflight.delete(url));
    }
  }
  return pending;
}

export function assertId(value, label = 'id') {
  const s = String(value ?? '').trim().toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(s)) throw new ToolError('invalid_input', `${label} must be a 32-character Idealist id (objectID from a search hit)`);
  return s;
}

const asEnum = (value, allowed, field) => {
  if (value == null || value === '') return null;
  const s = String(value).trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (!allowed.includes(s)) throw new ToolError('invalid_input', `${field} must be one of ${allowed.join(', ')}`);
  return s;
};
export const LOCATION_TYPE = ['ONSITE', 'REMOTE', 'HYBRID'];
export const JOB_TYPE = ['FULL_TIME', 'PART_TIME', 'TEMPORARY', 'CONTRACT'];
export const ORG_TYPE = ['NONPROFIT', 'CORPORATION', 'GOVERNMENT', 'CONSULTANT', 'COMMUNITY', 'RECRUITER', 'GROUP', 'SOCIAL_ENTERPRISE', 'B_CORP'];
// The paid listing promises these; the index's areasOfFocus facet is wider, so
// this is the measured 57-value facet list (both FINANCIAL_LITERACY spellings
// exist upstream).
export const CAUSE_AREA = ['AGRICULTURE', 'ANIMALS', 'ARTS_MUSIC', 'CHILDREN_YOUTH', 'CIVIC_ENGAGEMENT', 'CLIMATE_CHANGE', 'COMMUNICATIONS_ACCESS', 'COMMUNITY_DEVELOPMENT', 'CONFLICT_RESOLUTION', 'CONSUMER_PROTECTION', 'CRIME_SAFETY', 'DISABILITY', 'DISASTER_RELIEF', 'ECONOMIC_DEVELOPMENT', 'EDUCATION', 'ENERGY', 'ENTREPRENEURSHIP', 'ENVIRONMENT', 'FAMILY', 'FINANCIAL_LITERACY_PERSONAL_FI', 'FINANCIAL_LITERACY_PERSONAL_FINANCE', 'HEALTH_MEDICINE', 'HOUSING_HOMELESSNESS', 'HUMAN_RIGHTS_CIVIL_LIBERTIES', 'HUNGER_FOOD_SECURITY', 'IMMIGRANTS_OR_REFUGEES', 'INTERNATIONAL_RELATIONS', 'JOB_WORKPLACE', 'LEGAL_ASSISTANCE', 'LGBTQ', 'MEDIA', 'MEN', 'MENTAL_HEALTH', 'MICROFINANCE', 'PHILANTHROPY', 'POLICY', 'POVERTY', 'PRISON_REFORM', 'RACE_ETHNICITY', 'RELIGION_SPIRITUALITY', 'REPRODUCTIVE_HEALTH_RIGHTS', 'RESEARCH_SOCIAL_SCIENCE', 'RURAL_AREAS', 'SCIENCE_TECHNOLOGY', 'SENIORS_RETIREMENT', 'SEXUAL_ABUSE_HUMAN_TRAFFICKING', 'SPORTS_RECREATION', 'SUBSTANCE_ABUSE_ADDICTION', 'TRANSPARENCY_OVERSIGHT', 'TRANSPORTATION', 'TRAVEL_HOSPITALITY', 'URBAN_AREAS', 'VETERANS', 'VICTIM_SUPPORT', 'VOLUNTEERING', 'WATER_SANITATION', 'WOMEN'];
export const enumValue = asEnum;

export function latLng(value) {
  if (value == null || value === '') return null;
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(value));
  const lat = m && Number(m[1]);
  const lng = m && Number(m[2]);
  if (!m || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ToolError('invalid_input', "location must be 'latitude,longitude' (e.g. '40.7128,-74.0060')");
  return { lat, lng };
}

export function boundedInt(value, { field = 'value', min = 0, max = Number.MAX_SAFE_INTEGER, fallback = null } = {}) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new ToolError('invalid_input', `${field} must be an integer between ${min} and ${max}`);
  return n;
}

// ---------------------------------------------------------------- Algolia
// Public client credentials from the page's own config; anonymous, search-only.
export const ALGOLIA = { appId: 'NSV3AUESS7', apiKey: 'c2730ea10ab82787f2f3cc961e8c1e06', index: 'idealist7-production' };

const quote = (v) => `"${String(v).replace(/["\\]/g, '')}"`;
export const facet = (attribute, value) => `${attribute}:${quote(value)}`;
export const filters = (...parts) => parts.filter(Boolean).join(' AND ');

export async function algoliaSearch(params) {
  const url = `https://${ALGOLIA.appId}-dsn.algolia.net/1/indexes/${ALGOLIA.index}/query`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'x-algolia-application-id': ALGOLIA.appId, 'x-algolia-api-key': ALGOLIA.apiKey, 'content-type': 'application/json', 'user-agent': UA },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw upstreamFailure(err, 'search upstream request timed out');
  }
  if (!res.ok) throw new ToolError('upstream_error', `search upstream responded ${res.status}`);
  try {
    return await res.json();
  } catch (err) {
    if (isTimeout(err)) throw upstreamFailure(err, 'search upstream request timed out');
    throw new ToolError('upstream_invalid', 'search upstream returned invalid JSON');
  }
}

// `_highlightResult` is an Algolia rendering artefact, not part of the record.
export const cleanHit = (hit) => Object.fromEntries(Object.entries(hit).filter(([k]) => k !== '_highlightResult'));

export const pageMeta = (res, requestedPage) => ({
  total: res.nbHits ?? 0,
  page: res.page ?? requestedPage,
  pages: res.nbPages ?? 0,
});

// ---------------------------------------------------------------- page stream
// The page ships its loader data as one flat array of tokens; object maps hold
// `_<keyIndex>: <valueIndex>` and arrays hold value indices. Negative values
// are the format's own null/undefined constants (-5 is every one observed).
export function decodeLoader(html) {
  const chunks = [...String(html).matchAll(/streamController\.enqueue\(("(?:[^"\\]|\\.)*")\)/g)];
  if (!chunks.length) throw new ToolError('upstream_invalid', 'page did not include its server data');
  let data = '';
  for (const [, literal] of chunks) {
    try {
      data += JSON.parse(literal);
    } catch {
      throw new ToolError('upstream_invalid', 'page server data was not valid JSON');
    }
  }
  let tokens;
  try {
    tokens = JSON.parse(data);
  } catch {
    throw new ToolError('upstream_invalid', 'page server data was not valid JSON');
  }
  if (!Array.isArray(tokens)) throw new ToolError('upstream_invalid', 'page server data was not valid JSON');
  const value = (i, depth = 0) => {
    if (depth > 80 || typeof i !== 'number') return null;
    if (i < 0) return null;
    const token = tokens[i];
    if (token === undefined) return null;
    if (Array.isArray(token)) return token.map((x) => value(x, depth + 1));
    if (token && typeof token === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(token)) out[value(Number(k.slice(1)), depth + 1)] = value(v, depth + 1);
      return out;
    }
    return token;
  };
  return value(0) || {};
}

const KINDS = {
  job: { path: '/en/job', type: 'JOB', field: 'job', label: 'job' },
  internship: { path: '/en/internship', type: 'INTERNSHIP', field: 'internship', label: 'internship' },
  volop: { path: '/en/volunteer-opportunity', type: 'VOLOP', field: 'volop', label: 'volunteer opportunity' },
  org: { path: '/en/nonprofit', type: 'ORG', field: 'org', label: 'organization' },
};

// Slugless canonical paths 200 for every record; one fetch returns the typed
// record the site itself renders.
export async function fetchRecord(kind, id) {
  const spec = KINDS[kind];
  if (!spec) throw new ToolError('invalid_input', 'unknown record kind');
  const clean = assertId(id);
  const url = `${ORIGIN}${spec.path}/${clean}`;
  const html = await getText(url).catch((err) => {
    if (err.code === 'not_found') throw new ToolError('not_found', `no ${spec.label} with that id`);
    throw err;
  });
  const loader = decodeLoader(html).loaderData || {};
  for (const data of Object.values(loader)) {
    if (!data || typeof data !== 'object' || data.type !== spec.type) continue;
    const record = data[spec.field];
    // Soft 404s render the route with no record, so check the id survived.
    if (record && record.id === clean) return { record, url: typeUrl(record.url) };
  }
  throw new ToolError('not_found', `no ${spec.label} with that id`);
}

// ---------------------------------------------------------------- shaping
export const typeUrl = (urls, locale = 'en') => (urls && urls[locale] ? ORIGIN + urls[locale] : null);

export const logoUrl = (logo) => (logo && logo.handle ? `https://cdn.filestackcontent.com/${logo.handle}` : null);

// Descriptions arrive as authored HTML. Keep it, and offer text for matching.
export const plainText = (html) =>
  String(html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const address = (a) =>
  a && (a.full || a.city || a.country)
    ? { full: a.full ?? null, street: a.line1 ?? null, line2: a.line2 ?? null, city: a.city ?? null, state: a.state ?? null, state_code: a.stateCode ?? null, postal_code: a.zipcode ?? null, country: a.country ?? null, latitude: a.latitude ?? null, longitude: a.longitude ?? null }
    : null;

export const orgRef = (org) =>
  org
    ? { id: org.id ?? null, name: org.name ?? null, type: org.orgType ?? null, url: typeUrl(org.url), logo_url: logoUrl(org.logo), address: address(org.address) }
    : null;

export const remote = (r) =>
  r ? { location_type: r.locationType ?? null, zone: r.remoteZone ?? null, state: r.remoteState ?? null, country: r.remoteCountry ?? null } : null;

export const salary = (min, max, currency, period, details) =>
  min == null && max == null && details == null ? null : { min: min == null ? null : Number(min), max: max == null ? null : Number(max), currency: currency ?? null, period: period ?? null, details: details ?? null };

export const application = (r) => ({
  url: r.applyUrl ?? null,
  email: r.applyEmail ?? null,
  text_html: r.applyText ?? null,
  deadline: r.applicationDeadline ?? null,
  location_hidden: r.address?.locationHidden ?? null,
  attachments: (r.requestedAttachments || []).map((a) => ({
    label: a.label ?? null,
    type: a.type ?? null,
    required: a.isRequired === true,
    ...(a.options ? { options: a.options.map((o) => o.value) } : {}),
  })),
});

// Organization listing rows are already summaries; drop the parts that are
// unused so the shape stays stable across listing types.
export const listingRow = (row) => ({
  id: row.id,
  type: row.type,
  name: row.name,
  job_type: row.jobType ?? null,
  published_at: row.lastPublished ?? null,
  active: row.isPublished !== false,
  expires_at: row.expires ?? null,
  location_type: row.locationType ?? null,
  city: row.address?.city ?? null,
  state: row.address?.stateCode ?? null,
  country: row.address?.country ?? null,
  remote_zone: row.remoteZone ?? null,
  url: typeUrl(row.url),
});

export const unixIso = (seconds) => (typeof seconds === 'number' ? new Date(seconds * 1000).toISOString() : null);
