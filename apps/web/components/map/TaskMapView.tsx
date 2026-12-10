'use client';

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronRight, Circle, Focus, GitBranch, Link2, LoaderCircle, Maximize2, Minimize2, Minus, Plus, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useTaskStore } from '@/store/taskStore';
import { getSetting, setSetting } from '@/db';
import type { Project, Task } from '@/types';
import { TaskDetailModal } from '@/components/tasks/TaskDetailModal';
import { analysisPayload, isTaskMap, linkTasks, mergeAnalysis, moveToTheme, regroupTask, relationLabels, sourceKey, type MapGroup, type MapRelation, type TaskMapSnapshot } from '@/lib/task-map';
import { applyTaskOrder, draggedNodePosition, findDropTarget, groupInsertionPoint, insertTask, insertionPoint, isTaskMapOrder, type MapNodePosition, type TaskMapOrder } from '@/lib/task-map-layout';
import { requestTaskMap, taskMapApi, taskMapConsentKey, type MapUsage } from '@/lib/task-map-client';
import styles from './TaskMapView.module.css';

const colors = ['var(--map-branch-1)', 'var(--map-branch-2)', 'var(--map-branch-3)', 'var(--map-branch-4)'];
const statusName = (task: Task) => task.completed ? '已完成' : task.stuck ? '已搁置' : '进行中';
interface NodeDrag {
  id: string; kind: 'task' | 'group'; pointerId: number; element: HTMLButtonElement;
  clientX: number; clientY: number; scrollLeft: number; scrollTop: number;
  origin: MapNodePosition; position: MapNodePosition; zoom: number; moved: boolean;
}

export default function TaskMapView() {
  const { tasks, projects, currentProjectId, currentWorkspaceId } = useTaskStore();
  const [includeCompleted, setIncludeCompleted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const scope = tasks.filter((t) => (!currentWorkspaceId || !t.workspaceId || t.workspaceId === currentWorkspaceId)
    && (!currentProjectId || t.projectId === currentProjectId) && (includeCompleted || !t.completed));
  const name = projects.find((p) => p.id === currentProjectId)?.name || '全部项目';
  const storageKey = `taskMap:v1:${currentWorkspaceId || 'local'}:${currentProjectId || 'all'}:${includeCompleted ? 'all' : 'active'}`;
  return <MapWorkspace key={storageKey} tasks={scope} projects={projects} name={name} storageKey={storageKey}
    includeCompleted={includeCompleted} onIncludeCompleted={setIncludeCompleted}
    isFullscreen={isFullscreen} onFullscreenChange={setIsFullscreen} />;
}

function MapWorkspace({ tasks, projects, name, storageKey, includeCompleted, onIncludeCompleted, isFullscreen, onFullscreenChange }: {
  tasks: Task[]; projects: Project[]; name: string; storageKey: string;
  includeCompleted: boolean; onIncludeCompleted: (value: boolean) => void;
  isFullscreen: boolean; onFullscreenChange: (value: boolean) => void;
}) {
  const [snapshot, setSnapshot] = useState<TaskMapSnapshot | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(true);
  const [mode, setMode] = useState<'projects' | 'themes'>('projects');
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState(1);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [multiSelection, setMultiSelection] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [edgeId, setEdgeId] = useState<string | null>(null);
  const [focusOnly, setFocusOnly] = useState(false);
  const [showRelations, setShowRelations] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [health, setHealth] = useState<{ ready: boolean; model: string | null } | null>(null);
  const [usage, setUsage] = useState<MapUsage | null>(null);
  const [showConsent, setShowConsent] = useState(false);
  const [dragging, setDragging] = useState<{ taskId: string; position: MapNodePosition; targetId: string | null; beforeId: string | null; lineY: number } | null>(null);
  const [groupDragging, setGroupDragging] = useState<{ id: string; dy: number; target: { beforeId: string | null; lineY: number } | null } | null>(null);
  const [regrouping, setRegrouping] = useState(false);
  const [taskOrder, setTaskOrder] = useState<TaskMapOrder>({ version: 1, projects: [], themes: [] });
  const [orderSaveFailed, setOrderSaveFailed] = useState(false);
  const orderRef = useRef(taskOrder);
  const dragRef = useRef<NodeDrag | null>(null);
  const suppressClick = useRef({ id: '', until: 0 });
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const displaySettings = useRef<HTMLDetailsElement>(null);
  const canvasScroll = useRef({ left: 0, top: 0 });
  const hasEnteredFullscreen = useRef(false);
  const request = useRef<AbortController | null>(null);
  const saveSequence = useRef(0);
  const snapshotRef = useRef(snapshot);
  const marker = useId().replace(/:/g, '');
  const currentKey = sourceKey(tasks, projects);
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const detail = detailId ? byId.get(detailId) : undefined;
  const relations = (snapshot?.relations || []).filter((r) => r.status !== 'dismissed' && byId.has(r.sourceId) && byId.has(r.targetId));
  const connected = new Set(selectedId ? [selectedId, ...relations.filter((r) => [r.sourceId, r.targetId].includes(selectedId)).flatMap((r) => [r.sourceId, r.targetId])] : []);
  const shown = tasks.filter((t) => (!search || t.title.toLowerCase().includes(search.toLowerCase())) && (!focusOnly || !selectedId || connected.has(t.id)));
  const shownIds = new Set(shown.map((t) => t.id));
  const selectedTasks = [...multiSelection].filter((id) => byId.has(id) && shownIds.has(id));
  const hasAnalysis = !!snapshot?.analyzedAt;
  const stale = hasAnalysis && snapshot?.sourceKey !== currentKey;
  const analysisTime = hasAnalysis ? new Date(snapshot!.analyzedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const menu = displaySettings.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    if (!isFullscreen) return;
    const overflow = document.body.style.overflow;
    const app = document.querySelector<HTMLElement>('.local-skin');
    const wasInert = app?.inert || false;
    const visibility = app?.style.visibility || '';
    document.body.style.overflow = 'hidden';
    if (app) { app.inert = true; app.style.visibility = 'hidden'; }
    fullscreenButton.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (app) { app.inert = wasInert; app.style.visibility = visibility; }
    };
  }, [isFullscreen]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      viewport.current?.scrollTo(canvasScroll.current);
      if (!isFullscreen && hasEnteredFullscreen.current) fullscreenButton.current?.focus({ preventScroll: true });
      hasEnteredFullscreen.current = isFullscreen;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isFullscreen]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && displaySettings.current?.open) {
        event.preventDefault();
        displaySettings.current.open = false;
        displaySettings.current.querySelector('summary')?.focus({ preventScroll: true });
        return;
      }
      if (event.key === 'Escape' && dragRef.current) {
        event.preventDefault();
        cancelDrag();
        return;
      }
      if (event.key === 'Escape' && multiSelection.size && !selectedId) {
        event.preventDefault();
        setMultiSelection(new Set());
        return;
      }
      if (event.key === 'Escape' && isFullscreen && !detailId) {
        event.preventDefault();
        canvasScroll.current = { left: viewport.current?.scrollLeft || 0, top: viewport.current?.scrollTop || 0 };
        onFullscreenChange(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, detailId, onFullscreenChange, multiSelection, selectedId]);

  useEffect(() => {
    let active = true;
    Promise.all([getSetting(storageKey), getSetting(`${storageKey}:order`)]).then(([stored, storedOrder]) => {
      if (!active) return;
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (!isTaskMap(parsed)) throw new Error('保存的地图格式无法读取，请重新分析。');
        snapshotRef.current = parsed; setSnapshot(parsed); setMode(parsed.groups.length ? 'themes' : 'projects');
      }
      if (storedOrder) {
        const parsed: unknown = JSON.parse(storedOrder);
        if (isTaskMapOrder(parsed)) { orderRef.current = parsed; setTaskOrder(parsed); }
        else setError('保存的任务顺序无法读取，已使用默认排序。');
      }
      setLoaded(true);
    }).catch((err: unknown) => { if (active) { setError(err instanceof Error ? err.message : '读取地图失败'); setLoaded(true); } });
    const controller = new AbortController();
    fetch(`${taskMapApi}/health`, { signal: controller.signal, cache: 'no-store' }).then(async (res) => {
      if (!res.ok) throw new Error('后端暂不可用');
      return res.json() as Promise<{ ready: boolean; model: string | null }>;
    }).then(async (data) => {
      if (!active) return;
      setHealth(data);
      if (data.ready) await requestTaskMap('/usage', { signal: controller.signal }, (value) => { if (active) setUsage(value); });
    }).catch(() => { if (active) setHealth({ ready: false, model: null }); });
    return () => { active = false; controller.abort(); request.current?.abort(); };
  }, [storageKey]);

  async function commit(next: TaskMapSnapshot) {
    const sequence = ++saveSequence.current;
    snapshotRef.current = next; setSnapshot(next); setSaved(false);
    try {
      await setSetting(storageKey, JSON.stringify(next));
      if (saveSequence.current === sequence) setSaved(true);
    } catch { setError('地图尚未保存成功，请点击“重试保存”。'); }
  }

  async function saveOrder(next: TaskMapOrder) {
    orderRef.current = next; setTaskOrder(next);
    try { await setSetting(`${storageKey}:order`, JSON.stringify(next)); setOrderSaveFailed(false); }
    catch { setOrderSaveFailed(true); }
  }

  function cancelDrag() {
    const drag = dragRef.current;
    dragRef.current = null; setDragging(null); setGroupDragging(null);
    if (drag?.element.hasPointerCapture(drag.pointerId)) drag.element.releasePointerCapture(drag.pointerId);
  }

  function selectTask(id: string, additive: boolean) {
    if (additive) {
      setMultiSelection((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
      setSelectedId(null); setEdgeId(null); setFocusOnly(false); setInspectorOpen(false);
    } else { setMultiSelection(new Set([id])); setSelectedId(id); setEdgeId(null); setInspectorOpen(true); }
  }

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, id: string, position: MapNodePosition, kind: 'task' | 'group' = 'task') {
    if (event.button !== 0 || !event.isPrimary || !loaded || analyzing || regrouping) return;
    if (event.ctrlKey || event.metaKey) {
      if (kind === 'task') {
        event.preventDefault();
        selectTask(id, true);
        suppressClick.current = { id, until: performance.now() + 300 };
      }
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      id, kind, pointerId: event.pointerId, element: event.currentTarget,
      clientX: event.clientX, clientY: event.clientY,
      scrollLeft: viewport.current?.scrollLeft || 0, scrollTop: viewport.current?.scrollTop || 0,
      origin: position, position, zoom, moved: false,
    };
  }

  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.clientX + (viewport.current?.scrollLeft || 0) - drag.scrollLeft;
    const dy = event.clientY - drag.clientY + (viewport.current?.scrollTop || 0) - drag.scrollTop;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    event.preventDefault();
    drag.moved = true;
    drag.position = draggedNodePosition(drag.origin, dx, dy, drag.zoom);
    if (drag.kind === 'group') {
      setGroupDragging({ id: drag.id, dy: drag.position.y - drag.origin.y, target: groupDropAt(event.clientX, event.clientY) });
    } else setDragging({ taskId: drag.id, position: drag.position, ...(dropTargetAt(event.clientX, event.clientY) || { targetId: null, beforeId: null, lineY: 0 }) });
  }

  function groupDropAt(clientX: number, clientY: number) {
    const rect = canvas.current?.getBoundingClientRect();
    const view = viewport.current?.getBoundingClientRect();
    if (!rect || !view || clientX < view.left || clientX > view.right || clientY < view.top || clientY > view.bottom) return null;
    const x = (clientX - rect.left) / zoom;
    if (x < 238 || x > 834) return null;
    return groupInsertionPoint((clientY - rect.top) / zoom, branches.map((branch) => ({ ...branch, y: branch.baseY })), dragRef.current?.id || '');
  }

  function dropTargetAt(clientX: number, clientY: number) {
    const rect = canvas.current?.getBoundingClientRect();
    if (!rect) return null;
    const targets = mode === 'themes' ? branches.filter((branch) => snapshotRef.current?.groups.some((group) => group.id === branch.id)) : branches;
    const point = { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom };
    const targetId = findDropTarget(point, targets);
    const target = branches.find((branch) => branch.id === targetId);
    if (!target) return null;
    const children = target.taskIds.filter((id) => id !== dragRef.current?.id).flatMap((id) => {
      const position = positions.get(id);
      return position ? [{ id, y: position.y }] : [];
    });
    return { targetId: target.id, ...insertionPoint(point.x < 480 ? Infinity : point.y, children, target.y) };
  }

  async function applyDrop(taskId: string, targetId: string, beforeId: string | null) {
    setRegrouping(true); setError('');
    try {
      let targetIds: string[] = [];
      if (mode === 'themes') {
        const current = snapshotRef.current;
        if (current) {
          targetIds = current.groups.find((group) => group.id === targetId)?.taskIds || [];
          const next = regroupTask(current, taskId, targetId);
          if (next !== current) await commit(next);
        }
      } else {
        const store = useTaskStore.getState();
        const projectId = targetId === 'no-project' ? null : targetId;
        targetIds = tasks.filter((task) => (task.projectId || null) === projectId).map((task) => task.id);
        if (store.currentWorkspaceId && (byId.get(taskId)?.projectId || null) !== projectId) {
          await store.moveTask(taskId, store.currentWorkspaceId, projectId || undefined);
        }
      }
      const ids = new Set(tasks.map((task) => task.id));
      const baseline = mode === 'themes' ? snapshotRef.current?.groups.flatMap((group) => group.taskIds) || [] : [...ids];
      const current = [...new Set([...orderRef.current[mode], ...baseline, ...ids])].filter((id) => ids.has(id));
      await saveOrder({ ...orderRef.current, [mode]: insertTask(current, taskId, applyTaskOrder(targetIds, current), beforeId) });
      setCollapsed((previous) => { const next = new Set(previous); next.delete(targetId); return next; });
    } catch (err: unknown) { setError(err instanceof Error ? err.message : '移动任务失败，请重试。'); }
    finally { setRegrouping(false); }
  }

  function finishDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      event.preventDefault();
      suppressClick.current = { id: drag.id, until: performance.now() + 300 };
      if (drag.kind === 'group') {
        const target = groupDropAt(event.clientX, event.clientY);
        if (target) {
          const key = (group: MapGroup) => mode === 'themes' ? group.name : group.id;
          const ids = groups.map(key);
          const source = groups.find((group) => group.id === drag.id);
          const before = groups.find((group) => group.id === target.beforeId);
          if (source) void saveOrder({ ...orderRef.current, [mode === 'themes' ? 'themeGroups' : 'projectGroups']: insertTask(ids, key(source), ids, before ? key(before) : null) });
        }
      } else {
        const target = dropTargetAt(event.clientX, event.clientY);
        if (target) void applyDrop(drag.id, target.targetId, target.beforeId);
      }
    }
    cancelDrag();
  }

  async function analyze(approved = false) {
    if (analyzing) return;
    setError(''); setAnalyzing(true);
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort('timeout'), 105000);
    try {
      if (approved) await setSetting(taskMapConsentKey, 'accepted');
      else if (await getSetting(taskMapConsentKey) !== 'accepted') { setShowConsent(true); return; }
      setShowConsent(false);
      const result = await requestTaskMap('/analyze', { method: 'POST', signal: controller.signal,
        body: JSON.stringify(analysisPayload(tasks, projects)) }, setUsage);
      if (!isTaskMap(result)) throw new Error('后端返回的地图格式无效，请重试。');
      await commit({ ...mergeAnalysis(result, snapshotRef.current, tasks), sourceKey: currentKey });
      setMode('themes'); setCollapsed(new Set()); setHealth({ ready: true, model: result.model });
    } catch (err: unknown) {
      if (!controller.signal.aborted || controller.signal.reason === 'timeout') {
        setError(controller.signal.reason === 'timeout' ? '分析超时，请稍后重试；如服务仍在处理中，请等待完成。' : err instanceof TypeError ? '网络连接失败，请检查网络后重试。' : err instanceof Error ? err.message : 'AI 服务暂不可用。');
      }
    } finally { window.clearTimeout(timeout); setAnalyzing(false); }
  }

  const groups: MapGroup[] = [];
  if (mode === 'themes' && snapshot) {
    for (const group of snapshot.groups) {
      const taskIds = group.taskIds.filter((id) => shownIds.has(id));
      groups.push({ ...group, taskIds });
    }
    const assigned = new Set(groups.flatMap((g) => g.taskIds));
    const rest = shown.filter((t) => !assigned.has(t.id)).map((t) => t.id);
    if (rest.length) groups.push({ id: 'new-tasks', name: '待分析任务', taskIds: rest });
  } else {
    for (const project of projects) {
      const taskIds = shown.filter((t) => t.projectId === project.id).map((t) => t.id);
      groups.push({ id: project.id, name: project.name, taskIds });
    }
    const assigned = new Set(groups.flatMap((g) => g.taskIds));
    const rest = shown.filter((t) => !assigned.has(t.id)).map((t) => t.id);
    groups.push({ id: 'no-project', name: '未分项目', taskIds: rest });
  }
  for (const group of groups) group.taskIds = applyTaskOrder(group.taskIds, taskOrder[mode]);
  const groupKey = (group: MapGroup) => mode === 'themes' ? group.name : group.id;
  const groupRanks = applyTaskOrder(groups.map(groupKey), taskOrder[mode === 'themes' ? 'themeGroups' : 'projectGroups'] || []);
  groups.sort((a, b) => groupRanks.indexOf(groupKey(a)) - groupRanks.indexOf(groupKey(b)));
  let offset = 64;
  const positions = new Map<string, { x: number; y: number; color: string }>();
  const branches = groups.map((group, index) => {
    const color = colors[index % colors.length];
    const height = collapsed.has(group.id) ? 70 : Math.max(70, group.taskIds.length * 82);
    const top = offset - 8;
    const baseY = offset + height / 2;
    const dy = groupDragging?.id === group.id ? groupDragging.dy : 0;
    const y = baseY + dy;
    if (!collapsed.has(group.id)) group.taskIds.forEach((id, i) => positions.set(id, {
      ...(dragging?.taskId === id ? dragging.position : { x: 514, y: offset + i * 82 + 35 + dy }), color,
    }));
    offset += height + 30;
    return { ...group, color, y, baseY, left: 238, top, right: 834, bottom: offset - 22 };
  });
  const canvasHeight = Math.max(540, offset + 25, ...[...positions.values()].map((p) => p.y + 64));
  const canvasWidth = Math.max(890, ...[...positions.values()].map((p) => p.x + 376));
  const rootY = Math.min(280, canvasHeight / 2);
  const visibleEdges = relations.filter((r) => positions.has(r.sourceId) && positions.has(r.targetId));
  const inspectingEdge = !!edgeId && !selectedId;
  const sideEdges = relations.filter((r) => inspectingEdge ? r.id === edgeId : !selectedId || r.sourceId === selectedId || r.targetId === selectedId)
    .sort((a, b) => Number(b.id === edgeId) - Number(a.id === edgeId) || Number(a.status === 'confirmed') - Number(b.status === 'confirmed'));

  function resetViewport() { setZoom(Math.max(.65, Math.min(1, ((viewport.current?.clientWidth || 790) - 24) / 890))); viewport.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' }); }
  function decide(edge: MapRelation, status: MapRelation['status']) {
    const current = snapshotRef.current;
    if (current) void commit({ ...current, relations: current.relations.map((r) => r.id === edge.id ? { ...r, status } : r) });
  }

  async function linkSelected() {
    const next = linkTasks(snapshotRef.current, selectedTasks, tasks);
    if (!next) return;
    await commit(next);
    setMultiSelection(new Set()); setSelectedId(null); setEdgeId(null); setFocusOnly(false); setShowRelations(true);
  }

  function toggleFullscreen() {
    canvasScroll.current = { left: viewport.current?.scrollLeft || 0, top: viewport.current?.scrollTop || 0 };
    onFullscreenChange(!isFullscreen);
  }

  const content = (
    <section className={`tasks-container ${styles.map} ${isFullscreen ? styles.fullscreen : ''}`} role={isFullscreen && !detail ? 'dialog' : undefined} aria-modal={isFullscreen && !detail || undefined} aria-label={isFullscreen ? '任务地图全屏' : '任务地图'} aria-busy={analyzing || regrouping}>
      <div className={`tasks-header ${styles.heading}`}>
        <h2 className="icon-heading"><GitBranch size={20} />任务地图</h2>
        <div className={styles.headerControls}>
          <button className={styles.analyzeButton} disabled={!loaded || analyzing || !tasks.length || tasks.length > 80} onClick={() => void analyze()} title={`${hasAnalysis ? `上次整理 ${analysisTime} · ${snapshot?.model}` : '分析当前范围的任务分类与关联'}${usage ? ` · 今日剩余 ${usage.remaining}/${usage.limit} 次` : ''}`}>
            {analyzing ? <LoaderCircle size={15} className={styles.spin} /> : <RotateCcw size={14} />}{analyzing ? '分析中…' : hasAnalysis ? '重新分析' : '智能整理'}
          </button>
        <div className={`filter-tabs ${styles.segment}`} aria-label="地图排列方式">
          <button className={`filter-tab ${mode === 'projects' ? 'active' : ''}`} aria-pressed={mode === 'projects'} onClick={() => { setMode('projects'); setCollapsed(new Set()); }}>按项目</button>
          <button className={`filter-tab ${mode === 'themes' ? 'active' : ''}`} aria-pressed={mode === 'themes'} disabled={!snapshot?.groups.length} onClick={() => { setMode('themes'); setCollapsed(new Set()); }}>按主题</button>
        </div>
        <div className={styles.headingActions}>
          {!saved && snapshot && <button onClick={() => void commit(snapshot)}>重试保存</button>}
          {orderSaveFailed && <button onClick={() => void saveOrder(orderRef.current)}>重试保存顺序</button>}
          <label className={styles.check}><input type="checkbox" checked={includeCompleted} disabled={analyzing} onChange={(e) => onIncludeCompleted(e.target.checked)} />含已完成</label>
          <label className={styles.check}><input type="checkbox" checked={showRelations} onChange={(e) => setShowRelations(e.target.checked)} />显示关联</label>
          <details ref={displaySettings} className={styles.displaySettings}>
            <summary aria-label="显示设置" title="显示设置"><SlidersHorizontal size={15} /></summary>
            <div className={styles.displayMenu}>
              <span className={styles.aiInfo}>{usage && usage.resetsAt > Date.now() ? `今日剩余 ${usage.remaining}/${usage.limit} 次` : 'AI 用量将在连接后显示'}<br />每日北京时间 0 点更新</span>
              <button className={styles.aiInfoButton} onClick={() => { setShowConsent(true); if (displaySettings.current) displaySettings.current.open = false; }}>AI 数据使用说明</button>
            </div>
          </details>
        </div>
        <label className={styles.search}><Search size={15} /><input aria-label="搜索地图任务" placeholder="搜索地图中的任务" value={search} onChange={(e) => { setSearch(e.target.value); setMultiSelection(new Set()); }} /></label>
        </div>
      </div>
      {showConsent && <div className={styles.consent} role="region" aria-label="AI 数据使用说明">
        <div><strong>使用 AI 整理任务</strong><p>将向 AI 服务发送当前范围的任务标题、项目、状态及最近 3 条文字进展，用于归纳主题和关联。图片和附件不发送，地图结果保存在本机。服务端不保存任务正文；模型服务商仍会处理这些文字。</p><p>无需配置密钥。{usage ? `每个浏览器每天可用 ${usage.limit} 次。` : ''}AI 建议需要你自行确认。</p></div>
        <div className={styles.consentActions}><button disabled={analyzing} onClick={() => setShowConsent(false)}>取消</button><button disabled={analyzing || !tasks.length || tasks.length > 80} onClick={() => void analyze(true)}>同意并开始整理</button></div>
      </div>}
      {(analyzing || stale || !hasAnalysis || tasks.length > 80) && <div className={styles.notice}>
        {(analyzing || stale || !hasAnalysis) && <span>{analyzing ? '正在分析分类与关联…' : stale ? '任务有更新，可重新分析' : '智能整理后可查看主题与关联建议'}</span>}
        {tasks.length > 80 && <strong>请在顶部选择项目，将范围缩小至 80 个任务以内。</strong>}
        {!hasAnalysis && health && !health.ready && <span>分析后端暂不可用，仍可浏览项目地图。</span>}
      </div>}
      {error && <div className={styles.error} role="alert">{error}<button aria-label="关闭错误提示" onClick={() => setError('')}><X size={15} /></button></div>}
      <div className={`${styles.workspace} ${inspectorOpen ? styles.withInspector : ''}`}>
        <div className={styles.canvasArea}>
          <button ref={fullscreenButton} className={styles.canvasFullscreen} aria-label={isFullscreen ? '退出全屏' : '全屏查看任务地图'} onClick={toggleFullscreen} title={isFullscreen ? '退出全屏（Esc）' : '全屏查看任务地图'}>
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          {selectedTasks.length > 1 && <div className={styles.selectionBar} role="region" aria-label="手动关联所选任务">
            <span>已选 {selectedTasks.length} 项</span>
            <button disabled={!loaded || analyzing || regrouping} title="将所选任务两两关联" onClick={() => void linkSelected()}><Link2 size={14} />关联所选任务</button>
            <button onClick={() => setMultiSelection(new Set())}>清除选择</button>
          </div>}
          {groupDragging ? <div className={styles.dragHint} role="status">{groupDragging.target ? '松开调整分类顺序，任务随分类自动排列' : '上下拖动分类；画布外松开取消'}</div> : dragging && <div className={styles.dragHint} role="status">{dragging.targetId ? `松开：${dragging.beforeId ? '插入任务前方' : '放到分类末尾'}，自动排列` : '拖到任务之间调整顺序；空白处松开取消'}</div>}
          <div className={styles.viewport} ref={viewport} tabIndex={0} aria-label="任务地图画布，可滚动查看" style={{ '--map-base-width': `${890 * zoom}px` } as CSSProperties}>
            {!shown.length ? <div className={styles.empty}><GitBranch size={26} /><h3>{tasks.length ? '没有匹配的任务' : '暂无任务'}</h3><p>{tasks.length ? '试试其他关键词，或取消聚焦。' : '添加任务后即可查看地图。'}</p></div>
              : <div className={styles.drawing} style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}>
                <div ref={canvas} className={styles.canvas} style={{ width: canvasWidth, height: canvasHeight, transform: `scale(${zoom})` }}>
                  <svg className={styles.lines} width={canvasWidth} height={canvasHeight} aria-hidden="true">
                    <defs><marker id={`${marker}-arrow`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="var(--primary)" /></marker></defs>
                    {branches.filter((branch) => branch.id === dragging?.targetId).map((branch) => <rect key={branch.id} className={styles.dropZone} x={branch.left} y={branch.top} width={branch.right - branch.left} height={branch.bottom - branch.top} rx={8} />)}
                    {dragging?.targetId && <g className={styles.insertMarker}><line x1={502} y1={dragging.lineY} x2={806} y2={dragging.lineY} /><circle cx={502} cy={dragging.lineY} r={3} /></g>}
                    {groupDragging?.target && <g className={styles.insertMarker}><line x1={238} y1={groupDragging.target.lineY} x2={834} y2={groupDragging.target.lineY} /><circle cx={238} cy={groupDragging.target.lineY} r={3} /></g>}
                    {branches.map((b) => <g key={b.id} stroke={b.color} fill="none" strokeWidth="2" opacity=".5">
                      <path d={`M198 ${rootY} C225 ${rootY} 210 ${b.y} 252 ${b.y}`} />
                      {!collapsed.has(b.id) && b.taskIds.map((id) => { const p = positions.get(id)!; const fromX = p.x >= 436 ? 436 : 252; const toX = p.x >= 436 ? p.x : p.x + 280; const bend = (fromX + toX) / 2; return <path key={id} d={`M${fromX} ${b.y} C${bend} ${b.y} ${bend} ${p.y} ${toX} ${p.y}`} />; })}
                    </g>)}
                    {showRelations && visibleEdges.map((r, index) => {
                      const s = positions.get(r.sourceId)!; const t = positions.get(r.targetId)!;
                      const active = edgeId === r.id || !!selectedId && [r.sourceId, r.targetId].includes(selectedId);
                      const x = Math.max(s.x, t.x) + 316 + (index % 3) * 16;
                      const d = `M${s.x + 280} ${s.y} C${x} ${s.y} ${x} ${t.y} ${t.x + 280} ${t.y}`;
                      return <g key={r.id}><path d={d} fill="none" stroke="var(--primary)" strokeWidth={active ? 2.5 : 1.5} opacity={active ? .9 : .3}
                        strokeDasharray={r.status === 'suggested' ? '5 5' : undefined} markerEnd={r.type === 'depends_on' ? `url(#${marker}-arrow)` : undefined} />
                        <path d={d} fill="none" stroke="transparent" strokeWidth="16" style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                          onClick={() => { setEdgeId(r.id); setSelectedId(null); setMultiSelection(new Set()); setInspectorOpen(true); }}><title>{relationLabels[r.type]}：{r.reason}</title></path></g>;
                    })}
                  </svg>
                  <button className={styles.root} style={{ left: 24, top: rootY - 37 }} onClick={() => { setSelectedId(null); setEdgeId(null); setMultiSelection(new Set()); setFocusOnly(false); }}><GitBranch size={18} /><strong>{name}</strong><span>{shown.length} 个任务</span></button>
                  {branches.map((b) => <button key={b.id} data-map-group-id={b.id} data-map-group-name={b.name} className={`${styles.branch} ${dragging?.targetId === b.id ? styles.dropTarget : ''} ${groupDragging?.id === b.id ? styles.dragging : ''}`} style={{ left: 252, top: b.y - 28, '--branch-color': b.color } as CSSProperties}
                    onPointerDown={(e) => startDrag(e, b.id, { x: 252, y: b.top }, 'group')} onPointerMove={moveDrag} onPointerUp={finishDrag} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
                    title="上下拖动调整分类顺序；点击展开或折叠"
                    aria-expanded={!collapsed.has(b.id)} onClick={() => { if (suppressClick.current.id === b.id && performance.now() < suppressClick.current.until) return; setCollapsed((prev) => { const next = new Set(prev); if (next.has(b.id)) next.delete(b.id); else next.add(b.id); return next; }); }}>
                    {collapsed.has(b.id) ? <ChevronRight size={15} /> : <ChevronDown size={15} />}<strong>{b.name}</strong><span>{b.taskIds.length}</span>
                  </button>)}
                  {shown.map((task) => {
                    const p = positions.get(task.id); if (!p) return null;
                    const isConnected = selectedId && connected.has(task.id);
                    return <button key={task.id} data-map-task-id={task.id} data-map-group-id={groups.find((group) => group.taskIds.includes(task.id))?.id} className={`${styles.task} ${selectedId === task.id || multiSelection.has(task.id) ? styles.selected : ''} ${selectedId && !isConnected ? styles.dimmed : ''} ${dragging?.taskId === task.id ? styles.dragging : ''}`}
                      style={{ left: p.x, top: p.y - 32, '--branch-color': p.color } as CSSProperties}
                      onPointerDown={(e) => startDrag(e, task.id, p)} onPointerMove={moveDrag} onPointerUp={finishDrag}
                      onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
                      onContextMenu={(event) => { if (event.ctrlKey) event.preventDefault(); }}
                      onClick={(event) => {
                        if (suppressClick.current.id === task.id && performance.now() < suppressClick.current.until) return;
                        selectTask(task.id, event.ctrlKey || event.metaKey);
                      }}
                      onDoubleClick={(event) => { if (!event.ctrlKey && !event.metaKey && (suppressClick.current.id !== task.id || performance.now() >= suppressClick.current.until)) setDetailId(task.id); }} aria-pressed={selectedId === task.id || multiSelection.has(task.id)} title="Ctrl / Command 点击多选关联；拖动排序或变更分类；双击查看详情">
                      <span className={`${styles.taskStatus} ${task.completed ? styles.completed : ''}`}>{task.completed ? <Check size={13} /> : <Circle size={12} />}</span>
                      <span className={styles.taskText}><strong>{task.title}</strong><small>{statusName(task)}{task.deadline ? ` · 截止 ${task.deadline.slice(5)}` : ''}</small></span>
                      {relations.some((r) => [r.sourceId, r.targetId].includes(task.id)) && <Link2 size={13} className={styles.linkIcon} />}
                    </button>;
                  })}
                </div>
              </div>}
          </div>
          <div className={styles.canvasFooter}><div><span className={styles.legendLine} />已确认<span className={`${styles.legendLine} ${styles.dashed}`} />AI 建议</div><span>Ctrl / Command 点击多选关联 · 拖动排序与分类</span></div>
          <div className={styles.zoom}><button aria-label="缩小地图" onClick={() => setZoom((v) => Math.max(.4, v - .1))}><Minus size={15} /></button><span>{Math.round(zoom * 100)}%</span><button aria-label="放大地图" onClick={() => setZoom((v) => Math.min(1.6, v + .1))}><Plus size={15} /></button><button aria-label="重置视图" onClick={resetViewport} title="适应宽度并回到起点"><RotateCcw size={14} /></button></div>
        </div>
        <aside className={styles.inspector} aria-label="任务与关联详情" hidden={!inspectorOpen}>
          <div className={styles.inspectorHeader}><span>{selected ? '任务详情' : inspectingEdge ? '关联详情' : '关联与分类'}</span><div>{selected && <button aria-label="取消选中任务" onClick={() => { setSelectedId(null); setFocusOnly(false); }}><ChevronRight size={15} style={{ transform: 'rotate(180deg)' }} /></button>}<button aria-label="收起详情面板" onClick={() => setInspectorOpen(false)}><X size={15} /></button></div></div>
          {selected ? <div className={styles.taskDetails}>
            <span className={styles.eyebrow}>{statusName(selected)} · {projects.find((p) => p.id === selected.projectId)?.name || '未分项目'}</span>
            <h3>{selected.title}</h3>
            <div className={styles.detailActions}><button onClick={() => setDetailId(selected.id)}>打开完整详情</button><button aria-pressed={focusOnly} onClick={() => setFocusOnly((v) => !v)}><Focus size={13} />{focusOnly ? '显示全部' : '聚焦关联'}</button></div>
            {snapshot && <label className={styles.themeSelect}>所属主题<select aria-label="调整任务主题" value={snapshot.groups.find((g) => g.taskIds.includes(selected.id))?.name || ''}
              onChange={(e) => void commit(moveToTheme(snapshot, [selected.id], e.target.value))}>
              <option value="" disabled>待分类</option>{snapshot.groups.map((g) => <option key={g.id} value={g.name}>{g.name}</option>)}
            </select></label>}
            {selected.progress.length > 0 && <div className={styles.recent}><span>最近进展</span><p>{[...selected.progress].sort((a, b) => b.time.localeCompare(a.time))[0].content.slice(0, 220)}</p></div>}
          </div> : !inspectingEdge && <div className={styles.overview}><div className={styles.stat}><span>{relations.filter((r) => r.status === 'suggested').length} 条待确认</span><span>{relations.filter((r) => r.status === 'confirmed').length} 条已确认</span></div></div>}
          <div className={styles.edgeHeading}><Link2 size={14} />{selected ? '与此任务有关' : inspectingEdge ? '当前关联' : '关联建议'}<span>{sideEdges.length}</span></div>
          {sideEdges.length ? sideEdges.map((edge) => <article key={edge.id} className={`${styles.edgeCard} ${edge.id === edgeId ? styles.activeEdge : ''}`}>
            <div className={styles.edgeType}><strong>{relationLabels[edge.type]}</strong><span>{edge.origin === 'manual' ? '手动关联' : edge.status === 'confirmed' ? '已确认' : 'AI 建议'}</span></div>
            <button className={styles.edgeTask} onClick={() => { setSelectedId(edge.sourceId); setEdgeId(edge.id); }}>{byId.get(edge.sourceId)?.title}</button>
            <span className={styles.edgeDirection}>{edge.type === 'depends_on' ? '↓ 前置完成后推进' : '↕'}</span>
            <button className={styles.edgeTask} onClick={() => { setSelectedId(edge.targetId); setEdgeId(edge.id); }}>{byId.get(edge.targetId)?.title}</button>
            {edge.origin !== 'manual' && <p>{edge.reason}</p>}
            {edge.origin !== 'manual' && <details><summary>查看原文依据</summary>{edge.evidence.map((e, i) => <blockquote key={i}><small>{byId.get(e.taskId)?.title}</small>“{e.quote}”</blockquote>)}</details>}
            <div className={styles.edgeActions}>{edge.origin === 'manual' ? <button onClick={() => decide(edge, 'dismissed')}>取消关联</button> : <>{edge.status === 'suggested' ? <button onClick={() => decide(edge, 'confirmed')}><Check size={13} />确认关联</button> : <button onClick={() => decide(edge, 'suggested')}><RotateCcw size={12} />撤销确认</button>}<button onClick={() => decide(edge, 'dismissed')}>忽略</button></>}</div>
          </article>) : <div className={styles.noEdges}><GitBranch size={25} /><p>{inspectingEdge ? '这条关联已被取消或忽略。' : hasAnalysis ? '暂未发现有充分依据的关联。' : '按住 Ctrl / Command 多选任务可手动关联，也可使用智能整理。'}</p></div>}
          {!!snapshot?.groups.length && !selected && !inspectingEdge && <div className={styles.themeEditor}><span className={styles.edgeHeading}>调整主题名称</span><p>修改名称会保留到下一次分析。</p>{snapshot.groups.map((g) => <label key={`${g.id}-${g.name}`}><input aria-label={`主题名称：${g.name}`} defaultValue={g.name} maxLength={24} onBlur={(e) => { if (e.target.value.trim() && e.target.value.trim() !== g.name) void commit(moveToTheme(snapshot, g.taskIds, e.target.value)); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} /><span>{g.taskIds.length}</span></label>)}</div>}
          {snapshot && !inspectingEdge && snapshot.relations.some((r) => r.status === 'dismissed' && r.origin !== 'manual' && byId.has(r.sourceId) && byId.has(r.targetId)) && <details className={styles.dismissed}>
            <summary>已忽略的建议</summary>{snapshot.relations.filter((r) => r.status === 'dismissed' && r.origin !== 'manual' && byId.has(r.sourceId) && byId.has(r.targetId)).map((r) => <div key={r.id}><p>{byId.get(r.sourceId)?.title} ↔ {byId.get(r.targetId)?.title}</p><button onClick={() => decide(r, 'suggested')}>恢复建议</button></div>)}
          </details>}
        </aside>
      </div>
      <details className={styles.privacy}><summary>分析范围与数据说明</summary><p>整理时，当前范围任务的标题与最近 3 条文字进展会发送至 AI 服务；不发送图片附件。主题调整只影响地图，不改变所属项目。</p></details>
      {detail && <TaskDetailModal task={detail} searchTerm="" onClose={() => setDetailId(null)} onNavigateTask={setDetailId} />}
    </section>
  );
  return isFullscreen ? createPortal(content, document.body) : content;
}
