export interface MapNodePosition { x: number; y: number }
export interface MapDropTarget {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TaskMapOrder { version: 1; projects: string[]; themes: string[]; projectGroups?: string[]; themeGroups?: string[] }

export function isTaskMapOrder(value: unknown): value is TaskMapOrder {
  if (!value || typeof value !== 'object') return false;
  const order = value as Partial<TaskMapOrder>;
  const valid = (ids: unknown) => Array.isArray(ids) && ids.every((id) => typeof id === 'string') && new Set(ids).size === ids.length;
  return order.version === 1 && [order.projects, order.themes].every(valid)
    && [order.projectGroups, order.themeGroups].every((ids) => ids === undefined || valid(ids));
}

export function applyTaskOrder(ids: string[], order: string[]): string[] {
  const ranks = new Map(order.map((id, index) => [id, index]));
  return [...ids].sort((a, b) => (ranks.get(a) ?? order.length) - (ranks.get(b) ?? order.length));
}

export function insertTask(order: string[], taskId: string, targetIds: string[], beforeId: string | null): string[] {
  const next = [...new Set([...order, ...targetIds, taskId])].filter((id) => id !== taskId);
  const remaining = targetIds.filter((id) => id !== taskId);
  const before = beforeId && remaining.includes(beforeId) ? next.indexOf(beforeId) : -1;
  const after = remaining.length ? next.indexOf(remaining[remaining.length - 1]) + 1 : next.length;
  next.splice(before >= 0 ? before : after, 0, taskId);
  return next;
}

export function insertionPoint(y: number, nodes: { id: string; y: number }[], emptyY: number) {
  const before = nodes.find((node) => y < node.y);
  return { beforeId: before?.id || null, lineY: before ? before.y - 41 : nodes.length ? nodes[nodes.length - 1].y + 41 : emptyY };
}

export function groupInsertionPoint(y: number, groups: { id: string; y: number; top: number; bottom: number }[], movingId: string) {
  if (!groups.length || y < groups[0].top - 8 || y > groups[groups.length - 1].bottom + 30) return null;
  const remaining = groups.filter((group) => group.id !== movingId);
  if (!remaining.length) return null;
  const before = remaining.find((group) => y < group.y);
  return { beforeId: before?.id || null, lineY: before ? before.top - 7 : remaining[remaining.length - 1].bottom + 8 };
}

export function findDropTarget(point: MapNodePosition, targets: MapDropTarget[]): string | null {
  return targets.find((target) => point.x >= target.left && point.x <= target.right
    && point.y >= target.top && point.y <= target.bottom)?.id || null;
}

export function draggedNodePosition(origin: MapNodePosition, dx: number, dy: number, zoom: number): MapNodePosition {
  return {
    x: Math.round(Math.max(16, Math.min(10000, origin.x + dx / zoom)) * 10) / 10,
    y: Math.round(Math.max(48, Math.min(10000, origin.y + dy / zoom)) * 10) / 10,
  };
}
