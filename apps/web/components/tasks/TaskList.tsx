'use client';

import { useMemo, useState } from 'react';
import { useTaskStore } from '@/store/taskStore';
import TaskItem from './TaskItem';
import EmptyState from '@/components/ui/EmptyState';
import DateFilterButton from '@/components/DateFilterButton';
import { TaskDetailModal } from './TaskDetailModal';
import { FilterType } from '@/types';
import { ListTodo } from 'lucide-react';
import type { Task } from '@/types';

type QuickFilter = 'due' | 'priority' | 'stale' | null;

function isTodayDeadline(task: Task, today: string) {
  return !task.completed && !task.stuck && Boolean(task.deadline?.slice(0, 10) === today);
}

function isStale(task: Task, cutoff: number) {
  const latest = task.progress.reduce((time, item) => Math.max(time, new Date(item.time).getTime()), new Date(task.createdAt).getTime());
  return !task.completed && !task.stuck && latest < cutoff;
}

const filterLabels: Record<FilterType, string> = {
  all: '全部',
  active: '进行中',
  completed: '已完成',
  stuck: '僵持中',
  high: '高优先级',
  overdue: '已逾期',
};

function formatLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function TaskList() {
  const {
    getFilteredTasks,
    getStats,
    currentFilter,
    setFilter,
    completedTasksCollapsed,
    stuckTasksCollapsed,
    toggleCompletedTasks,
    toggleStuckTasks,
    searchTerm,
    highlightTaskId,
    dateFilter,
    setDateFilter,
    tasks: allTasks,
    currentProjectId,
  } = useTaskStore();

  const [quickFilter, setQuickFilter] = useState<QuickFilter>(null);
  const [showReview, setShowReview] = useState(false);
  const today = formatLocalDate(new Date());
  const [weekAgo] = useState(() => Date.now() - 7 * 24 * 60 * 60 * 1000);
  const scopedTasks = allTasks.filter((task) => !currentProjectId || task.projectId === currentProjectId);
  const quickCounts = {
    due: scopedTasks.filter((task) => isTodayDeadline(task, today)).length,
    priority: scopedTasks.filter((task) => task.priority === 'high' && !task.completed && !task.stuck).length,
    stale: scopedTasks.filter((task) => isStale(task, weekAgo)).length,
  };
  const tasks = getFilteredTasks().filter((task) =>
    quickFilter === 'due' ? isTodayDeadline(task, today) :
    quickFilter === 'priority' ? task.priority === 'high' && !task.completed && !task.stuck :
    quickFilter === 'stale' ? isStale(task, weekAgo) : true
  );
  const stats = getStats();
  const [modalTaskId, setModalTaskId] = useState<string | null>(null);
  const modalTask = useMemo(() => allTasks.find((t) => t.id === modalTaskId), [allTasks, modalTaskId]);

  const activeTasks = tasks.filter((t) => !t.completed && !t.stuck);
  const stuckTasks = tasks.filter((t) => t.stuck);
  const completedTasks = tasks.filter((t) => t.completed && !t.stuck);
  const todayFilter = useMemo(() => {
    const today = formatLocalDate(new Date());
    return `${today}..${today}`;
  }, []);

  return (
    <div className="tasks-container">
      <div className="tasks-header">
        <h2 className="icon-heading"><ListTodo size={20} />任务列表</h2>
        <div className="filter-tabs">
        {(['all', 'active', 'completed', 'stuck', 'high', 'overdue'] as FilterType[]).map(
          (f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`filter-tab ${currentFilter === f ? 'active' : ''}`}
            >
              {filterLabels[f]}
              <span className="count">
                {f === 'all' && stats.total}
                {f === 'active' && stats.active}
                {f === 'completed' && stats.completed}
                {f === 'stuck' && stats.stuck}
                {f === 'high' && stats.high}
                {f === 'overdue' && stats.overdue}
              </span>
            </button>
          )
        )}
        <button
          onClick={() => setDateFilter(dateFilter === todayFilter ? null : todayFilter)}
          className={`filter-tab ${dateFilter === todayFilter ? 'active' : ''}`}
          title="筛选今日任务"
        >
          今日
        </button>
        <DateFilterButton />
        </div>
      </div>

      <div className="local-quick-row" aria-label="任务速览">
        <span className="local-quick-label">先看这些</span>
        {([['due', '今天到期', quickCounts.due], ['priority', '高优先级', quickCounts.priority], ['stale', '7 天无进展', quickCounts.stale]] as const).map(([key, label, count]) => (
          <button key={key} type="button" className={`local-quick-chip ${quickFilter === key ? 'active' : ''}`} onClick={() => {
            setQuickFilter(quickFilter === key ? null : key);
            setFilter('all');
            setDateFilter(null);
          }}>{label} <strong>{count}</strong></button>
        ))}
        <button type="button" className="local-review-link" onClick={() => setShowReview(true)}>本周回顾</button>
      </div>
      {searchTerm.trim() && <p className="local-search-summary">搜索“{searchTerm.trim()}”：找到 {tasks.length} 条任务（含标题、进展和项目名）</p>}

      {tasks.length === 0 ? (
        <EmptyState searchTerm={searchTerm} />
      ) : (
        <ul className="task-list" id="taskList">
          {activeTasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              searchTerm={searchTerm}
              highlight={highlightTaskId === task.id}
              onClickDetail={() => setModalTaskId(task.id)}
            />
          ))}

          {stuckTasks.length > 0 && (
            <li
              className="stuck-divider"
              onClick={toggleStuckTasks}
            >
              <span className={`divider-triangle ${stuckTasksCollapsed ? 'collapsed' : ''}`} />
              <span className="divider-text">
                僵持中任务 ({stuckTasks.length})
              </span>
            </li>
          )}

          {!stuckTasksCollapsed &&
            stuckTasks.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                searchTerm={searchTerm}
                highlight={highlightTaskId === task.id}
                onClickDetail={() => setModalTaskId(task.id)}
              />
            ))}

          {completedTasks.length > 0 && (
            <li
              className="completed-divider"
              onClick={toggleCompletedTasks}
            >
              <span className={`divider-triangle ${completedTasksCollapsed ? 'collapsed' : ''}`} />
              <span className="divider-text">
                已完成任务 ({completedTasks.length})
              </span>
            </li>
          )}

          {!completedTasksCollapsed &&
            completedTasks.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                searchTerm={searchTerm}
                highlight={highlightTaskId === task.id}
                onClickDetail={() => setModalTaskId(task.id)}
              />
            ))}
        </ul>
      )}

      {modalTask && (
        <TaskDetailModal
          task={modalTask}
          searchTerm={searchTerm}
          onClose={() => setModalTaskId(null)}
          onNavigateTask={setModalTaskId}
        />
      )}
      {showReview && (
        <div className="local-modal-backdrop" onClick={() => setShowReview(false)}>
          <section className="local-review-panel" role="dialog" aria-modal="true" aria-labelledby="local-review-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="local-review-close" onClick={() => setShowReview(false)} aria-label="关闭">×</button>
            <h2 id="local-review-title">本周回顾</h2>
            <p>最近 7 天完成 {scopedTasks.filter((task) => task.completedAt && new Date(task.completedAt).getTime() >= weekAgo).length} 条任务，新增 {scopedTasks.flatMap((task) => task.progress).filter((item) => new Date(item.time).getTime() >= weekAgo).length} 条进展。</p>
            <h3>最近有进展</h3>
            <ul>{scopedTasks.filter((task) => task.progress.some((item) => new Date(item.time).getTime() >= weekAgo)).slice(0, 8).map((task) => <li key={task.id}>{task.title}</li>)}</ul>
            <h3>值得继续跟进</h3>
            <ul>{scopedTasks.filter((task) => isStale(task, weekAgo)).slice(0, 8).map((task) => <li key={task.id}>{task.title}</li>)}</ul>
          </section>
        </div>
      )}
    </div>
  );
}
