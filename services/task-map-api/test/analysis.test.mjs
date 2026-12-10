import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTasks, normalizeAnalysis, validateInput } from '../src/analysis.mjs';
import { createMapServer } from '../src/server.mjs';
import { createAccess } from '../src/access.mjs';

const tasks = validateInput({ tasks: [
  { id: 'a', title: '整理用户反馈', progress: [{ time: '2026-12-10', content: '反馈整理后用于任务地图设计。' }] },
  { id: 'b', title: '设计任务地图', progress: [{ time: '2026-12-10', content: '必须等反馈整理完成，再确定地图布局。' }] },
  { id: 'c', title: '准备宣传材料', progress: [] },
] });
const evidence = [{ taskId: 'b', quote: '必须等反馈整理完成' }];
const edge = (sourceId, targetId, type = 'related') => ({ sourceId, targetId, type, reason: '原文明确提到前置反馈。', evidence });
const raw = (relations = []) => ({ groups: [{ name: '产品设计', taskIds: ['a', 'b'] }], relations });

test('input rejects empty, duplicate and oversized snapshots', () => {
  assert.throws(() => validateInput({ tasks: [] }), /添加任务/);
  assert.throws(() => validateInput({ tasks: [tasks[0], tasks[0]] }), /重复/);
  assert.throws(() => validateInput({ tasks: Array(81).fill(tasks[0]) }), /80/);
  assert.throws(() => validateInput({ tasks: [{ id: 'a', title: '' }] }), /标题/);
});

test('normalization assigns every task once and keeps unassigned tasks visible', () => {
  const result = normalizeAnalysis({ groups: [
    { name: '产品设计', taskIds: ['a', 'a', 'bad'] },
    { name: '产品设计', taskIds: ['b', 'a'] },
  ], relations: [] }, tasks);
  assert.deepEqual(result.groups.map((g) => [g.name, g.taskIds]), [['产品设计', ['a', 'b']], ['待整理', ['c']]]);
});

test('relations reject invented IDs, self edges, fabricated evidence and symmetric duplicates', () => {
  const result = normalizeAnalysis(raw([
    edge('a', 'bad'), edge('a', 'a'),
    { ...edge('a', 'b'), evidence: [{ taskId: 'a', quote: '原文不存在的内容' }] },
    { ...edge('a', 'c'), evidence }, // Evidence refers to a task outside this edge.
    edge('a', 'b'), edge('b', 'a'),
  ]), tasks);
  assert.equal(result.relations.length, 1);
  assert.equal(result.relations[0].id, 'related:a:b');
  assert.equal(result.relations[0].status, 'suggested');
});

test('dependency direction is preserved and cyclic dependency is removed', () => {
  const result = normalizeAnalysis(raw([edge('a', 'b', 'depends_on'), edge('b', 'a', 'depends_on')]), tasks);
  assert.deepEqual(result.relations.map((r) => [r.sourceId, r.targetId]), [['a', 'b']]);
});

test('provider receives structured input and returns normalized data', async () => {
  const result = await analyzeTasks(tasks, { apiKey: 'test-secret', baseUrl: 'https://model.invalid/v1/', model: 'test-model' }, async (url, options) => {
    assert.equal(url, 'https://model.invalid/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer test-secret');
    const sent = JSON.parse(options.body);
    assert.deepEqual(sent.response_format, { type: 'json_object' });
    assert.deepEqual(JSON.parse(sent.messages[1].content).tasks, tasks);
    return Response.json({ choices: [{ message: { content: JSON.stringify(raw([edge('a', 'b')])) } }] });
  });
  assert.equal(result.model, 'test-model');
  assert.equal(result.relations.length, 1);
  assert.equal(JSON.stringify(result).includes('test-secret'), false);
});

test('missing config and provider errors remain explicit and do not leak upstream responses', async () => {
  await assert.rejects(analyzeTasks(tasks, {}), /尚未配置/);
  const config = { apiKey: 'test-secret', baseUrl: 'https://model.invalid', model: 'test' };
  await assert.rejects(analyzeTasks(tasks, config, async () => new Response('secret diagnostic', { status: 401 })), /401/);
  await assert.rejects(analyzeTasks(tasks, config, async () => Response.json({ choices: [] })), /无法解析/);
  assert.throws(() => normalizeAnalysis(raw([]), [{ id: 'unknown' }]), /未能/);
});

test('HTTP boundary handles origin, malformed JSON, missing key and secret-free health', async (t) => {
  const access = createAccess({ secret: 'x'.repeat(32) });
  t.after(() => access.close());
  const authorization = `Bearer ${access.issue('127.0.0.1').token}`;
  const server = createMapServer({ config: { apiKey: '', model: 'test' }, access });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const health = await (await fetch(`${url}/health`)).json();
  assert.deepEqual(health, { ready: false, model: 'test' });
  const blocked = await fetch(`${url}/analyze`, { method: 'POST', headers: { Origin: 'https://untrusted.invalid', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(blocked.status, 403);
  const malformed = await fetch(`${url}/analyze`, { method: 'POST', headers: { authorization, 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformed.status, 400);
  const missing = await fetch(`${url}/analyze`, { method: 'POST', headers: { authorization, 'Content-Type': 'application/json' }, body: JSON.stringify({ tasks }) });
  assert.equal(missing.status, 503);
});

test('HTTP endpoint rejects a second analysis while the model is busy', async (t) => {
  let started;
  let release;
  const entered = new Promise((resolve) => { started = resolve; });
  const wait = new Promise((resolve) => { release = resolve; });
  const access = createAccess({ secret: 'x'.repeat(32) });
  t.after(() => access.close());
  const authorization = `Bearer ${access.issue('127.0.0.1').token}`;
  const server = createMapServer({ access, config: { apiKey: 'test', baseUrl: 'test', model: 'test' }, analyze: async () => { started(); await wait; return { ok: true }; } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { release(); server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}/analyze`;
  const options = { method: 'POST', headers: { authorization, 'Content-Type': 'application/json' }, body: JSON.stringify({ tasks }) };
  const first = fetch(url, options);
  await entered;
  const second = await fetch(url, options);
  assert.equal(second.status, 429);
  release();
  assert.equal((await first).status, 200);
});
