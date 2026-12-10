import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccess } from '../src/access.mjs';
import { createWorkerHandler } from '../src/worker-handler.mjs';

function setup(t, analyze, options = {}) {
  const access = createAccess({ secret: 'test-only-secret'.repeat(3), ...options });
  t.after(() => access.close());
  const handle = createWorkerHandler({ access, analyze,
    config: { apiKey: 'never-public', baseUrl: 'https://model.invalid', model: 'test' },
    origins: ['https://taskdada.cn'] });
  const call = (path, token, body = '{}', headers = {}) => handle(new Request(`https://worker.invalid${path}`, {
    method: path === '/usage' || path === '/health' ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://taskdada.cn',
      'CF-Connecting-IP': '1.2.3.4', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    ...(['/usage', '/health'].includes(path) ? {} : { body }),
  }));
  return { call, handle };
}
const tasks = JSON.stringify({ tasks: [{ id: 'a', title: '整理反馈' }] });

test('Worker boundary preserves CORS, authentication and the three-analysis limit', async (t) => {
  let calls = 0;
  const { call } = setup(t, async () => { calls++; return { version: 1 }; });
  assert.equal((await call('/session', '', '{}', { Origin: 'https://evil.invalid' })).status, 403);
  assert.equal((await call('/analyze', '', tasks)).status, 401);
  const session = await call('/session');
  assert.equal(session.headers.get('Access-Control-Allow-Origin'), 'https://taskdada.cn');
  const { token } = await session.json();
  assert.equal((await call('/analyze', token, '{')).status, 400);
  for (let i = 0; i < 3; i++) assert.equal((await call('/analyze', token, tasks)).status, 200);
  assert.equal((await call('/analyze', token, tasks)).status, 429);
  assert.equal((await (await call('/usage', token)).json()).usage.remaining, 0);
  assert.equal(calls, 3);
  assert.equal(JSON.stringify(await (await call('/health')).json()).includes('never-public'), false);
});

test('Worker rejects oversized bodies and refunds provider errors without leaking details', async (t) => {
  let fail = true;
  const { call } = setup(t, async () => {
    if (fail) throw new Error('never-public upstream diagnostic');
    return { version: 1 };
  });
  const { token } = await (await call('/session')).json();
  assert.equal((await call('/analyze', token, 'x'.repeat(300001))).status, 413);
  const response = await call('/analyze', token, tasks);
  const failure = await response.json();
  assert.equal(response.status, 500);
  assert.equal(failure.usage.remaining, 3);
  assert.equal(JSON.stringify(failure).includes('never-public'), false);
  fail = false;
  assert.equal((await call('/analyze', token, tasks)).status, 200);
});

test('Worker keeps same-browser and global concurrency guards while awaiting the model', async (t) => {
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  t.after(() => release());
  const { call } = setup(t, async () => { await wait; return {}; });
  const sessions = await Promise.all([call('/session'), call('/session'), call('/session')]);
  const tokens = await Promise.all(sessions.map(async (r) => (await r.json()).token));
  const first = call('/analyze', tokens[0], tasks);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal((await call('/analyze', tokens[0], tasks)).status, 429);
  const second = call('/analyze', tokens[1], tasks);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal((await call('/analyze', tokens[2], tasks)).status, 429);
  release();
  assert.equal((await first).status, 200);
  assert.equal((await second).status, 200);
});
