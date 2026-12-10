import { createHash, createHmac, randomBytes } from 'node:crypto';
import { AnalysisError } from './analysis.mjs';

// Anonymous browser credentials, not an account identity. Network/global caps
// remain in force when a client clears storage or requests another credential.
export function createAccessStore({ db, transaction, secret, dailyLimit = 3, networkLimit = 100,
  globalLimit = 500, sessionLimit = 30, now = () => Date.now() }) {
  if (!secret || secret.length < 32) throw new Error('TASK_MAP_IDENTITY_SECRET 至少需要 32 个字符');
  for (const limit of [dailyLimit, networkLimit, globalLimit, sessionLimit]) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error('AI 额度必须为正整数');
  }
  db.exec(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS usage (day TEXT NOT NULL, subject TEXT NOT NULL, count INTEGER NOT NULL,
      PRIMARY KEY(day, subject));`);
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  const network = (ip) => `ip:${createHmac('sha256', secret).update(ip).digest('hex')}`;
  const day = () => new Date(now() + 8 * 3600000).toISOString().slice(0, 10);
  const count = (date, subject) => db.prepare('SELECT count FROM usage WHERE day=? AND subject=?').get(date, subject)?.count || 0;
  const add = (date, subject, amount = 1) => db.prepare(`INSERT INTO usage(day,subject,count) VALUES(?,?,?)
    ON CONFLICT(day,subject) DO UPDATE SET count=MAX(0,count+excluded.count)`).run(date, subject, amount);
  function authenticate(header) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(header || '')?.[1];
    const id = token && hash(token);
    const session = id && db.prepare('SELECT expires FROM sessions WHERE id=?').get(id);
    if (!session || session.expires <= now()) throw new AnalysisError('访问凭证已过期，请重试。', 401);
    return id;
  }
  function usage(id) {
    const date = day();
    return { limit: dailyLimit, remaining: Math.max(0, dailyLimit - count(date, id)),
      resetsAt: new Date(`${date}T00:00:00+08:00`).getTime() + 86400000 };
  }
  return {
    authenticate, usage,
    issue(ip) {
      return transaction(() => {
        const date = day();
        const subject = `new:${network(ip)}`;
        if (count(date, subject) >= sessionLimit) throw new AnalysisError('此网络今天领取凭证较多，请明天再试。', 429);
        add(date, subject);
        db.prepare('DELETE FROM sessions WHERE expires<=?').run(now());
        db.prepare('DELETE FROM usage WHERE day<?').run(new Date(now() - 35 * 86400000).toISOString().slice(0, 10));
        const token = randomBytes(32).toString('base64url');
        const expiresAt = now() + 30 * 86400000;
        db.prepare('INSERT INTO sessions VALUES(?,?)').run(hash(token), expiresAt);
        return { token, expiresAt, usage: usage(hash(token)) };
      });
    },
    reserve(id, ip) {
      const date = day();
      transaction(() => {
        if (count(date, id) >= dailyLimit) throw new AnalysisError('今天的 AI 整理次数已用完，明天再来。', 429);
        if (count(date, network(ip)) >= networkLimit) throw new AnalysisError('此网络今天的 AI 请求较多，请明天再试。', 429);
        if (count(date, 'global') >= globalLimit) throw new AnalysisError('今天的 AI 服务额度已用完，请明天再试。', 429);
        if (count(date, `attempt:${id}`) >= dailyLimit * 3) throw new AnalysisError('今天重试次数较多，请明天再试。', 429);
        for (const subject of [id, network(ip), 'global', `attempt:${id}`]) add(date, subject);
      });
      // Provider failures refund browser quota, while network/global attempt
      // budgets still bound paid requests and repeated provider failures.
      let refunded = false;
      return { refund() { if (!refunded) { transaction(() => add(date, id, -1)); refunded = true; } } };
    },
    close() { db.close?.(); },
  };
}
