// Offline unit tests for detail transport, cache and error mapping.
import assert from 'node:assert/strict';
import { ToolError, decodeLoader, fetchRecord, algoliaSearch } from '../endpoints/_lib.mjs';

let passed = 0;
async function check(label, fn) {
  try {
    await fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL ${label}\n  ${err.stack || err.message}`);
    process.exit(1);
  }
}

async function withFetch(mock, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = mock;
  try {
    return await fn();
  } finally {
    globalThis.fetch = real;
  }
}

async function expectToolError(fn, code, message) {
  let err;
  try {
    await fn();
  } catch (e) {
    err = e;
  }
  assert.ok(err instanceof ToolError, `expected ToolError, got ${err}`);
  assert.equal(err.code, code);
  if (message) assert.equal(err.message, message);
  return err;
}

// Flat React Router single-fetch loader token array for one JOB record.
function tokensForJob(id) {
  return [
    { _1: 2 },
    'loaderData',
    { _3: 4 },
    'routes/job',
    { _5: 6, _7: 8 },
    'type',
    'JOB',
    'job',
    { _9: 10, _11: 12 },
    'id',
    id,
    'url',
    { _13: 14 },
    'en',
    `/en/job/${id}`,
  ];
}

function htmlForJob(id) {
  const data = JSON.stringify(tokensForJob(id));
  return `<html><script>streamController.enqueue(${JSON.stringify(data)})</script></html>`;
}

await check('decodeLoader rejects malformed outer JSON and non-array tokens', async () => {
  const malformed = `<script>streamController.enqueue(${JSON.stringify('{not json')})</script>`;
  await expectToolError(() => decodeLoader(malformed), 'upstream_invalid', 'page server data was not valid JSON');
  const nonArray = `<script>streamController.enqueue(${JSON.stringify(JSON.stringify({ loaderData: {} }))})</script>`;
  await expectToolError(() => decodeLoader(nonArray), 'upstream_invalid', 'page server data was not valid JSON');
});

await check('fetchRecord single-flights concurrent URLs, caches hits, and does not cache failures', async () => {
  const id = 'a'.repeat(32);
  const calls = [];
  await withFetch(
    async (url) => {
      calls.push(String(url));
      return new Response(htmlForJob(id), { status: 200 });
    },
    async () => {
      const [a, b] = await Promise.all([fetchRecord('job', id), fetchRecord('job', id)]);
      assert.equal(calls.length, 1);
      assert.equal(a.record.id, id);
      assert.equal(b.record.id, id);
      assert.equal(a.url, `https://www.idealist.org/en/job/${id}`);
      const c = await fetchRecord('job', id);
      assert.equal(calls.length, 1);
      assert.equal(c.record.id, id);
    },
  );

  const failId = 'b'.repeat(32);
  const failCalls = [];
  let shouldFail = true;
  await withFetch(
    async (url) => {
      failCalls.push(String(url));
      if (shouldFail) return new Response('nope', { status: 500 });
      return new Response(htmlForJob(failId), { status: 200 });
    },
    async () => {
      await expectToolError(() => fetchRecord('job', failId), 'upstream_error', 'upstream responded 500');
      shouldFail = false;
      const record = await fetchRecord('job', failId);
      assert.equal(failCalls.length, 2);
      assert.equal(record.record.id, failId);
    },
  );
});

await check('detail timeout maps to upstream_error', async () => {
  const id = 'f'.repeat(32);
  await withFetch(
    async () => {
      const err = new Error('timed out');
      err.name = 'TimeoutError';
      throw err;
    },
    async () => {
      await expectToolError(() => fetchRecord('job', id), 'upstream_error', 'upstream request timed out');
    },
  );
});

await check('detail cache stays bounded, evicts LRU, and expires after 5 minutes', async () => {
  const ids = Array.from({ length: 101 }, (_, i) => `c${i.toString(16).padStart(31, '0')}`);
  const base = 1_700_000_000_000;
  const realNow = Date.now;
  Date.now = () => base;
  const calls = [];
  try {
    await withFetch(
      async (url) => {
        const id = String(url).split('/').pop();
        calls.push(id);
        return new Response(htmlForJob(id), { status: 200 });
      },
      async () => {
        for (let i = 0; i < 100; i++) await fetchRecord('job', ids[i]);
        assert.equal(calls.length, 100);
        await fetchRecord('job', ids[0]);
        assert.equal(calls.length, 100, 'touching the oldest entry must be a cache hit');
        await fetchRecord('job', ids[100]);
        assert.equal(calls.length, 101);
        await fetchRecord('job', ids[0]);
        assert.equal(calls.length, 101, 'recency-refreshed entry must survive eviction');
        await fetchRecord('job', ids[1]);
        assert.equal(calls.length, 102, 'next-oldest entry must be evicted instead');
        Date.now = () => base + 5 * 60_000 + 1;
        await fetchRecord('job', ids[2]);
        assert.equal(calls.length, 103, 'entry older than 5 min must be refetched');
        await fetchRecord('job', ids[2]);
        assert.equal(calls.length, 103);
      },
    );
  } finally {
    Date.now = realNow;
  }
});

await check('oversized detail responses reject while reading', async () => {
  const clId = 'd'.repeat(32);
  const streamId = 'e'.repeat(32);
  const chunk = new Uint8Array(1_000_000).fill(120);
  await withFetch(
    async (url) => {
      const id = String(url).split('/').pop();
      if (id === clId) return { ok: true, status: 200, headers: new Headers({ 'content-length': '4000001' }), body: null };
      let sent = 0;
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        body: new ReadableStream({
          pull(controller) {
            if (sent++ < 5) controller.enqueue(chunk);
            else controller.close();
          },
        }),
      };
    },
    async () => {
      await expectToolError(() => fetchRecord('job', clId), 'upstream_invalid', 'upstream response exceeded 4 MB');
      await expectToolError(() => fetchRecord('job', streamId), 'upstream_invalid', 'upstream response exceeded 4 MB');
    },
  );
});

await check('algolia errors map to typed ToolErrors', async () => {
  for (const name of ['TimeoutError', 'AbortError']) {
    await withFetch(
      async () => {
        const err = new Error('aborted');
        err.name = name;
        throw err;
      },
      async () => {
        await expectToolError(() => algoliaSearch({ query: 'x' }), 'upstream_error', 'search upstream request timed out');
      },
    );
  }
  await withFetch(
    async () => new Response('nope', { status: 503 }),
    async () => {
      await expectToolError(() => algoliaSearch({ query: 'x' }), 'upstream_error', 'search upstream responded 503');
    },
  );
  await withFetch(
    async () => new Response('not json', { status: 200 }),
    async () => {
      await expectToolError(() => algoliaSearch({ query: 'x' }), 'upstream_invalid', 'search upstream returned invalid JSON');
    },
  );
});

console.log('unit ok');
