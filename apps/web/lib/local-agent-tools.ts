import { LOCAL_WORKSPACE_ID } from '@/lib/app-mode';
import { useTaskStore } from '@/store/taskStore';
import type { Priority, Task } from '@/types';

type AgentCommand = {
  id: string;
  tool: string;
  args: Record<string, unknown>;
};

function text(value: unknown, label: string, max = 10000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label}不能为空，且不能超过 ${max} 字`);
  }
  return value.trim();
}

function date(value: unknown, label: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label}需使用 YYYY-MM-DD 格式`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label}不是有效日期`);
  }
  return value;
}

function priority(value: unknown): Priority {
  if (value === 'low' || value === 'medium' || value === 'high') return value;
  throw new Error('优先级只能是 low、medium 或 high');
}

function taskById(id: unknown): Task {
  const taskId = text(id, '任务 ID', 100);
  const task = useTaskStore.getState().tasks.find((item) => item.id === taskId);
  if (!task) throw new Error(`未找到任务 ${taskId}`);
  return task;
}

function projectById(id: unknown): string {
  const projectId = text(id, '项目 ID', 100);
  if (!useTaskStore.getState().projects.some((item) => item.id === projectId)) {
    throw new Error(`未找到项目 ${projectId}`);
  }
  return projectId;
}

function taskSummary(task: Task) {
  return {
    id: task.id,
    code: task.code,
    title: task.title,
    projectId: task.projectId,
    priority: task.priority,
    completed: task.completed,
    stuck: task.stuck,
    createdAt: task.createdAt,
    startDate: task.startDate,
    deadline: task.deadline,
    completedAt: task.completedAt,
    progressCount: task.progress.length,
    lastProgressAt: task.progress.reduce<string | null>((latest, item) =>
      !latest || item.time > latest ? item.time : latest, null),
  };
}

export async function executeLocalAgentCommand(command: AgentCommand): Promise<unknown> {
  const { tool, args } = command;
  const state = useTaskStore.getState();
  if (!state.isHydrated) throw new Error('本地任务数据尚未加载完成');

  if (tool === 'list_projects') {
    return state.projects.map((project) => ({
      id: project.id,
      name: project.name,
      archived: project.archived,
      taskCount: state.tasks.filter((task) => task.projectId === project.id).length,
    }));
  }

  if (tool === 'list_tasks') {
    const projectId = args.projectId === undefined ? undefined : projectById(args.projectId);
    const status = args.status === undefined ? 'all' : args.status;
    if (!['all', 'active', 'completed', 'stuck', 'overdue'].includes(String(status))) {
      throw new Error('不支持的任务状态筛选');
    }
    const query = typeof args.query === 'string' ? args.query.trim().toLocaleLowerCase() : '';
    const limit = args.limit === undefined ? 50 : Number(args.limit);
    const offset = args.offset === undefined ? 0 : Number(args.offset);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0) {
      throw new Error('limit 必须为 1–100，offset 必须为非负整数');
    }
    const today = new Date().toLocaleDateString('sv-SE');
    const filtered = state.tasks.filter((task) => {
      if (projectId && task.projectId !== projectId) return false;
      if (query && !task.title.toLocaleLowerCase().includes(query)) return false;
      if (status === 'active' && (task.completed || task.stuck)) return false;
      if (status === 'completed' && !task.completed) return false;
      if (status === 'stuck' && !task.stuck) return false;
      if (status === 'overdue' && (task.completed || !task.deadline || task.deadline >= today)) return false;
      return true;
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { total: filtered.length, offset, tasks: filtered.slice(offset, offset + limit).map(taskSummary) };
  }

  if (tool === 'get_task') {
    const task = taskById(args.taskId);
    const progressOffset = args.progressOffset === undefined ? 0 : Number(args.progressOffset);
    const progressLimit = args.progressLimit === undefined ? 30 : Number(args.progressLimit);
    if (!Number.isInteger(progressOffset) || progressOffset < 0 || !Number.isInteger(progressLimit) || progressLimit < 1 || progressLimit > 50) {
      throw new Error('progressOffset 必须为非负整数，progressLimit 必须为 1–50');
    }
    return {
      ...taskSummary(task),
      progressOffset,
      progressTotal: task.progress.length,
      progress: task.progress.slice(progressOffset, progressOffset + progressLimit).map((item) => ({
        content: item.content.replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, '[内嵌图片已省略]').slice(0, 5000),
        contentTruncated: item.content.length > 5000,
        time: item.time,
        imageCount: item.images?.length || 0,
      })),
    };
  }

  if (tool === 'create_task') {
    const title = text(args.title, '任务标题', 200);
    const projectId = args.projectId === undefined ? undefined : projectById(args.projectId);
    const taskPriority = args.priority === undefined ? undefined : priority(args.priority);
    const deadline = args.deadline === undefined ? undefined : date(args.deadline, '截止日期');
    const startDate = args.startDate === undefined ? undefined : date(args.startDate, '开始日期');
    const initialProgress = args.initialProgress === undefined ? undefined : text(args.initialProgress, '初始进展');
    const taskId = await state.addTask(title, projectId);
    if (taskPriority) await useTaskStore.getState().setPriority(taskId, taskPriority);
    if (deadline !== undefined) await useTaskStore.getState().updateDeadline(taskId, deadline);
    if (startDate !== undefined) await useTaskStore.getState().updateStartDate(taskId, startDate);
    if (initialProgress) await useTaskStore.getState().addProgress(taskId, initialProgress);
    return taskSummary(taskById(taskId));
  }

  if (tool === 'add_progress') {
    const task = taskById(args.taskId);
    const content = text(args.content, '进展内容');
    await state.addProgress(task.id, content);
    return { taskId: task.id, progressCount: taskById(task.id).progress.length };
  }

  if (tool === 'update_task') {
    const task = taskById(args.taskId);
    const title = args.title === undefined ? undefined : text(args.title, '任务标题', 200);
    const taskPriority = args.priority === undefined ? undefined : priority(args.priority);
    const deadline = args.deadline === undefined ? undefined : date(args.deadline, '截止日期');
    const startDate = args.startDate === undefined ? undefined : date(args.startDate, '开始日期');
    const projectId = args.projectId === undefined ? undefined : args.projectId === null ? null : projectById(args.projectId);
    const completed = args.completed;
    if (completed !== undefined && typeof completed !== 'boolean') throw new Error('completed 必须是布尔值');
    if (title !== undefined) await state.updateTaskTitle(task.id, title);
    if (taskPriority !== undefined) await state.setPriority(task.id, taskPriority);
    if (deadline !== undefined) await state.updateDeadline(task.id, deadline);
    if (startDate !== undefined) await state.updateStartDate(task.id, startDate);
    if (projectId !== undefined) await state.moveTask(task.id, LOCAL_WORKSPACE_ID, projectId || undefined);
    if (completed !== undefined && completed !== taskById(task.id).completed) await state.toggleComplete(task.id);
    return taskSummary(taskById(task.id));
  }

  throw new Error(`不支持的工具：${tool}`);
}
