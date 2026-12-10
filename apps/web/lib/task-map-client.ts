import { getSetting, setSetting } from '@/db';

export const taskMapApi = (process.env.NEXT_PUBLIC_TASK_MAP_API_URL || `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/task-map-api`).replace(/\/$/, '');
export const taskMapConsentKey = `taskMap:ai-consent:v1:${taskMapApi}`;
const credentialKey = `taskMap:ai-session:${taskMapApi}`;
export interface MapUsage { limit: number; remaining: number; resetsAt: number }
interface Credential { token: string; expiresAt: number }
let pendingCredential: Promise<Credential> | null = null;

function storedCredential(text: string | undefined): Credential | null {
  if (!text) return null;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return null; }
  if (!value || typeof value !== 'object' || !('token' in value) || !('expiresAt' in value)
    || typeof value.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.token)
    || typeof value.expiresAt !== 'number' || value.expiresAt <= Date.now() + 60000) return null;
  return { token: value.token, expiresAt: value.expiresAt };
}

export function readMapUsage(value: unknown): MapUsage | null {
  if (!value || typeof value !== 'object' || !('usage' in value)) return null;
  const usage = value.usage;
  if (!usage || typeof usage !== 'object' || !('limit' in usage) || !('remaining' in usage) || !('resetsAt' in usage)) return null;
  return typeof usage.limit === 'number' && typeof usage.remaining === 'number' && typeof usage.resetsAt === 'number'
    ? { limit: usage.limit, remaining: usage.remaining, resetsAt: usage.resetsAt } : null;
}

async function json(response: Response): Promise<unknown> {
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('AI 服务暂时无法连接，请稍后重试。');
  return response.json();
}
function message(value: unknown) {
  return value && typeof value === 'object' && 'error' in value && typeof value.error === 'string'
    ? value.error : 'AI 服务暂时无法连接，请稍后重试。';
}

async function credential(): Promise<Credential> {
  if (pendingCredential) return pendingCredential;
  pendingCredential = (async () => {
    const stored = storedCredential(await getSetting(credentialKey));
    if (stored) return stored;
    const response = await fetch(`${taskMapApi}/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: '{}', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const value = await json(response);
    if (!response.ok) throw new Error(message(value));
    if (!value || typeof value !== 'object' || !('token' in value) || !('expiresAt' in value)
      || typeof value.token !== 'string' || typeof value.expiresAt !== 'number') throw new Error('无法取得 AI 访问凭证，请重试。');
    const result = { token: value.token, expiresAt: value.expiresAt };
    await setSetting(credentialKey, JSON.stringify(result));
    return result;
  })().finally(() => { pendingCredential = null; });
  return pendingCredential;
}

export async function requestTaskMap(path: '/usage' | '/analyze', options: RequestInit = {}, onUsage?: (value: MapUsage) => void): Promise<unknown> {
  // Only renew a rejected credential once. Never retry a model request after a
  // timeout or server error, because the first request may already be billed.
  for (let attempt = 0; attempt < 2; attempt++) {
    const session = await credential();
    const response = await fetch(`${taskMapApi}${path}`, { ...options, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` } });
    const value = await json(response);
    const usage = readMapUsage(value);
    if (usage) onUsage?.(usage);
    if (response.status === 401 && attempt === 0) { await setSetting(credentialKey, ''); continue; }
    if (!response.ok) throw new Error(message(value));
    return value;
  }
  throw new Error('访问凭证已失效，请刷新后重试。');
}
