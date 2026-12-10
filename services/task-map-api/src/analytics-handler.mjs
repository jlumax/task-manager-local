import { AnalysisError } from './analysis.mjs';

export function createAnalyticsHandler({ store, origins }) {
  return async (request) => {
    const path = new URL(request.url).pathname;
    const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', 'Content-Type': 'application/json; charset=utf-8' });
    const send = (status, data) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers });
    const origin = request.headers.get('Origin');
    if (origin && origin !== new URL(request.url).origin && !origins.includes(origin)) return send(403, { error: '来源不允许。' });
    if (origin && origins.includes(origin)) { headers.set('Access-Control-Allow-Origin', origin); headers.set('Vary', 'Origin'); }
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', path === '/visit' ? 'POST, OPTIONS' : 'GET, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      return send(204);
    }
    try {
      if (path === '/stats' && request.method === 'GET') {
        return send(200, store.report());
      }
      if (path !== '/visit' || request.method !== 'POST') return send(404, { error: '接口不存在。' });
      if (!origin || !origins.includes(origin)) return send(403, { error: '来源不允许。' });
      if (!request.headers.get('Content-Type')?.startsWith('application/json')) return send(415, { error: '须使用 JSON。' });
      const reader = request.body?.getReader();
      const chunks = []; let size = 0;
      if (reader) for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 1024) { await reader.cancel(); return send(413, { error: '记录内容过多。' }); }
        chunks.push(value);
      }
      let body;
      try { body = JSON.parse(await new Blob(chunks).text()); }
      catch { return send(400, { error: 'JSON 无效。' }); }
      store.record(body, request.headers.get('CF-Connecting-IP') || 'unknown');
      return send(204);
    } catch (error) {
      return send(error instanceof AnalysisError ? error.status : 500,
        { error: error instanceof AnalysisError ? error.message : '统计暂不可用。' });
    }
  };
}
