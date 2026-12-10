import test from 'node:test';
import assert from 'node:assert/strict';
import { analysisPayload, isTaskMap, linkTasks, mergeAnalysis, moveToTheme, regroupTask, sourceKey } from '../../../apps/web/lib/task-map.ts';

const task = (id) => ({ id, title: id, projectId: 'p', completed: false, stuck: false, progress: [] });
const tasks = [task('a'), task('b')];
const snapshot = () => ({ version: 1, groups: [{ id: 'g', name: '设计', taskIds: ['a', 'b'] }],
  relations: [{ id: 'related:a:b', sourceId: 'a', targetId: 'b', type: 'related', reason: '相同研究方向', evidence: [{ taskId: 'a', quote: '产品设计研究' }], status: 'suggested' }],
  analyzedAt: '2026-12-10T00:00:00Z', model: 'test' });

test('map payload keeps only recent text and strips attached images', () => {
  const input = [{ ...task('a'), progress: [
    { time: '2026-01-03', content: 'third' }, { time: '2026-01-01', content: 'old' },
    { time: '2026-01-04', content: 'fourth ![图片](data:image/png;base64,abc) end' },
    { time: '2026-01-02', content: 'second' },
  ] }];
  const payload = analysisPayload(input, [{ id: 'p', name: '工作' }]);
  assert.deepEqual(payload.tasks[0].progress.map((p) => p.time), ['2026-01-02', '2026-01-03', '2026-01-04']);
  assert.equal(JSON.stringify(payload).includes('data:image'), false);
  assert.equal(payload.tasks[0].project, '工作');
});

test('reanalysis preserves manual themes and confirmed or dismissed relations', () => {
  for (const status of ['confirmed', 'dismissed']) {
    const previous = moveToTheme(snapshot(), ['a'], '我调整的主题');
    previous.relations[0].status = status;
    const next = mergeAnalysis(snapshot(), previous, tasks);
    assert.equal(next.groups.find((g) => g.taskIds.includes('a')).name, '我调整的主题');
    assert.equal(next.relations.length, 1);
    assert.equal(next.relations[0].status, status);
  }
});

test('renaming to an existing theme merges groups; removed tasks do not remain in decisions', () => {
  const previous = moveToTheme(snapshot(), ['a'], '新主题');
  const merged = moveToTheme(previous, ['a'], '设计');
  assert.equal(merged.groups.length, 1);
  assert.deepEqual(new Set(merged.groups[0].taskIds), new Set(['a', 'b']));
  previous.relations[0].status = 'confirmed';
  assert.equal(mergeAnalysis(snapshot(), previous, [task('a')]).relations.length, 0);
});

test('saved map validation rejects malformed nested data and fingerprints reflect task edits', () => {
  assert.equal(isTaskMap(snapshot()), true);
  assert.equal(isTaskMap({ ...snapshot(), relations: [{ id: 'broken' }] }), false);
  assert.equal(isTaskMap({ ...snapshot(), manualAssignments: { a: 123 } }), false);
  assert.equal(sourceKey(tasks, []), sourceKey([...tasks].reverse(), []));
  assert.notEqual(sourceKey(tasks, []), sourceKey([{ ...tasks[0], title: 'edited' }, tasks[1]], []));
});

test('reanalysis cannot introduce a dependency cycle against a confirmed relation', () => {
  const previous = snapshot();
  previous.relations[0] = { ...previous.relations[0], id: 'depends_on:a:b', type: 'depends_on', status: 'confirmed' };
  const next = snapshot();
  next.relations[0] = { ...next.relations[0], id: 'depends_on:b:a', sourceId: 'b', targetId: 'a', type: 'depends_on' };
  assert.deepEqual(mergeAnalysis(next, previous, tasks).relations.map((r) => r.id), ['depends_on:a:b']);
});

test('drag changes theme once, keeps empty source categories, and preserves relations', () => {
  const original = { ...snapshot(), groups: [{ id: 'source', name: '设计', taskIds: ['a'] }, { id: 'target', name: '开发', taskIds: ['b'] }] };
  const next = regroupTask(original, 'a', 'target');
  assert.deepEqual(next.groups, [{ id: 'source', name: '设计', taskIds: [] }, { id: 'target', name: '开发', taskIds: ['b', 'a'] }]);
  assert.equal(next.manualAssignments.a, '开发');
  assert.deepEqual(next.relations, original.relations);
  assert.deepEqual(original.groups[0].taskIds, ['a']);
  assert.equal(mergeAnalysis(snapshot(), next, tasks).groups.find((g) => g.taskIds.includes('a')).name, '开发');
});

test('same category and invalid target are no-ops; unassigned tasks can join an existing theme', () => {
  const original = snapshot();
  assert.equal(regroupTask(original, 'a', 'g'), original);
  assert.equal(regroupTask(original, 'a', 'missing'), original);
  const next = regroupTask(original, 'new-task', 'g');
  assert.deepEqual(next.groups[0].taskIds, ['a', 'b', 'new-task']);
  assert.equal(next.manualAssignments['new-task'], '设计');
});

test('manual selection links every pair once and ignores missing or repeated task IDs', () => {
  const three = [...tasks, task('c')];
  const next = linkTasks(null, ['c', 'a', 'b', 'a', 'missing'], three);
  assert.deepEqual(next.relations.map((edge) => edge.id), ['related:a:b', 'related:a:c', 'related:b:c']);
  assert.ok(next.relations.every((edge) => edge.origin === 'manual' && edge.status === 'confirmed' && !edge.evidence.length));
  assert.equal(isTaskMap(next), true);
  assert.equal(next.analyzedAt, ''); // Manual linking does not pretend AI analysis took place.
  assert.deepEqual(linkTasks(next, ['b', 'a'], three), next);
  assert.equal(linkTasks(null, ['a', 'a', 'missing'], three), null);
});

test('manual linking restores a dismissed suggestion without duplicating it or changing categories', () => {
  const original = snapshot();
  original.relations[0].status = 'dismissed';
  const next = linkTasks(original, ['a', 'b'], tasks);
  assert.equal(next.relations.length, 1);
  assert.equal(next.relations[0].status, 'confirmed');
  assert.equal(next.relations[0].origin, 'manual');
  assert.deepEqual(next.groups, original.groups);
  assert.equal(original.relations[0].status, 'dismissed');
});

test('manual links and cancellations survive save/restore and AI reanalysis', () => {
  const previous = linkTasks(null, ['a', 'b'], tasks);
  const restored = JSON.parse(JSON.stringify(previous));
  assert.equal(isTaskMap(restored), true);
  const next = mergeAnalysis(snapshot(), restored, tasks);
  assert.equal(next.relations.length, 1);
  assert.equal(next.relations[0].origin, 'manual');
  next.relations[0].status = 'dismissed';
  assert.equal(mergeAnalysis(snapshot(), next, tasks).relations[0].status, 'dismissed');
  assert.equal(isTaskMap({ ...previous, relations: [{ ...previous.relations[0], status: 'suggested' }] }), false);
});
