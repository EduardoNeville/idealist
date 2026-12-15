// Live smoke test: exercises every handler against the real origin once.
// Search first, then feed discovered ids into the detail handlers, so the
// documented drill-down contract is what gets asserted.
import assert from 'node:assert/strict';
import { HANDLERS } from '../handler.mjs';

let passed = 0;
async function check(label, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL ${label}\n  ${err.message}`);
    process.exit(1);
  }
}

const isId = (v) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v);
const isHtml = (v) => typeof v === 'string' && v.trimStart().startsWith('<');
const isInt = (v) => Number.isInteger(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const idOrNull = (v) => v === null || isId(v);

// One call per endpoint; the org page is cached in _lib so org detail and org
// listings in this run cost a single 120-200 KB fetch.
const jobs = await HANDLERS['idealist--~search_jobs']({ q: 'manager' });
await check('search_jobs returns typed, paginated hits', () => {
  assert.equal(jobs.query, 'manager');
  assert.ok(isInt(jobs.total) && jobs.total > 0, 'total must be a positive integer');
  assert.ok(isInt(jobs.page) && isInt(jobs.pages));
  assert.ok(Array.isArray(jobs.hits) && jobs.hits.length > 0);
  assert.ok(jobs.total >= jobs.hits.length);
  for (const h of jobs.hits) {
    assert.ok(isId(h.id), `id not 32-hex: ${h.id}`);
    assert.ok(isStr(h.name));
    assert.ok(idOrNull(h.org_id));
    assert.ok(Array.isArray(h.job_types) && Array.isArray(h.areas_of_focus) && Array.isArray(h.functions));
    assert.ok(h.url === null || h.url.startsWith('https://www.idealist.org/'));
    assert.ok(h.published_at === null || !Number.isNaN(Date.parse(h.published_at)));
    assert.ok(
      h.salary === null ||
        ((h.salary.min === null || typeof h.salary.min === 'number') && (h.salary.max === null || typeof h.salary.max === 'number') && (h.salary.currency === null || isStr(h.salary.currency))),
      'salary must be null or a typed range',
    );
  }
});
const jobHit = jobs.hits[0];

const job = await HANDLERS['idealist--~get_job_detail']({ id: jobHit.id });
await check('get_job_detail matches the searched id with HTML description', () => {
  assert.equal(job.id, jobHit.id);
  assert.ok(isStr(job.name));
  assert.ok(isHtml(job.description_html), 'description_html must be HTML');
  assert.ok(isStr(job.description_text), 'description_text must be a rendering');
  assert.ok(job.org && isId(job.org.id) && isStr(job.org.name), 'org must be an object with an id and name');
  assert.equal(typeof job.active, 'boolean');
  assert.ok(job.application && typeof job.application === 'object');
  assert.ok(job.address === null || typeof job.address === 'object');
  assert.ok(job.remote === null || typeof job.remote.location_type !== 'undefined');
});

const internships = await HANDLERS['idealist--~search_internships']({});
await check('search_internships returns typed hits', () => {
  assert.ok(isInt(internships.total) && internships.total > 0);
  assert.ok(Array.isArray(internships.hits) && internships.hits.length > 0);
  assert.ok(internships.total >= internships.hits.length);
  for (const h of internships.hits) {
    assert.ok(isId(h.id));
    assert.ok(isStr(h.name));
    assert.ok(h.payment === null || isStr(h.payment));
  }
});

const internship = await HANDLERS['idealist--~get_internship_detail']({ id: internships.hits[0].id });
await check('get_internship_detail matches the searched id', () => {
  assert.equal(internship.id, internships.hits[0].id);
  assert.ok(isHtml(internship.description_html));
  assert.ok(isStr(internship.description_text));
  assert.ok(internship.org && isId(internship.org.id));
  assert.equal(typeof internship.academic_credit, 'boolean');
});

const volops = await HANDLERS['idealist--~search_volunteer_opportunities']({ q: 'volunteer' });
await check('search_volunteer_opportunities returns typed hits', () => {
  assert.ok(isInt(volops.total) && volops.total > 0);
  assert.ok(Array.isArray(volops.hits) && volops.hits.length > 0);
  for (const h of volops.hits) {
    assert.ok(isId(h.id));
    assert.ok(isStr(h.name));
    assert.ok(Array.isArray(h.welcome));
    assert.equal(typeof h.can_be_done_in_a_day, 'boolean');
  }
});
const volopHit = volops.hits[0];

const volop = await HANDLERS['idealist--~get_volunteer_opportunity_detail']({ id: volopHit.id });
await check('get_volunteer_opportunity_detail matches the searched id', () => {
  assert.equal(volop.id, volopHit.id);
  assert.ok(isHtml(volop.description_html));
  assert.ok(isStr(volop.description_text));
  assert.ok(volop.org && isId(volop.org.id));
  for (const key of ['schedule', 'requirements', 'welcome', 'support']) assert.equal(typeof volop[key], 'object');
  assert.equal(typeof volop.schedule.recurring, 'boolean');
});

const orgs = await HANDLERS['idealist--~search_organizations']({ q: 'foundation' });
await check('search_organizations returns typed hits', () => {
  assert.ok(isInt(orgs.total) && orgs.total > 0);
  assert.ok(Array.isArray(orgs.hits) && orgs.hits.length > 0);
  for (const h of orgs.hits) {
    assert.ok(isId(h.id));
    assert.ok(isStr(h.name));
    assert.equal(typeof h.hiring, 'boolean');
    assert.ok(Array.isArray(h.areas_of_focus));
  }
});

// B_CORP / SOCIAL_ENTERPRISE are in the published contract but absent from the
// index's orgType facet; they must validate and come back empty, not error.
const bcorp = await HANDLERS['idealist--~search_organizations']({ q: 'foundation', org_type: 'B_CORP' });
await check('search_organizations B_CORP validates and returns empty', () => {
  assert.equal(bcorp.total, 0);
  assert.deepEqual(bcorp.hits, []);
});

// The org behind the volunteer hit is the cheapest org that provably has listings.
const orgId = volopHit.org_id;
const org = await HANDLERS['idealist--~get_organization_detail']({ id: orgId });
await check('get_organization_detail returns integer counts', () => {
  assert.equal(org.id, orgId);
  assert.ok(isStr(org.name));
  for (const [k, v] of Object.entries(org.counts)) assert.ok(isInt(v) && v >= 0, `counts.${k} must be an integer`);
  assert.ok(org.counts.volops + org.counts.jobs + org.counts.internships >= 1);
  assert.ok(Array.isArray(org.links));
});

const listings = await HANDLERS['idealist--~get_organization_listings']({ org_id: orgId });
await check('get_organization_listings has four arrays and a consistent total', () => {
  assert.equal(listings.org.id, orgId);
  const { jobs: j, internships: i, volops: v, events: e } = listings.listings;
  for (const [k, arr] of Object.entries({ jobs: j, internships: i, volops: v, events: e })) assert.ok(Array.isArray(arr), `listings.${k} must be an array`);
  // The org page renders at most 20 rows per type, so counts (upstream active
  // totals) can exceed the arrays; total is the upstream total, as advertised.
  assert.equal(listings.total, listings.counts.jobs + listings.counts.internships + listings.counts.volops + listings.counts.events);
  assert.ok(j.length <= listings.counts.jobs && i.length <= listings.counts.internships, 'arrays cannot exceed counts');
  assert.ok(v.length <= listings.counts.volops && e.length <= listings.counts.events, 'arrays cannot exceed counts');
  assert.ok(listings.total >= 1);
  for (const row of [...j, ...i, ...v, ...e]) {
    assert.ok(isId(row.id));
    assert.ok(isStr(row.name));
    assert.equal(typeof row.active, 'boolean');
  }
});

console.log(`${passed} ok`);
