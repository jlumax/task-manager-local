import { createHmac } from 'node:crypto';
import { AnalysisError } from './analysis.mjs';

const DAY = 86400000;
const dateAt = (time) => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const identifier = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function createAnalyticsStore({ db, transaction, secret, now = () => Date.now() }) {
  db.exec(`CREATE TABLE IF NOT EXISTS visit_events (event TEXT PRIMARY KEY, day TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS visit_all_visitors (visitor TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS visit_totals (id INTEGER PRIMARY KEY CHECK(id=1), views INTEGER NOT NULL, visitors INTEGER NOT NULL, since TEXT);
    INSERT OR IGNORE INTO visit_totals VALUES(1,0,0,NULL);
    CREATE TABLE IF NOT EXISTS visit_rates (minute INTEGER NOT NULL, network TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(minute,network));`);
  const hash = (value) => createHmac('sha256', secret).update(value).digest('hex');
  return {
    record(body, ip) {
      if (!body || typeof body.visitorId !== 'string' || typeof body.eventId !== 'string' || !identifier.test(body.visitorId) || !identifier.test(body.eventId)) throw new AnalysisError('访问标识无效。');
      return transaction(() => {
        const time = now(), day = dateAt(time), minute = Math.floor(time / 60000);
        const event = hash(`event:${body.eventId}`);
        if (db.prepare('SELECT day FROM visit_events WHERE event=?').get(event)) return;
        const network = hash(`network:${day}:${ip}`);
        const rate = db.prepare('SELECT count FROM visit_rates WHERE minute=? AND network=?').get(minute, network)?.count || 0;
        if (rate >= 240) throw new AnalysisError('访问记录过于频繁。', 429);
        db.prepare(`INSERT INTO visit_rates VALUES(?,?,1) ON CONFLICT(minute,network) DO UPDATE SET count=count+1`).run(minute, network);
        const allVisitor = hash(`all:${body.visitorId}`);
        const known = db.prepare('SELECT visitor FROM visit_all_visitors WHERE visitor=?').get(allVisitor);
        if (!known) db.prepare('INSERT INTO visit_all_visitors VALUES(?)').run(allVisitor);
        db.prepare('UPDATE visit_totals SET views=views+1, visitors=visitors+?, since=COALESCE(since,?) WHERE id=1').run(known ? 0 : 1, day);
        db.prepare('INSERT INTO visit_events VALUES(?,?)').run(event, day);
        db.prepare('DELETE FROM visit_rates WHERE minute<?').run(minute - 5);
        // Page-event hashes are only needed for retries; keep two days.
        db.prepare('DELETE FROM visit_events WHERE day<?').run(dateAt(time - DAY));
      });
    },
    report() {
      return db.prepare('SELECT views,visitors,since FROM visit_totals WHERE id=1').get();
    },
  };
}
