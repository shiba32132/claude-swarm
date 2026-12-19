// Shared swarm queue: a Cloudflare Worker in front of one Durable Object (SwarmQueue, SQLite) that holds the
// event log of every machine and admits Agent calls with the same logic as the local queue (queue-core.js).
// A Durable Object handles one request at a time, which replaces the local mkdir lock.
//   POST /events {events}      append hook events (each with `host`); proc_gone {host, pids} marks pids dead
//   POST /admit  {ev, maxWaitMs} -> {go} | {wait, busy, cap, ahead} | {deny, waitedMs} | {cancelled}
//   GET  /events?since=<ts>    events newer than ts (for the pane; kept for older clients)
//   GET  /events?after=<id>[&from=<ts>]  events in arrival order after cursor id (ts >= from), {events, cursor}:
//                              a late event (kept by its hook while offline) has an old ts but still comes after
// Every reply carries `open`: pids of the caller's host the queue still counts, so the caller can report dead ones.
import core from '../dashboard/queue-core.js';

export { core }; // for tests: the Worker runs the very same queue logic as the hook

const KEEP_MS = 7 * 24 * 3600e3; // events kept this long
const WINDOW_MS = core.STALE_MS + 3600e3; // events admit looks at: older ones can no longer hold a slot
const PAGE = 5000; // events per GET /events reply
const MAX_BATCH = 500; // events per POST /events; more is refused (413), never cut, so the client can resend
const MAX_BODY = 1 << 20;
const WAITER_TTL_MS = 30e3; // a waiter whose hook has not polled /admit for this long has gone away

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// Compare in time that depends only on the secret's length, not on where the inputs differ.
export function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) diff |= (x[i] ?? 0) ^ y[i];
  return diff === 0;
}

export function authorized(req, env) {
  const want = env.SWARM_QUEUE_TOKEN;
  if (!want) return false; // no secret set: nobody gets in
  const h = req.headers.get('authorization') || '';
  return safeEqual(h.startsWith('Bearer ') ? h.slice(7) : '', want);
}

// pid -> ts of its last proc_gone, per host (`${host}:${pid}`)
function goneMap(events) {
  const gone = new Map();
  for (const e of events) {
    if (e.ev !== 'proc_gone' || !Array.isArray(e.pids)) continue;
    for (const p of e.pids) gone.set(`${e.host}:${p}`, Math.max(gone.get(`${e.host}:${p}`) || 0, e.ts));
  }
  return gone;
}

// Pids of `host` seen since their last proc_gone (Claude Code processes, waiting hooks).
function openPids(events, host, gone = goneMap(events)) {
  if (!host) return [];
  const seen = new Map();
  for (const e of events) {
    if (e.host !== host || e.ev === 'proc_gone') continue;
    for (const p of [e.cpid, e.ev === 'queued' ? e.pid : 0]) if (Number.isInteger(p) && p > 0) seen.set(p, Math.max(seen.get(p) || 0, e.ts));
  }
  return [...seen].filter(([p, ts]) => !((gone.get(`${host}:${p}`) || -1) >= ts)).map(([p]) => p).slice(0, 100);
}

// Queue logic over a storage interface: add(events), since(ts) -> events in ts order, prune(beforeTs),
// after(id, fromTs, limit) -> {events in arrival order, cursor: last id returned, else min(id, last stored id)}.
export class Queue {
  constructor(store, env = {}, now = () => Date.now()) {
    this.store = store;
    this.env = env;
    this.now = now;
    this.lastPrune = 0;
    this.polls = new Map(); // tuid -> last /admit (heartbeat of a waiting hook; memory only, reset on restart)
    this.started = now();
  }

  async fetch(req) {
    const url = new URL(req.url);
    try {
      if (req.method === 'GET' && url.pathname === '/events') {
        const q = url.searchParams;
        if (q.has('after')) return json(this.store.after(Number(q.get('after')) || 0, Number(q.get('from')) || 0, PAGE));
        return json({ events: this.store.since((Number(q.get('since')) || 0) + 1).slice(0, PAGE) });
      }
      if (req.method !== 'POST' || (url.pathname !== '/events' && url.pathname !== '/admit')) return json({ error: 'not found' }, 404);
      if (Number(req.headers.get('content-length')) > MAX_BODY) return json({ error: 'too large' }, 413);
      const body = await req.json();
      if (url.pathname === '/events' && Array.isArray(body.events) && body.events.length > MAX_BATCH) return json({ error: 'too many events' }, 413);
      return json(url.pathname === '/admit' ? this.admit(body) : this.ingest(body));
    } catch {
      return json({ error: 'bad request' }, 400);
    }
  }

  ingest({ events }) {
    if (!Array.isArray(events)) throw new Error('events: array required');
    const now = this.now();
    const batch = [];
    for (const e of events) {
      if (!e || typeof e !== 'object' || typeof e.ev !== 'string') continue;
      const t = Number(e.ts);
      // Server time orders events of every machine (clocks differ). Only events sent late (`late`: kept by
      // their hook while the queue was unreachable) keep their machine's time, never in the future.
      const out = { ...e, ts: e.late && t > 0 ? Math.min(t, now) : now };
      if (e.type) out.type = core.baseType(e.type);
      batch.push(out);
    }
    this.store.add(batch);
    if (now - this.lastPrune > 3600e3) { this.store.prune(now - KEEP_MS); this.lastPrune = now; }
    const host = batch.length ? batch[0].host : '';
    return { ok: true, open: openPids(this.store.since(now - WINDOW_MS), host) };
  }

  admit({ ev, maxWaitMs }) {
    if (!ev || typeof ev !== 'object' || typeof ev.sid !== 'string' || typeof ev.tuid !== 'string') throw new Error('ev: sid and tuid required');
    const now = this.now();
    ev = { ...ev, type: core.baseType(ev.type) };
    delete ev.ts; delete ev.ev;
    const cap = Number(ev.cap) || 0;
    const host = String(ev.host || '');
    const events = this.store.since(now - WINDOW_MS);
    const gone = goneMap(events);
    const open = openPids(events, host, gone);
    const dispatch = () => this.store.add([{ ...ev, ev: 'dispatch', ts: now }]);
    if (!cap) { dispatch(); return { go: true, open }; }
    const queuedEv = events.find((e) => e.ev === 'queued' && e.tuid === ev.tuid);
    const queuedTs = queuedEv ? queuedEv.ts : 0;
    const remoteStale = Number(this.env.SWARM_REMOTE_STALE_MS) || 2 * 3600e3;
    // Polls are the heartbeat of waiters: one not seen for ttl (laptop closed, network gone) loses its place.
    const ttl = Number(this.env.SWARM_WAITER_TTL_MS) || WAITER_TTL_MS;
    this.polls.set(ev.tuid, now);
    for (const [k, t] of this.polls) if (now - t > 3600e3) this.polls.delete(k);
    const polled = (q) => now - (this.polls.get(q.tuid) || Math.max(q.ts, this.started)) <= ttl;
    const r = core.admitStep(ev, events, now, {
      cap, queuedTs,
      maxWaitMs: Math.min(Number(maxWaitMs) || 1800e3, 1850e3),
      // the caller's host reports its dead pids (proc_gone); other hosts' entries also go stale sooner
      alive: (pid, e) => (e.ev !== 'queued' || polled(e)) && (!pid || !((gone.get(`${e.host}:${pid}`) || -1) >= e.ts)),
      staleMs: (e) => (e.host === host ? core.STALE_MS : remoteStale),
    });
    if (r.action === 'cancelled') return { cancelled: true, open };
    if (r.action === 'go') { dispatch(); return { go: true, open }; }
    if (!queuedTs) {
      const { brief, ...light } = ev; // `queued` events stay small; dispatch carries the brief
      this.store.add([{ ...light, ev: 'queued', ts: now, busy: r.busy }]);
    }
    if (r.action === 'deny') {
      const waitedMs = now - (queuedTs || now);
      this.store.add([{ ev: 'queue_timeout', ts: now, sid: ev.sid, tuid: ev.tuid, type: ev.type, host, waitedMs }]);
      return { deny: core.denyMessage(cap, ev.type, waitedMs), waitedMs, open };
    }
    return { wait: true, busy: r.busy, cap, ahead: r.ahead, open };
  }
}

// Durable Object storage: ctx.storage.sql (SQLite).
export function sqlStore(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, body TEXT NOT NULL)');
  sql.exec('CREATE INDEX IF NOT EXISTS events_ts ON events (ts)');
  return {
    add(events) { for (const e of events) sql.exec('INSERT INTO events (ts, body) VALUES (?, ?)', e.ts, JSON.stringify(e)); },
    since(ts) { return sql.exec('SELECT body FROM events WHERE ts >= ? ORDER BY ts, id', ts).toArray().map((r) => JSON.parse(r.body)); },
    after(id, from, limit) {
      const num = (q, ...a) => Number((sql.exec(q, ...a).toArray()[0] || {}).m) || 0;
      const last = num('SELECT MAX(id) AS m FROM events');
      // with `from`, start at the window's first id (found on the ts index) instead of scanning 7 days by id;
      // every row with ts >= from has an id >= it (a row's ts is never after its arrival)
      if (from > 0) { const first = num('SELECT MIN(id) AS m FROM events WHERE ts >= ?', from); id = Math.max(id, first ? first - 1 : last); }
      const rows = sql.exec('SELECT id, body FROM events WHERE id > ? AND ts >= ? ORDER BY id LIMIT ?', id, from, limit).toArray();
      if (rows.length) return { events: rows.map((r) => JSON.parse(r.body)), cursor: Number(rows[rows.length - 1].id) };
      // a last id below the client's cursor means the store was reset; an empty table keeps the cursor
      return { events: [], cursor: last ? Math.min(id, last) : id };
    },
    prune(before) { sql.exec('DELETE FROM events WHERE ts < ?', before); },
  };
}

export class SwarmQueue extends Queue {
  constructor(ctx, env) { super(sqlStore(ctx.storage.sql), env); }
}

export default {
  async fetch(req, env) {
    if (!authorized(req, env)) return json({ error: 'unauthorized' }, 401);
    const ns = env.SWARM_QUEUE;
    return ns.get(ns.idFromName('global')).fetch(req);
  },
};
