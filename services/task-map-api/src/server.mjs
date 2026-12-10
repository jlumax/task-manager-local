import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { AnalysisError, analyzeTasks, validateInput } from './analysis.mjs';
import { createAccess } from './access.mjs';

export function createMapServer({ config, access, analyze = analyzeTasks, maxConcurrent = 2, clientIpHeader = '',
  origins = ['http://localhost:4179', 'http://127.0.0.1:4179'] }) {
  if (!access) throw new Error('分析服务必须配置访问凭证与额度存储');
  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) throw new Error('并发数必须为正整数');
  const active = new Set();
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, data) => { res.writeHead(status); res.end(JSON.stringify(data)); };
    if (req.headers.origin && !origins.includes(req.headers.origin)) return send(403, { error: '此来源不能访问分析服务。' });
    if (req.headers.origin) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      return send(204, {});
    }
    if (req.method === 'GET' && req.url === '/health') {
      return send(200, { ready: !!(config.apiKey && config.baseUrl && config.model), model: config.model || null });
    }
    if (!((req.method === 'POST' && ['/session', '/analyze'].includes(req.url))
      || (req.method === 'GET' && req.url === '/usage'))) return send(404, { error: '接口不存在。' });
    const forwarded = clientIpHeader && req.headers[clientIpHeader];
    const ip = (typeof forwarded === 'string' && forwarded.length < 200 ? forwarded : req.socket.remoteAddress) || 'unknown';
    let id;
    try {
      if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) throw new AnalysisError('请求须使用 JSON。', 415);
      if (req.url !== '/session') id = access.authenticate(req.headers.authorization);
      if (req.url === '/usage') return send(200, { usage: access.usage(id) });
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > (req.url === '/session' ? 4096 : 300000)) throw new AnalysisError('请求内容过多，请缩小分析范围。', 413);
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString()); }
      catch { throw new AnalysisError('请求 JSON 格式无效。'); }
      if (req.url === '/session') return send(200, access.issue(ip));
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
      send(200, { ...result, usage: access.usage(id) });
    } catch (error) {
      send(error instanceof AnalysisError ? error.status : 500, {
        error: error instanceof AnalysisError ? error.message : '分析服务发生错误，请稍后重试。',
        ...(id ? { usage: access.usage(id) } : {}),
      });
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = {
    apiKey: process.env.TASK_MAP_API_KEY,
    baseUrl: process.env.TASK_MAP_BASE_URL,
    model: process.env.TASK_MAP_MODEL,
  };
  const origins = (process.env.TASK_MAP_ALLOWED_ORIGINS || 'http://localhost:4179,http://127.0.0.1:4179').split(',').map((s) => s.trim());
  const port = Number(process.env.TASK_MAP_PORT || 4181);
  const host = process.env.TASK_MAP_HOST || '127.0.0.1';
  const path = resolve(process.env.TASK_MAP_DATA_PATH || fileURLToPath(new URL('../.data/access.sqlite', import.meta.url)));
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  let secret = process.env.TASK_MAP_IDENTITY_SECRET;
  if (!secret) {
    if (!['127.0.0.1', '::1', 'localhost'].includes(host)) throw new Error('对外服务必须配置 TASK_MAP_IDENTITY_SECRET');
    const secretPath = `${path}.secret`;
    try { secret = readFileSync(secretPath, 'utf8'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      secret = randomBytes(32).toString('hex');
      writeFileSync(secretPath, secret, { mode: 0o600, flag: 'wx' });
    }
  }
  const access = createAccess({ path, secret,
    dailyLimit: Number(process.env.TASK_MAP_DAILY_LIMIT || 3),
    networkLimit: Number(process.env.TASK_MAP_NETWORK_LIMIT || 100),
    globalLimit: Number(process.env.TASK_MAP_GLOBAL_LIMIT || 500),
    sessionLimit: Number(process.env.TASK_MAP_SESSION_LIMIT || 30) });
  createMapServer({ config, origins, access,
    clientIpHeader: (process.env.TASK_MAP_CLIENT_IP_HEADER || '').toLowerCase(),
    maxConcurrent: Number(process.env.TASK_MAP_CONCURRENCY || 2) }).listen(port, host, () => {
    console.log(`TaskDada 地图分析后端：http://${host}:${port}（${config.apiKey ? '已配置模型' : '未配置模型'}）`);
  });
}
