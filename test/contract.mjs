// Offline hermetic HTTP contract suite. Spawns server.mjs with PORT=0 and a
// test-only fetch preload (test/mock-fetch.mjs) so no live network is touched.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENDPOINTS } from '../handler.mjs';

// Must match the deterministic triggers in test/mock-fetch.mjs.
const FIXTURE_JOB_ID = '0123456789abcdef0123456789abcdef';
const FIXTURE_ORG_ID = 'fedcba9876543210fedcba9876543210';
const MISSING_JOB_ID = 'f'.repeat(32);
const ERROR_JOB_ID = 'e'.repeat(32);
const INVALID_JOB_ID = 'd'.repeat(32);

const ROOT = fileURLToPath(new URL('..', import.meta.url));

let passed = 0;

async function check(label, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    throw new Error(`${label}: ${err.message}`);
  }
}

function startServer(child) {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const fail = (message) => {
      clearTimeout(timer);
      reject(new Error(`${message}\nstdout: ${stdout.trim()}\nstderr: ${stderr.trim()}`));
    };
    const timer = setTimeout(() => fail('server did not log its bound port within 10s'), 10_000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const match = /idealist free stand-in on http:\/\/127\.0\.0\.1:(\d+) \((\d+) endpoints\)/.exec(stdout);
      if (match && Number(match[1]) > 0) {
        clearTimeout(timer);
        resolve({ baseUrl: `http://127.0.0.1:${match[1]}`, endpointCount: Number(match[2]) });
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (err) => fail(`failed to spawn server: ${err.message}`));
    child.on('exit', (code, signal) => fail(`server exited before listen (code=${code}, signal=${signal})`));
  });
}

let child;
let baseUrl = '';

const request = async (urlPath, { method = 'GET', body, headers = {} } = {}) => {
  const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, headers: res.headers, text, json };
};

const postRun = (body) =>
  request('/v1/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const search = (input) => postRun({ endpoint: 'idealist--~search_jobs', input });
const jobDetail = (input) => postRun({ endpoint: 'idealist--~get_job_detail', input });

function expectError(res, status, code) {
  assert.equal(res.status, status, `expected HTTP ${status}, got ${res.status}: ${res.text}`);
  assert.equal(res.json?.ok, false, `error body ok must be false: ${res.text}`);
  assert.equal(typeof res.json?.error?.code, 'string', `error.code must be a string: ${res.text}`);
  assert.ok(res.json.error.code.length > 0, 'error.code must be non-empty');
  assert.equal(typeof res.json?.error?.message, 'string', `error.message must be a string: ${res.text}`);
  assert.ok(res.json.error.message.length > 0, 'error.message must be non-empty');
  if (code) assert.equal(res.json.error.code, code);
  return res.json.error;
}

function expectOk(res, endpoint) {
  assert.equal(res.status, 200, `expected HTTP 200, got ${res.status}: ${res.text}`);
  assert.equal(res.json?.ok, true, `success body ok must be true: ${res.text}`);
  assert.equal(res.json?.endpoint, endpoint);
  assert.ok(res.json.data && typeof res.json.data === 'object', 'success body must carry data');
  return res.json.data;
}

try {
  child = spawn(
    process.execPath,
    ['--import', path.join(ROOT, 'test/mock-fetch.mjs'), path.join(ROOT, 'server.mjs')],
    { cwd: ROOT, env: { ...process.env, PORT: '0', HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  const started = await startServer(child);
  baseUrl = started.baseUrl;
  assert.equal(started.endpointCount, ENDPOINTS.length, 'startup log must report the endpoint count');

  await check('GET /health -> 200 {ok:true}', async () => {
    const res = await request('/health');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
    assert.deepEqual(res.json, { ok: true });
  });

  await check('GET /openapi.json -> OpenAPI 3.0.3 with one POST path per endpoint', async () => {
    const res = await request('/openapi.json');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^application\/json/);
    const doc = res.json;
    assert.equal(doc.openapi, '3.0.3');
    assert.equal(ENDPOINTS.length, 9);
    const keys = Object.keys(doc.paths);
    assert.equal(keys.length, ENDPOINTS.length);
    assert.deepEqual([...keys].sort(), ENDPOINTS.map((e) => `/${e.id}`).sort());
    for (const e of ENDPOINTS) {
      const pathItem = doc.paths[`/${e.id}`];
      assert.ok(pathItem, `missing path /${e.id}`);
      assert.deepEqual(Object.keys(pathItem), ['post'], `path /${e.id} must define only POST`);
      const op = pathItem.post;
      assert.equal(op.operationId, e.id);
      assert.deepEqual(op.requestBody?.content?.['application/json']?.schema, e.input);
    }
  });

  await check('unknown routes -> 404 not_found', async () => {
    expectError(await request('/nope'), 404, 'not_found');
    expectError(await request('/v1/run'), 404, 'not_found');
  });

  await check('POST /v1/run malformed, non-object or missing endpoint -> 400 invalid_body', async () => {
    expectError(await postRun('{not json'), 400, 'invalid_body');
    expectError(await postRun(JSON.stringify(null)), 400, 'invalid_body');
    expectError(await postRun(JSON.stringify([])), 400, 'invalid_body');
    expectError(await postRun(JSON.stringify('x')), 400, 'invalid_body');
    expectError(await postRun({}), 400, 'invalid_body');
    expectError(await postRun({ endpoint: 42, input: {} }), 400, 'invalid_body');
  });

  await check('unknown endpoint -> 404 not_found', async () => {
    expectError(await postRun({ endpoint: 'idealist--~nope', input: {} }), 404, 'not_found');
  });

  await check('body over 1,000,000 bytes -> 400 invalid_body', async () => {
    const body = `{"endpoint":"idealist--~search_jobs","input":{"q":"${'a'.repeat(1_000_000)}"}}`;
    assert.ok(Buffer.byteLength(body) > 1_000_000);
    const err = expectError(await postRun(body), 400, 'invalid_body');
    assert.match(err.message, /1,000,000 bytes/);
  });

  await check('handler validation runs before any upstream fetch -> 400 invalid_input', async () => {
    expectError(await search({ page: 50 }), 400, 'invalid_input');
    expectError(await search({ page: -1 }), 400, 'invalid_input');
    expectError(await search({ job_type: 'BOGUS' }), 400, 'invalid_input');
    expectError(await search({ location: 'not-a-coordinate' }), 400, 'invalid_input');
    expectError(await jobDetail({ id: 'not-a-32-hex-id' }), 400, 'invalid_input');
  });

  await check('search_jobs returns the mocked hit through the HTTP envelope', async () => {
    const res = await search({ q: 'manager', page: 0 });
    const data = expectOk(res, 'idealist--~search_jobs');
    assert.deepEqual(Object.keys(data).sort(), ['hits', 'page', 'pages', 'query', 'total']);
    assert.equal(data.query, 'manager');
    assert.equal(data.page, 0);
    assert.equal(data.total, 1);
    assert.equal(data.pages, 1);
    assert.equal(data.hits.length, 1);
    const hit = data.hits[0];
    assert.equal(hit.id, FIXTURE_JOB_ID);
    assert.equal(hit.name, 'Program Manager');
    assert.equal(hit.org_id, FIXTURE_ORG_ID);
    assert.equal(hit.org_name, 'Example Nonprofit');
    assert.deepEqual(hit.job_types, ['FULL_TIME']);
    assert.deepEqual(hit.salary, { min: 60000, max: 70000, currency: 'USD', period: 'YEARLY', details: null });
    assert.equal(hit.url, `https://www.idealist.org/en/job/${FIXTURE_JOB_ID}`);
    assert.equal(hit.published_at, new Date(1767225600 * 1000).toISOString());
  });

  await check('get_job_detail returns the mocked loader record', async () => {
    const res = await jobDetail({ id: FIXTURE_JOB_ID });
    const data = expectOk(res, 'idealist--~get_job_detail');
    assert.equal(data.id, FIXTURE_JOB_ID);
    assert.equal(data.name, 'Program Manager');
    assert.equal(data.url, `https://www.idealist.org/en/job/${FIXTURE_JOB_ID}`);
    assert.equal(data.active, true);
    assert.equal(data.org.id, FIXTURE_ORG_ID);
    assert.equal(data.org.name, 'Example Nonprofit');
    assert.equal(data.description_html, '<p>Lead community programs.</p>');
    assert.equal(data.description_text, 'Lead community programs.');
    assert.equal(data.benefits_html, '<p>Health insurance.</p>');
    assert.equal(data.benefits_text, 'Health insurance.');
    assert.deepEqual(data.salary, { min: 60000, max: 70000, currency: 'USD', period: 'YEARLY', details: 'Based on experience' });
    assert.equal(data.application.url, 'https://example.org/apply');
    assert.equal(data.location_type, 'HYBRID');
    assert.equal(data.job_flags.full_time, true);
  });

  await check('detail 404 -> 404 not_found', async () => {
    expectError(await jobDetail({ id: MISSING_JOB_ID }), 404, 'not_found');
  });

  await check('upstream failures map to 502 with handler codes', async () => {
    expectError(await search({ q: 'upstream_error' }), 502, 'upstream_error');
    // Invalid JSON from Algolia makes res.json() reject with a plain SyntaxError,
    // which the server's 502 fallback labels upstream_error.
    expectError(await search({ q: 'upstream_invalid' }), 502, 'upstream_error');
    expectError(await jobDetail({ id: ERROR_JOB_ID }), 502, 'upstream_error');
    // A detail page without loader stream data is the handler's upstream_invalid.
    expectError(await jobDetail({ id: INVALID_JOB_ID }), 502, 'upstream_invalid');
  });

  console.log('contract ok');
} catch (err) {
  console.error(`FAIL ${err.message}`);
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill();
    await new Promise((resolve) => child.once('exit', resolve));
  }
}
