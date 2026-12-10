import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTaskOrder, draggedNodePosition, findDropTarget, groupInsertionPoint, insertTask, insertionPoint, isTaskMapOrder } from '../../../apps/web/lib/task-map-layout.ts';

test('drag distance uses canvas coordinates at different zoom levels', () => {
  assert.deepEqual(draggedNodePosition({ x: 514, y: 100 }, 80, 40, 1), { x: 594, y: 140 });
  assert.deepEqual(draggedNodePosition({ x: 514, y: 100 }, 80, 40, .5), { x: 674, y: 180 });
  assert.deepEqual(draggedNodePosition({ x: 514, y: 100 }, 80, 40, 2), { x: 554, y: 120 });
});

test('nodes remain inside reachable canvas bounds', () => {
  assert.deepEqual(draggedNodePosition({ x: 514, y: 100 }, -2000, -500, 1), { x: 16, y: 48 });
  assert.deepEqual(draggedNodePosition({ x: 514, y: 100 }, 20000, 20000, 1), { x: 10000, y: 10000 });
});

const targets = [
  { id: 'a', left: 238, right: 834, top: 56, bottom: 236 },
  { id: 'empty', left: 238, right: 834, top: 250, bottom: 336 },
];

test('drop accepts a group heading or task region including an empty group', () => {
  assert.equal(findDropTarget({ x: 344, y: 100 }, targets), 'a');
  assert.equal(findDropTarget({ x: 650, y: 180 }, targets), 'a');
  assert.equal(findDropTarget({ x: 344, y: 290 }, targets), 'empty');
});

test('blank canvas and gaps between branches do not change classification', () => {
  assert.equal(findDropTarget({ x: 100, y: 100 }, targets), null);
  assert.equal(findDropTarget({ x: 900, y: 100 }, targets), null);
  assert.equal(findDropTarget({ x: 344, y: 243 }, targets), null);
  assert.equal(findDropTarget({ x: 344, y: 500 }, targets), null);
});

test('drop boundaries include the full target and handle no available branches', () => {
  assert.equal(findDropTarget({ x: 238, y: 56 }, targets), 'a');
  assert.equal(findDropTarget({ x: 834, y: 236 }, targets), 'a');
  assert.equal(findDropTarget({ x: 344, y: 100 }, []), null);
});

test('within-group drag moves a task up or down without duplication', () => {
  assert.deepEqual(insertTask(['a', 'b', 'c'], 'a', ['a', 'b', 'c'], null), ['b', 'c', 'a']);
  assert.deepEqual(insertTask(['a', 'b', 'c'], 'c', ['a', 'b', 'c'], 'a'), ['c', 'a', 'b']);
  assert.deepEqual(insertTask(['a', 'b', 'c'], 'b', ['a', 'b', 'c'], 'c'), ['a', 'b', 'c']);
});

test('cross-group insertion respects its anchor and preserves unrelated task order', () => {
  const next = insertTask(['a', 'b', 'x', 'y'], 'a', ['x', 'y'], 'y');
  assert.deepEqual(applyTaskOrder(['x', 'y', 'a'], next), ['x', 'a', 'y']);
  assert.deepEqual(applyTaskOrder(['b', 'other'], next), ['b', 'other']);
  assert.deepEqual(insertTask(['a', 'b'], 'a', [], null), ['b', 'a']);
});

test('insertion line selects the task above or below the pointer and handles empty groups', () => {
  const nodes = [{ id: 'a', y: 99 }, { id: 'b', y: 181 }];
  assert.deepEqual(insertionPoint(80, nodes, 100), { beforeId: 'a', lineY: 58 });
  assert.deepEqual(insertionPoint(150, nodes, 100), { beforeId: 'b', lineY: 140 });
  assert.deepEqual(insertionPoint(210, nodes, 100), { beforeId: null, lineY: 222 });
  assert.deepEqual(insertionPoint(100, [], 100), { beforeId: null, lineY: 100 });
});

test('saved ordering survives JSON and leaves new tasks visible after existing ordered tasks', () => {
  const restored = JSON.parse(JSON.stringify({ version: 1, projects: ['b', 'a'], themes: ['a', 'b'] }));
  assert.equal(isTaskMapOrder(restored), true);
  assert.deepEqual(applyTaskOrder(['a', 'new', 'b'], restored.projects), ['b', 'a', 'new']);
  assert.deepEqual(applyTaskOrder(['a', 'new', 'b'], restored.themes), ['a', 'b', 'new']);
});

test('invalid order records are rejected without mutating source arrays', () => {
  assert.equal(isTaskMapOrder({ version: 1, projects: ['a', 'a'], themes: [] }), false);
  assert.equal(isTaskMapOrder({ version: 1, projects: [], themes: [123] }), false);
  const ids = ['a', 'b'];
  applyTaskOrder(ids, ['b', 'a']);
  assert.deepEqual(ids, ['a', 'b']);
});

test('category insertion respects variable-height and collapsed branches in both directions', () => {
  const groups = [
    { id: 'a', top: 56, bottom: 236, y: 146 },
    { id: 'b', top: 250, bottom: 336, y: 293 },
    { id: 'c', top: 350, bottom: 690, y: 520 },
  ];
  assert.deepEqual(groupInsertionPoint(90, groups, 'c'), { beforeId: 'a', lineY: 49 });
  assert.deepEqual(groupInsertionPoint(400, groups, 'a'), { beforeId: 'c', lineY: 343 });
  assert.deepEqual(groupInsertionPoint(600, groups, 'a'), { beforeId: null, lineY: 698 });
  assert.equal(groupInsertionPoint(30, groups, 'b'), null);
  assert.equal(groupInsertionPoint(740, groups, 'b'), null);
  assert.equal(groupInsertionPoint(146, [groups[0]], 'a'), null);
});

test('category ordering persists separately from task ordering and accepts old records', () => {
  const previous = { version: 1, projects: ['t1', 't2'], themes: ['t2', 't1'] };
  assert.equal(isTaskMapOrder(previous), true);
  const restored = JSON.parse(JSON.stringify({ ...previous,
    projectGroups: insertTask(['p1', 'p2'], 'p2', ['p1', 'p2'], 'p1'),
    themeGroups: insertTask(['甲', '乙', '丙'], '甲', ['甲', '乙', '丙'], null),
  }));
  assert.equal(isTaskMapOrder(restored), true);
  assert.deepEqual(applyTaskOrder(['p1', 'p2', 'new'], restored.projectGroups), ['p2', 'p1', 'new']);
  assert.deepEqual(applyTaskOrder(['甲', '乙', '丙'], restored.themeGroups), ['乙', '丙', '甲']);
  assert.deepEqual(restored.projects, ['t1', 't2']);
  assert.deepEqual(restored.themes, ['t2', 't1']);
  assert.equal(isTaskMapOrder({ ...previous, projectGroups: ['p1', 'p1'] }), false);
  assert.equal(isTaskMapOrder({ ...previous, themeGroups: null }), false);
});

test('moving a category leaves every child and its order unchanged', () => {
  const groups = [{ name: '甲', taskIds: ['t2', 't1'] }, { name: '乙', taskIds: [] }, { name: '丙', taskIds: ['t3'] }];
  const names = groups.map((group) => group.name);
  const ordered = insertTask(names, '丙', names, '甲').map((name) => groups.find((group) => group.name === name));
  assert.deepEqual(ordered.map((group) => group.taskIds), [['t3'], ['t2', 't1'], []]);
  assert.deepEqual(groups.map((group) => group.name), ['甲', '乙', '丙']);
});
