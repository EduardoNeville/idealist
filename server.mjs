// HTTP surface for the free idealist stand-in. Node 22 built-ins only.
import { createServer } from 'node:http';
import { ENDPOINTS, HANDLERS, PROVIDER } from './handler.mjs';

const parsePort = (raw) => {
  const value = raw == null ? '' : raw.trim();
  if (value === '') return 8080;
  const port = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(port) || port > 65535) {
    throw new Error(`PORT must be an integer between 0 and 65535, got: ${raw}`);
  }
  return port;
};

const PORT = parsePort(process.env.PORT);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY = 1_000_000;

const STATUS = { invalid_input: 400, not_found: 404, unknown_endpoint: 404 };
const statusFor = (code) => STATUS[code] ?? 502;

const openapi = {
  openapi: '3.0.3',
  info: { title: `${PROVIDER.name} (free stand-in)`, version: '0.1.0', description: PROVIDER.description },
  servers: [{ url: `http://localhost:${PORT}` }],
  paths: Object.fromEntries(
    ENDPOINTS.map((e) => [
      `/${e.id}`,
      {
        post: {
          operationId: e.id,
          summary: e.name,
          description: e.description,
          requestBody: { required: true, content: { 'application/json': { schema: e.input } } },
          responses: { 200: { description: 'Handler result in { ok, endpoint, data }' } },
        },
      },
    ]),
  ),
};

const send = (res, status, body) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
};

const readBody = async (req) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      const err = new Error(`body must be at most ${MAX_BODY.toLocaleString('en-US')} bytes`);
      err.bodyTooLarge = true;
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
};

const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;

  if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true });
  if (req.method === 'GET' && path === '/openapi.json') return send(res, 200, openapi);
  if (!(req.method === 'POST' && path === '/v1/run')) return send(res, 404, { ok: false, error: { code: 'not_found', message: `no route for ${req.method} ${path}` } });

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (err) {
    const message = err.bodyTooLarge ? err.message : 'body must be JSON: { endpoint, input }';
    return send(res, 400, { ok: false, error: { code: 'invalid_body', message } });
  }
  if (!body || typeof body !== 'object' || typeof body.endpoint !== 'string') {
    return send(res, 400, { ok: false, error: { code: 'invalid_body', message: 'body must be JSON: { endpoint, input }' } });
  }
  const run = HANDLERS[body.endpoint];
  if (!run) return send(res, 404, { ok: false, error: { code: 'not_found', message: `unknown endpoint: ${body.endpoint}` } });
  const input = body.input && typeof body.input === 'object' ? body.input : {};
  try {
    return send(res, 200, { ok: true, endpoint: body.endpoint, data: await run(input) });
  } catch (err) {
    const code = err.code || 'upstream_error';
    return send(res, statusFor(code), { ok: false, error: { code, message: err.message || 'handler failed' } });
  }
});

server.listen(PORT, HOST, () => {
  const { port } = server.address();
  console.log(`idealist free stand-in on http://${HOST}:${port} (${ENDPOINTS.length} endpoints)`);
});
