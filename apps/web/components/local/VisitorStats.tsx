'use client';

import { useEffect, useState } from 'react';

const visitorKey = 'taskdada-visitor-v1';
let pageEvent: string | undefined;
let visitor: string | undefined;
let pending: Promise<void> | undefined;
const endpoint = (process.env.NEXT_PUBLIC_VISIT_API_URL || process.env.NEXT_PUBLIC_TASK_MAP_API_URL
  || `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/task-map-api`).replace(/\/$/, '');

function recordVisit() {
  if (process.env.NODE_ENV !== 'production' && !process.env.NEXT_PUBLIC_VISIT_API_URL) return null;
  if (!pending) {
    pageEvent ||= crypto.randomUUID();
    try {
      const stored = localStorage.getItem(visitorKey);
      visitor = stored && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(stored) ? stored : crypto.randomUUID();
      localStorage.setItem(visitorKey, visitor);
    } catch {
      // Storage can be disabled in private browsing. Deduplicate this page
      // only; recording statistics must never prevent using local tasks.
      visitor ||= crypto.randomUUID();
    }
    pending = fetch(`${endpoint}/visit`, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ visitorId: visitor, eventId: pageEvent }),
      signal: AbortSignal.timeout(5000) }).then(() => undefined, () => undefined);
  }
  return pending;
}

export function PageVisitTracker() {
  useEffect(() => { recordVisit(); }, []);
  return null;
}

export default function VisitorStats() {
  const [stats, setStats] = useState<{ visitors: number; views: number } | null>(null);

  useEffect(() => {
    const recorded = recordVisit();
    if (!recorded) return;
    let active = true;
    recorded.then(async () => {
      try {
        const response = await fetch(`${endpoint}/stats`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (!response.ok) return;
        const value: unknown = await response.json();
        if (active && value && typeof value === 'object' && 'visitors' in value && 'views' in value
          && typeof value.visitors === 'number' && Number.isSafeInteger(value.visitors) && value.visitors >= 0
          && typeof value.views === 'number' && Number.isSafeInteger(value.views) && value.views >= 0) {
          setStats({ visitors: value.visitors, views: value.views });
        }
      } catch { /* Optional statistics stay hidden while offline. */ }
    });
    return () => { active = false; };
  }, []);

  if (!stats) return null;
  return <p className="local-visitor-stats" title="从统计功能上线后累计；访客按浏览器去重，清理浏览器数据或换设备会重复计数。">
    累计访客 {stats.visitors.toLocaleString('zh-CN')} 人<span aria-hidden="true"> · </span>累计访问 {stats.views.toLocaleString('zh-CN')} 次
  </p>;
}
