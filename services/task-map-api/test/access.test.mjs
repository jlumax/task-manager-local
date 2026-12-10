import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccess } from '../src/access.mjs';
import { createMapServer } from '../src/server.mjs';
import { AnalysisError } from '../src/analysis.mjs';

const options = { secret: 'test-only-secret'.repeat(3) };
const config = { apiKey: 'server-only-secret', baseUrl: 'https://model.invalid', model: 'test' };
const body = JSON.stringify({ tasks: [{ id: 'a', title: '测试任务' }] });
const auth = (access, ip = 'one') => `Bearer ${access.issue(ip).token}`;
function store(t, config = {}) { const access = createAccess({ ...options, ...config }); t.after(() => access.close()); return access; }
async function serve(t, access, analyze, extra = {}) {
  const server = createMapServer({ access, config, analyze, ...extra });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  return (path, authorization, data = body, headers = {}) => fetch(`${url}${path}`, {
    method: path === '/usage' ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(authorization ? { authorization } : {}), ...headers },
    ...(path === '/usage' ? {} : { body: data }),
  });
}

test('credentials are required, tampered credentials fail, and sessions expire', (t) => {
  let now = Date.parse('2026-12-10T12:00:00+08:00');
  const access = store(t, { now: () => now });
  assert.throws(() => access.authenticate(''), { status: 401 });
  const header = auth(access);
  assert.ok(access.authenticate(header));
  assert.throws(() => access.authenticate(`${header.slice(0, -2)}xx`), { status: 401 });
  now += 31 * 86400000;
  assert.throws(() => access.authenticate(header), { status: 401 });
});

test('browser quota resets at Shanghai midnight and cannot be overspent', (t) => {
  let now = Date.parse('2026-12-10T23:59:59+08:00');
  const access = store(t, { dailyLimit: 1, now: () => now });
  const id = access.authenticate(auth(access));
  access.reserve(id, 'one');
  assert.equal(access.usage(id).remaining, 0);
  assert.equal(access.usage(id).resetsAt, Date.parse('2026-12-11T00:00:00+08:00'));
  assert.throws(() => access.reserve(id, 'one'), /次数已用完/);
  now += 1000;
  assert.equal(access.usage(id).remaining, 1);
});

test('new browser credentials cannot bypass the network or global budget', (t) => {
  const access = store(t, { networkLimit: 1, globalLimit: 2 });
  const first = access.authenticate(auth(access));
  access.reserve(first, 'one');
  const second = access.authenticate(auth(access));
  assert.throws(() => access.reserve(second, 'one'), /此网络/);
  access.reserve(second, 'two');
  assert.throws(() => access.reserve(first, 'three'), /服务额度/);
});

test('credential issuance is limited by network and failures refund only browser usage once', (t) => {
  const access = store(t, { sessionLimit: 1, networkLimit: 1 });
  const id = access.authenticate(auth(access));
  assert.throws(() => auth(access), /领取凭证较多/);
  const reservation = access.reserve(id, 'one');
  reservation.refund(); reservation.refund();
  assert.equal(access.usage(id).remaining, 3);
  assert.throws(() => access.reserve(id, 'one'), /此网络/);
});

test('usage and credentials survive a backend restart when the daily limit is reduced', () => {
  const dir = mkdtempSync(join(tmpdir(), 'map-access-'));
  const path = join(dir, 'access.sqlite');
  let access = createAccess({ ...options, path, dailyLimit: 20 });
  try {
    const header = auth(access);
    access.reserve(access.authenticate(header), 'one');
    access.close();
    access = createAccess({ ...options, path });
    assert.equal(access.usage(access.authenticate(header)).remaining, 2);
  } finally { access.close(); rmSync(dir, { recursive: true }); }
});

test('HTTP rejects anonymous and invalid requests without calling or charging the provider', async (t) => {
  const access = store(t);
  let calls = 0;
  const call = await serve(t, access, async () => { calls++; return { version: 1 }; });
  assert.equal((await call('/analyze')).status, 401);
  const session = await (await call('/session', '', '{}')).json();
  const header = `Bearer ${session.token}`;
  assert.equal((await call('/analyze', header, '{')).status, 400);
  const usage = await (await call('/usage', header)).json();
  assert.equal(usage.usage.remaining, 3);
  assert.equal(calls, 0);
});

test('HTTP enforces quotas, refunds failures, and returns safe errors with usage', async (t) => {
  const access = store(t, { dailyLimit: 1 });
  let fail = true;
  let calls = 0;
  const call = await serve(t, access, async () => {
    calls++;
    if (fail) throw new AnalysisError('模型暂不可用', 502);
    return { version: 1 };
  });
  const header = auth(access);
  const failure = await call('/analyze', header);
  assert.equal(failure.status, 502);
  assert.equal((await failure.json()).usage.remaining, 1);
  fail = false;
  const success = await (await call('/analyze', header)).json();
  assert.equal(success.usage.remaining, 0);
  assert.equal((await call('/analyze', header)).status, 429);
  assert.equal(calls, 2);
  assert.equal(JSON.stringify(success).includes(config.apiKey), false);
});

test('default daily quota allows three successful analyses and blocks the fourth before calling AI', async (t) => {
  const access = store(t);
  let calls = 0;
  const call = await serve(t, access, async () => { calls++; return { version: 1 }; });
  const header = auth(access);
  for (let i = 0; i < 3; i++) {
    const response = await call('/analyze', header);
    assert.equal(response.status, 200);
    const { usage } = await response.json();
    assert.equal(usage.limit, 3);
    assert.equal(usage.remaining, 2 - i);
  }
  const blocked = await call('/analyze', header);
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /次数已用完/);
  assert.equal(calls, 3);
});

test('CORS allows configured web origins and blocks other sites including preflight', async (t) => {
  const access = store(t);
  const call = await serve(t, access, async () => ({}));
  const session = await call('/session', '', '{}', { Origin: 'http://127.0.0.1:4179' });
  assert.equal(session.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:4179');
  assert.equal((await call('/session', '', '{}', { Origin: 'https://evil.invalid' })).status, 403);
  const url = session.url.replace('/session', '/analyze');
  const allowed = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:4179', 'Access-Control-Request-Headers': 'authorization,content-type' } });
  assert.equal(allowed.status, 204);
  assert.match(allowed.headers.get('Access-Control-Allow-Headers'), /Authorization/);
  assert.equal((await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://evil.invalid' } })).status, 403);
});

test('global concurrency cap and same-browser lock reject excess calls without charging', async (t) => {
  const access = store(t);
  let release, started;
  const wait = new Promise((resolve) => { release = resolve; });
  const entered = new Promise((resolve) => { started = resolve; });
  const call = await serve(t, access, async () => { started(); await wait; return {}; }, { maxConcurrent: 1 });
  t.after(() => release());
  const header = auth(access);
  const other = auth(access, 'two');
  const first = call('/analyze', header);
  await entered;
  assert.equal((await call('/analyze', header)).status, 429);
  assert.equal((await call('/analyze', other)).status, 429);
  assert.equal(access.usage(access.authenticate(other)).remaining, 3);
  release();
  assert.equal((await first).status, 200);
});

test('untrusted forwarding headers cannot reset network budgets', async (t) => {
  const access = store(t, { networkLimit: 1 });
  const call = await serve(t, access, async () => ({}));
  const header = auth(access);
  assert.equal((await call('/analyze', header, body, { 'X-Forwarded-For': '1.1.1.1' })).status, 200);
  assert.equal((await call('/analyze', header, body, { 'X-Forwarded-For': '2.2.2.2' })).status, 429);
});
