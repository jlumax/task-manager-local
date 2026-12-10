import type { Project, Task } from '@/types';

export type RelationKind = 'related' | 'depends_on' | 'duplicate';
export interface MapGroup { id: string; name: string; taskIds: string[] }
export interface MapRelation {
  id: string;
  sourceId: string;
  targetId: string;
  type: RelationKind;
  reason: string;
  evidence: { taskId: string; quote: string }[];
  status: 'suggested' | 'confirmed' | 'dismissed';
  origin?: 'manual';
}
export interface TaskMapSnapshot {
  version: 1;
  groups: MapGroup[];
  relations: MapRelation[];
  analyzedAt: string;
  model: string;
  sourceKey?: string;
  manualAssignments?: Record<string, string>;
}
export const relationLabels: Record<RelationKind, string> = {
  related: '内容相关', depends_on: '前后依赖', duplicate: '可能重复',
};

export function analysisPayload(tasks: Task[], projects: Project[]) {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  return {
    tasks: tasks.map((task) => ({
      id: task.id, title: task.title,
      project: names.get(task.projectId || '') || '未分项目',
      status: task.completed ? 'completed' : task.stuck ? 'stuck' : 'active',
      progress: [...task.progress].sort((a, b) => a.time.localeCompare(b.time)).slice(-3).map((p) => ({
        time: p.time,
        content: p.content.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/data:[^\s)]+/g, '').slice(0, 600),
      })),
    })),
  };
}

export function sourceKey(tasks: Task[], projects: Project[]): string {
  const input = JSON.stringify(analysisPayload([...tasks].sort((a, b) => a.id.localeCompare(b.id)), projects));
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

export function isTaskMap(value: unknown): value is TaskMapSnapshot {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<TaskMapSnapshot>;
  return v.version === 1 && typeof v.analyzedAt === 'string' && typeof v.model === 'string'
    && Array.isArray(v.groups) && v.groups.every((g) => g && typeof g.id === 'string' && typeof g.name === 'string'
      && Array.isArray(g.taskIds) && g.taskIds.every((id) => typeof id === 'string'))
    && Array.isArray(v.relations) && v.relations.every((r) => r && typeof r.id === 'string'
      && typeof r.sourceId === 'string' && typeof r.targetId === 'string' && Object.prototype.hasOwnProperty.call(relationLabels, r.type)
      && ['suggested', 'confirmed', 'dismissed'].includes(r.status) && typeof r.reason === 'string'
      && (r.origin === undefined || r.origin === 'manual' && r.type === 'related' && r.status !== 'suggested')
      && Array.isArray(r.evidence) && r.evidence.every((e) => e && typeof e.taskId === 'string' && typeof e.quote === 'string'))
    && (v.manualAssignments === undefined || (v.manualAssignments !== null && typeof v.manualAssignments === 'object'
      && !Array.isArray(v.manualAssignments) && Object.values(v.manualAssignments).every((name) => typeof name === 'string')));
}

export function linkTasks(snapshot: TaskMapSnapshot | null, taskIds: string[], tasks: Task[]): TaskMapSnapshot | null {
  const valid = new Set(tasks.map((task) => task.id));
  const ids = [...new Set(taskIds)].filter((id) => valid.has(id)).sort();
  if (ids.length < 2) return snapshot;
  const current: TaskMapSnapshot = snapshot || { version: 1, groups: [], relations: [], analyzedAt: '', model: '' };
  const relations = new Map(current.relations.map((relation) => [relation.id, relation]));
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const id = `related:${ids[i]}:${ids[j]}`;
      relations.set(id, { id, sourceId: ids[i], targetId: ids[j], type: 'related',
        status: 'confirmed', origin: 'manual', reason: '手动关联', evidence: [] });
    }
  }
  return { ...current, relations: [...relations.values()] };
}

export function mergeAnalysis(next: TaskMapSnapshot, previous: TaskMapSnapshot | null, tasks: Task[]): TaskMapSnapshot {
  const ids = new Set(tasks.map((t) => t.id));
  const manualAssignments = Object.fromEntries(Object.entries(previous?.manualAssignments || {}).filter(([id]) => ids.has(id)));
  const byName = new Map<string, MapGroup>();
  const assigned = new Set<string>();
  for (const group of next.groups) {
    for (const id of group.taskIds) {
      if (!ids.has(id) || assigned.has(id)) continue;
      const name = manualAssignments[id] || group.name;
      const existing = byName.get(name);
      if (existing) existing.taskIds.push(id);
      else byName.set(name, { id: `group-${byName.size}`, name, taskIds: [id] });
      assigned.add(id);
    }
  }
  const decisions = (previous?.relations || []).filter((r) => r.status !== 'suggested' && ids.has(r.sourceId) && ids.has(r.targetId));
  const decided = new Set(decisions.map((r) => r.id));
  const relations = [...decisions];
  const dependencies = new Map<string, string[]>();
  for (const r of decisions.filter((r) => r.status === 'confirmed' && r.type === 'depends_on')) {
    dependencies.set(r.sourceId, [...(dependencies.get(r.sourceId) || []), r.targetId]);
  }
  function reaches(from: string, to: string, visited = new Set<string>()): boolean {
    if (from === to) return true;
    if (visited.has(from)) return false;
    visited.add(from);
    return (dependencies.get(from) || []).some((id) => reaches(id, to, visited));
  }
  for (const r of next.relations) {
    if (decided.has(r.id) || !ids.has(r.sourceId) || !ids.has(r.targetId)) continue;
    if (r.type === 'depends_on' && r.status !== 'dismissed') {
      if (reaches(r.targetId, r.sourceId)) continue;
      dependencies.set(r.sourceId, [...(dependencies.get(r.sourceId) || []), r.targetId]);
    }
    relations.push(r);
  }
  return { ...next, groups: [...byName.values()], manualAssignments,
    relations };
}

export function moveToTheme(snapshot: TaskMapSnapshot, taskIds: string[], name: string): TaskMapSnapshot {
  const target = name.trim().slice(0, 24);
  if (!target) return snapshot;
  const moving = new Set(taskIds);
  const groups = snapshot.groups.map((g) => ({ ...g, taskIds: g.taskIds.filter((id) => !moving.has(id)) }));
  const existing = groups.find((g) => g.name === target);
  if (existing) existing.taskIds.push(...taskIds);
  else groups.push({ id: `manual-${Date.now()}`, name: target, taskIds });
  return { ...snapshot, groups: groups.filter((g) => g.taskIds.length),
    manualAssignments: { ...snapshot.manualAssignments, ...Object.fromEntries(taskIds.map((id) => [id, target])) } };
}

export function regroupTask(snapshot: TaskMapSnapshot, taskId: string, targetGroupId: string): TaskMapSnapshot {
  const target = snapshot.groups.find((group) => group.id === targetGroupId);
  if (!target || target.taskIds.includes(taskId)) return snapshot;
  const next = moveToTheme(snapshot, [taskId], target.name);
  return { ...next, groups: snapshot.groups.map((group) => (
    next.groups.find((updated) => updated.name === group.name) || { ...group, taskIds: [] }
  )) };
}
