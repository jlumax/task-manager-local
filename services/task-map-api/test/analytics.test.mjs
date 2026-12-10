import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { createAnalyticsStore } from '../src/analytics.mjs';
import { createAnalyticsHandler } from '../src/analytics-handler.mjs';

function setup(t, now = () => Date.now()) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const options = { db, now, secret: 'analytics-test-only-secret', transaction(run) {
    db.exec('BEGIN');
    try { const value = run(); db.exec('COMMIT'); return value; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } };
  return { store: createAnalyticsStore(options), options };
}

test('refresh increases page views but not visitors; event retries count once', (t) => {
  const { store } = setup(t);
  const visit = { visitorId: randomUUID(), eventId: randomUUID() };
  store.record(visit, 'one'); store.record(visit, 'one');
  store.record({ ...visit, eventId: randomUUID() }, 'one');
  store.record({ visitorId: randomUUID(), eventId: randomUUID() }, 'one');
  assert.equal(store.report().views, 3);
  assert.equal(store.report().visitors, 2);
});

test('crossing midnight does not inflate cumulative visitors', (t) => {
  let now = Date.parse('2026-12-10T23:59:59+08:00');
  const { store } = setup(t, () => now);
  const visitorId = randomUUID();
  store.record({ visitorId, eventId: randomUUID() }, 'one');
  now += 1000;
  store.record({ visitorId, eventId: randomUUID() }, 'one');
  assert.equal(store.report().views, 2);
  assert.equal(store.report().visitors, 1);
  assert.equal(store.report().since, '2026-12-10');
});

test('reinitialization retains totals; only hashes and aggregates are stored', (t) => {
  const { store, options } = setup(t);
  const visit = { visitorId: randomUUID(), eventId: randomUUID(), title: 'must-not-store', url: 'must-not-store' };
  store.record(visit, 'raw-ip-must-not-store');
  const second = createAnalyticsStore(options);
  assert.equal(second.report().visitors, 1);
  const saved = ['visit_all_visitors', 'visit_events', 'visit_rates', 'visit_totals'].flatMap((table) => options.db.prepare(`SELECT * FROM ${table}`).all());
  const text = JSON.stringify(saved);
  for (const raw of [visit.visitorId, visit.eventId, 'must-not-store']) assert.equal(text.includes(raw), false);
  assert.equal(JSON.stringify(second.report()).includes('visitorId'), false);
});

test('invalid visits and rate-limited requests cannot change totals', (t) => {
  const { store } = setup(t);
  assert.throws(() => store.record({ visitorId: 'invalid', eventId: randomUUID() }, 'one'), { status: 400 });
  const visitorId = randomUUID();
  for (let i = 0; i < 240; i++) store.record({ visitorId, eventId: randomUUID() }, 'one');
  assert.throws(() => store.record({ visitorId, eventId: randomUUID() }, 'one'), { status: 429 });
  assert.equal(store.report().views, 240);
  assert.equal(store.report().visitors, 1);
});

test('public HTTP exposes aggregates only and rejects invalid origins and oversized bodies', async (t) => {
  const { store } = setup(t);
  const handle = createAnalyticsHandler({ store, origins: ['https://taskdada.cn'] });
  const visit = (body, origin = 'https://taskdada.cn') => handle(new Request('https://worker.invalid/visit', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body,
  }));
  assert.equal((await visit('{}', 'https://evil.invalid')).status, 403);
  assert.equal((await visit('x'.repeat(1025))).status, 413);
  assert.equal((await visit('{')).status, 400);
  const body = JSON.stringify({ visitorId: randomUUID(), eventId: randomUUID() });
  assert.equal((await visit(body)).status, 204);
  const response = await handle(new Request('https://worker.invalid/stats'));
  const report = await response.json();
  assert.equal(report.visitors, 1); assert.equal(report.views, 1);
  assert.deepEqual(Object.keys(report).sort(), ['since', 'views', 'visitors']);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});
