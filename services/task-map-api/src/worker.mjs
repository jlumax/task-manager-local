import { DurableObject } from 'cloudflare:workers';
import { createAccessStore } from './access-store.mjs';
import { createWorkerHandler } from './worker-handler.mjs';
import { createAnalyticsStore } from './analytics.mjs';
import { createAnalyticsHandler } from './analytics-handler.mjs';

// One named object owns the global budget and concurrency guard. Its SQLite
// counters survive deployments, idle eviction and isolate restarts.
export class MapState extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const db = {
      exec: (sql) => ctx.storage.sql.exec(sql),
      prepare: (sql) => ({
        get: (...args) => ctx.storage.sql.exec(sql, ...args).toArray()[0],
        run: (...args) => ctx.storage.sql.exec(sql, ...args),
      }),
    };
    const access = createAccessStore({ db, secret: env.TASK_MAP_IDENTITY_SECRET,
      transaction: (run) => ctx.storage.transactionSync(run) });
    this.handle = createWorkerHandler({ access, config: {
      apiKey: env.TASK_MAP_API_KEY, baseUrl: env.TASK_MAP_BASE_URL, model: env.TASK_MAP_MODEL,
    }, origins: env.TASK_MAP_ALLOWED_ORIGINS.split(',').map((s) => s.trim()) });
    this.analytics = createAnalyticsHandler({
      store: createAnalyticsStore({ db, secret: env.TASK_MAP_IDENTITY_SECRET,
        transaction: (run) => ctx.storage.transactionSync(run) }),
      origins: env.TASK_MAP_ALLOWED_ORIGINS.split(',').map((s) => s.trim()),
    });
  }
  fetch(request) {
    const path = new URL(request.url).pathname;
    return ['/visit', '/stats'].includes(path) ? this.analytics(request) : this.handle(request);
  }
}

export default {
  fetch(request, env) {
    return env.MAP_STATE.getByName('global-v1').fetch(request);
  },
};
