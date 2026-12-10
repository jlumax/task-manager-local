import { AnalysisError, analyzeTasks, validateInput } from './analysis.mjs';

export function createWorkerHandler({ access, config, origins, analyze = analyzeTasks, maxConcurrent = 2 }) {
  const active = new Set();
  return async (request) => {
    const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    const send = (status, data) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers });
    const origin = request.headers.get('Origin');
    if (origin && !origins.includes(origin)) return send(403, { error: '此来源不能访问分析服务。' });
    if (origin) { headers.set('Access-Control-Allow-Origin', origin); headers.set('Vary', 'Origin'); }
    if (request.method === 'OPTIONS') {
      headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      return send(204);
    }
    const path = new URL(request.url).pathname;
    if (request.method === 'GET' && path === '/health') {
      return send(200, { ready: !!(config.apiKey && config.baseUrl && config.model), model: config.model || null });
    }
    if (!((request.method === 'POST' && ['/session', '/analyze'].includes(path))
      || (request.method === 'GET' && path === '/usage'))) return send(404, { error: '接口不存在。' });
    let id;
    try {
      if (request.method === 'POST' && !request.headers.get('Content-Type')?.startsWith('application/json')) {
        throw new AnalysisError('请求须使用 JSON。', 415);
      }
      if (path !== '/session') id = access.authenticate(request.headers.get('Authorization'));
      if (path === '/usage') return send(200, { usage: access.usage(id) });
      const limit = path === '/session' ? 4096 : 300000;
      const reader = request.body?.getReader();
      const chunks = [];
      let size = 0;
      if (reader) {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > limit) { await reader.cancel(); throw new AnalysisError('请求内容过多，请缩小分析范围。', 413); }
          chunks.push(value);
        }
      }
      let body;
      try { body = JSON.parse(await new Blob(chunks).text()); }
      catch { throw new AnalysisError('请求 JSON 格式无效。'); }
      // Cloudflare overwrites this header at the public edge; never trust XFF.
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      if (path === '/session') return send(200, access.issue(ip));
      const tasks = validateInput(body);
      if (active.has(id)) throw new AnalysisError('已有分析正在进行，请稍后重试。', 429);
      if (active.size >= maxConcurrent) throw new AnalysisError('AI 服务繁忙，请稍后重试。', 429);
      if (!config.apiKey || !config.baseUrl || !config.model) throw new AnalysisError('AI 服务暂不可用，请稍后再试。', 503);
      const reservation = access.reserve(id, ip);
      active.add(id);
      let result;
      try { result = await analyze(tasks, config); }
      catch (error) { reservation.refund(); throw error; }
      finally { active.delete(id); }
      return send(200, { ...result, usage: access.usage(id) });
    } catch (error) {
      return send(error instanceof AnalysisError ? error.status : 500, {
        error: error instanceof AnalysisError ? error.message : '分析服务发生错误，请稍后重试。',
        ...(id ? { usage: access.usage(id) } : {}),
      });
    }
  };
}
