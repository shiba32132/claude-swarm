#!/usr/bin/env node
// Shared queue -> this machine's board: copies the events of every OTHER machine (GET /events) to
// remote-events.jsonl every SWARM_SYNC_MS (default 10 s), where lib.allEvents() merges them into what the pane,
// status line and dashboard show. While nothing changes (no new remote events, local log untouched) the wait
// doubles up to 60 s, and the first change brings it back to SWARM_SYNC_MS. One per machine (sync.pid); hook.js starts it. It stops by itself when the
// shared queue is not configured, has not answered for 5 min, or this machine has been quiet for 2 h (the next
// hook call restarts it; SWARM_SYNC=0: never).
// An unreachable queue only lets the copy go stale, and readers then show this machine alone.
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const PID = path.join(lib.HOME, 'sync.pid');
const WINDOW_MS = 24 * 3600e3; // history pulled at start
const IDLE_MS = 2 * 3600e3;
const GIVE_UP_MS = 5 * 60e3;
const MAX_FILE = 4 * 1024 * 1024; // past this the copy keeps its newer half
const PAGE = 5000; // the server's most events per reply
const pullMs = () => Math.max(Number(process.env.SWARM_SYNC_MS) || 10e3, 5e3); // ~8.6k requests/day per busy machine
const IDLE_MAX_MS = 60e3; // under the readers' 90 s staleness limit, as each pull touches the copy
// Wait before the next pull: the base after any change, else double the last wait (at most IDLE_MAX_MS, never under base).
const nextWait = (prev, changed, base = pullMs()) => (changed ? base : Math.max(base, Math.min(prev * 2, IDLE_MAX_MS)));

const readPid = () => { try { return Number(fs.readFileSync(PID, 'utf8')) || 0; } catch { return 0; } };
// pid of a running sync of this machine, or 0
function running() {
  const pid = readPid();
  return pid > 0 && lib.pidAlive(pid) ? pid : 0;
}

// Other hosts' events since the last pull. A server with cursors pages in arrival order (`after`), so a late
// event (another machine's spool, sent with its old ts) is not missed; an older server only filters by ts
// (`since`). `since` moves past every event, this host's too; `reset`: the server's cursor went back (store reset).
async function pull(cfg, since, host = lib.hostId(), after = null) {
  const events = [];
  for (let i = 0; i < 10; i++) {
    const q = after === null ? `since=${since}&after=0&from=${since + 1}` : `after=${after}&since=${since}`;
    const r = await lib.remoteRequest(cfg, 'GET', `/events?${q}`, undefined, 15e3);
    if (!r || !Array.isArray(r.events)) throw new Error('bad reply');
    if (typeof r.cursor === 'number' && after !== null && r.cursor < after) return { events: [], since, after: null, reset: true };
    for (const e of r.events) {
      since = Math.max(since, Number(e.ts) || 0);
      if (e.host !== host) events.push(e);
    }
    after = typeof r.cursor === 'number' ? r.cursor : null;
    if (r.events.length < PAGE) break;
  }
  return { events, since, after };
}

// One pull into the copy; resolves the number of new events: rewritten when `fresh`, else appended (or only touched, so readers know it is current).
async function step(cfg, st) {
  const fresh = st.fresh;
  const r = fresh ? await pull(cfg, Date.now() - WINDOW_MS) : await pull(cfg, st.since, undefined, st.after);
  if (r.reset) { st.fresh = true; return 0; } // next pull rewrites the copy
  const text = r.events.map((e) => JSON.stringify(e) + '\n').join('');
  fs.mkdirSync(lib.HOME, { recursive: true });
  if (fresh || text) fs.writeFileSync(lib.REMOTE_EVENTS, text, { flag: fresh ? 'w' : 'a' });
  else { const now = new Date(); fs.utimesSync(lib.REMOTE_EVENTS, now, now); }
  st.since = r.since;
  st.after = r.after;
  st.fresh = false;
  if (fs.statSync(lib.REMOTE_EVENTS).size > MAX_FILE) { // keep the newer half
    const keep = lib.readEvents(MAX_FILE / 2, lib.REMOTE_EVENTS);
    fs.writeFileSync(lib.REMOTE_EVENTS, keep.map((e) => JSON.stringify(e) + '\n').join(''));
  }
  return r.events.length;
}

async function main() {
  const cfg = lib.remoteConfig();
  if (!cfg || running()) return;
  fs.mkdirSync(lib.HOME, { recursive: true });
  fs.writeFileSync(PID, String(process.pid));
  const started = Date.now();
  const st = { fresh: true, since: 0, after: null };
  let ok = started;
  let wait = pullMs();
  let seen = 0; // local log mtime at the previous pull
  try {
    for (;;) {
      if (readPid() !== process.pid) return; // another sync took over
      let mtime = 0;
      try { mtime = fs.statSync(lib.EVENTS).mtimeMs; } catch { /* no log yet */ }
      if (Date.now() - Math.max(started, mtime) > IDLE_MS) return;
      let changed = mtime !== seen;
      seen = mtime;
      try { changed = (await step(cfg, st)) > 0 || changed; ok = Date.now(); } catch { // unreachable: the copy goes stale, readers fall back to local
        if (Date.now() - ok > GIVE_UP_MS) return;
      }
      wait = nextWait(wait, changed);
      await new Promise((res) => setTimeout(res, wait));
    }
  } finally {
    if (readPid() === process.pid) try { fs.unlinkSync(PID); } catch { /* ignore */ }
  }
}

if (require.main === module) main().catch(() => {}).then(() => process.exit(0));
else module.exports = { pull, step, running, nextWait, PID };
