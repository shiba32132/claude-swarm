// Shared helpers for the swarm dashboard: event log, cost from transcripts, state replay.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = process.env.SWARM_HOME || path.join(os.homedir(), '.claude', 'swarm');
const EVENTS = path.join(HOME, 'events.jsonl');
const STATE_DIR = path.join(HOME, 'state');

// Roster: display slots per subagent type. Edit roster.json to change names/capacity.
const DEFAULT_ROSTER = [
  { type: 'lead', slots: ['Lead'], capacity: 3, icon: '👑', color: '#f59e0b' },
  { type: 'coder', slots: ['Coder 1'], capacity: 1, icon: '⌨', color: '#6366f1' }, // Opus
  { type: 'coder-lite', slots: ['Coder 2', 'Coder 3'], capacity: 1, icon: '⌨', color: '#4f46e5' }, // Sonnet
  { type: 'researcher', slots: ['Researcher'], capacity: 1, icon: '🔎', color: '#a855f7' },
  { type: 'reviewer', slots: ['Reviewer 1', 'Reviewer 2'], capacity: 2, icon: '✓', color: '#14b8a6' },
  { type: 'tester', slots: ['Tester'], capacity: 1, icon: '🚀', color: '#818cf8' },
  { type: 'ux', slots: ['UX'], capacity: 1, icon: '◎', color: '#10b981' },
];

// USD per 1M tokens (cacheWrite = 5-minute cache writes, cacheWrite1h = 1-hour cache writes, 2x input). Opus 5.5 list prices as shown in the agent-swarm dashboard; add others in pricing.json.
const DEFAULT_PRICING = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWrite1h: 8 },
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
const roster = () => readJson(path.join(HOME, 'roster.json'), DEFAULT_ROSTER);
const pricing = () => ({ ...DEFAULT_PRICING, ...readJson(path.join(HOME, 'pricing.json'), {}) });

function append(ev) {
  fs.mkdirSync(HOME, { recursive: true });
  fs.appendFileSync(EVENTS, JSON.stringify({ ts: Date.now(), ...ev }) + '\n');
}

const baseType = (t) => String(t || '').split(':').pop();

// Read the event log, or only its newest `maxBytes` (starting at the first full line) when given.
function readEvents(maxBytes = Infinity) {
  let text = '';
  try {
    const fd = fs.openSync(EVENTS, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, maxBytes);
      const buf = Buffer.alloc(len);
      let off = 0;
      while (off < len) { const n = fs.readSync(fd, buf, off, len - off, size - len + off); if (!n) break; off += n; }
      text = buf.toString('utf8', 0, off);
      if (len < size) text = text.slice(text.indexOf('\n') + 1); // drop the partial first line
    } finally { fs.closeSync(fd); }
  } catch { return []; }
  return parseEvents(text);
}

// JSONL text -> events (subagent types without their plugin prefix); torn lines are skipped.
function parseEvents(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try { const e = JSON.parse(line); if (e.type) e.type = baseType(e.type); out.push(e); } catch { /* skip torn line */ }
  }
  return out;
}

// Sum usage of assistant messages in a transcript (optionally only after `sinceMs`), deduped by message id.
function usageFromTranscript(file, sinceMs = 0) {
  const byId = new Map();
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    const m = e.message;
    if (e.type !== 'assistant' || !m || !m.usage) continue;
    if (sinceMs && e.timestamp && Date.parse(e.timestamp) < sinceMs) continue;
    byId.set(m.id || e.uuid, { model: m.model, u: m.usage });
  }
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, model: null, priced: true };
  const prices = pricing();
  for (const { model, u } of byId.values()) {
    const tok = {
      input: u.input_tokens || 0, output: u.output_tokens || 0,
      cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0,
    };
    for (const k of Object.keys(tok)) t[k] += tok[k];
    if (model && model !== '<synthetic>') t.model = model;
    const p = prices[model] || Object.entries(prices).find(([k]) => model && model.startsWith(k))?.[1];
    const w1h = (u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens) || 0;
    if (p) t.cost += (tok.input * p.input + tok.output * p.output + tok.cacheRead * p.cacheRead
      + (tok.cacheWrite - w1h) * p.cacheWrite + w1h * (p.cacheWrite1h ?? p.input * 2)) / 1e6;
    else if (model && model !== '<synthetic>') t.priced = false;
  }
  return t;
}

function workerStatus(last) {
  const s = (last || '').slice(0, 300);
  if (/^\s*(Status|Verdict):\s*(failed|FAIL)\b/im.test(s)) return 'failed';
  if (/^\s*(Status|Verdict):\s*(blocked|BLOCKED)\b/im.test(s)) return 'blocked';
  return 'completed';
}

const STALE_MS = 6 * 3600e3; // a task still "running" after 6h without its stop event is shown as lost

// ---- Queue: per-role capacity across every session on the machine ----
const RESERVE_MS = 60e3; // a granted dispatch holds a slot this long while waiting for its agent_start
const QUEUE_TAIL_BYTES = 4 * 1024 * 1024; // the hook only reads this much of the log (under the lock)
// Seconds a call may wait, capped below the PreToolUse hook timeout (1900s).
const maxWaitMs = () => {
  const s = Number(process.env.SWARM_QUEUE_MAX_WAIT_S);
  return Math.min(s > 0 ? s : 1800, 1850) * 1000;
};

// Total capacity of a role (sum over its slots), or 0 if the type is not in the roster (never queued).
function capacityOf(type, R = roster()) {
  const r = R.find((x) => x.type === baseType(type));
  return r ? r.slots.length * (r.capacity || 1) : 0;
}

function pidAlive(pid) {
  if (!pid) return true; // unknown: assume alive
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
const memoAlive = () => { const m = new Map(); return (pid) => { if (!m.has(pid)) m.set(pid, pidAlive(pid)); return m.get(pid); }; };

// Per sid: ts of its last session_end, and of its last lead_start/lead_stop. A sid can come back after
// session_end (`claude --resume` keeps the id), so only entities created before that end are ended.
function sidMarks(events) {
  const lastEnd = new Map(), lastLead = new Map();
  for (const e of events) {
    if (e.ev === 'session_end') lastEnd.set(e.sid, Math.max(lastEnd.get(e.sid) || 0, e.ts));
    else if (e.ev === 'lead_start' || e.ev === 'lead_stop') lastLead.set(e.sid, Math.max(lastLead.get(e.sid) || 0, e.ts));
  }
  return { lastEnd, lastLead };
}

// Pair an agent_start with its dispatch (FIFO per sid|type). Dispatches the user denied never get an
// agent_start; skip such heads (older than RESERVE_MS) when a newer dispatch is waiting behind them.
function takeDispatch(q, ts) {
  if (!q) return undefined;
  while (q.length > 1 && ts - q[0].ts > RESERVE_MS) q.shift();
  return q.shift();
}

// Busy count and still-waiting queue entries for one role, from the event log.
function queueState(type, events = readEvents(QUEUE_TAIL_BYTES), now = Date.now()) {
  type = baseType(type);
  const { lastEnd, lastLead } = sidMarks(events);
  const alive = memoAlive();
  // gone: its session ended after it was created, or its Claude Code process (cpid) died
  const gone = (e) => e.ts < (lastEnd.get(e.sid) || 0) || !alive(e.cpid);
  const seenQueued = new Set();
  const running = new Map(); // aid -> agent_start
  const pending = new Map(); // sid -> [dispatch]
  const settled = new Set(); // tuids that got a dispatch or queue_timeout
  const queued = [];
  for (const e of events) {
    if ((e.ev === 'dispatch' || e.ev === 'queue_timeout') && e.tuid) settled.add(e.tuid);
    if (e.type !== type) continue;
    if (e.ev === 'dispatch') {
      if (!pending.has(e.sid)) pending.set(e.sid, []);
      pending.get(e.sid).push(e);
    } else if (e.ev === 'agent_start') {
      takeDispatch(pending.get(e.sid), e.ts);
      running.set(e.aid, e);
    } else if (e.ev === 'agent_stop') running.delete(e.aid);
    else if (e.ev === 'queued' && e.tuid && !seenQueued.has(e.tuid)) { seenQueued.add(e.tuid); queued.push(e); }
  }
  let busy = 0;
  for (const e of running.values()) if (!gone(e) && now - e.ts < STALE_MS) busy++;
  for (const list of pending.values()) busy += list.filter((d) => !gone(d) && now - d.ts < RESERVE_MS).length;
  // a later lead_start/lead_stop from the same sid means its blocked call was cancelled (Esc)
  const waiting = queued.filter((q) => !settled.has(q.tuid) && !gone(q) && q.ts >= (lastLead.get(q.sid) || 0)
    && now - q.ts < maxWaitMs() && alive(q.pid));
  return { type, busy, cap: capacityOf(type), waiting };
}

// Replay the event log into { agents, tasks }. Deterministic given (events, now, roster, opts): task ids are
// lead `${sid}:${ts}`, worker = agent id, queued `q:<tuid>`, so the pane can replay the same fixture.
// opts.alive(pid) (default: process liveness) and opts.maxWaitMs (default: maxWaitMs()) are the only
// inputs from the environment.
function buildState(events = readEvents(), now = Date.now(), R = roster(), opts = {}) {
  const alive = opts.alive || memoAlive();
  const maxWait = opts.maxWaitMs ?? maxWaitMs();
  const tasks = [];
  const byAgentId = new Map();
  const leadOpen = new Map(); // sid -> task
  const dispatchQ = new Map(); // sid|type -> [dispatch]
  const slotHolders = new Map(); // slot name -> [agent id]
  const queuedByTuid = new Map(); // tuid -> queued task
  const lastTsOfCpid = new Map(); // Claude Code pid -> ts of its newest event
  const lastSeen = new Map(); // slot -> ts
  const lastModel = new Map(); // type -> model

  const slotFor = (type, aid) => {
    const r = R.find((x) => x.type === type);
    const slots = r ? r.slots : [type];
    const cap = r ? r.capacity || 1 : 1;
    const runningOn = (s) => (slotHolders.get(s) || []).filter((a) => byAgentId.get(a)?.status === 'running').length;
    // first slot with room; all full: stack on the least loaded one
    let s = slots.find((x) => runningOn(x) < cap);
    if (!s) s = slots.reduce((a, b) => (runningOn(b) < runningOn(a) ? b : a));
    slotHolders.set(s, [...(slotHolders.get(s) || []), aid]);
    return s;
  };

  // A new turn of a sid cannot start while its PreToolUse still blocks: that waiter was cancelled (Esc).
  const cancelWaiters = (e) => {
    for (const t of tasks) if (t.status === 'queued' && t.sid === e.sid) { t.status = 'interrupted'; t.end = e.ts; }
  };

  for (const e of events) {
    if (e.cpid) lastTsOfCpid.set(e.cpid, Math.max(lastTsOfCpid.get(e.cpid) || 0, e.ts));
    if (e.ev === 'lead_start') {
      cancelWaiters(e);
      const t = { id: `${e.sid}:${e.ts}`, kind: 'lead', type: e.type || 'lead', agent: 'Lead', desc: e.prompt,
        status: 'running', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: e.user || 'you', cpid: e.cpid };
      const prev = leadOpen.get(e.sid);
      if (prev && prev.status === 'running') { prev.status = 'interrupted'; prev.end = e.ts; }
      leadOpen.set(e.sid, t); tasks.push(t); lastSeen.set('Lead', e.ts);
    } else if (e.ev === 'lead_stop') {
      cancelWaiters(e);
      const t = leadOpen.get(e.sid);
      if (t && t.status === 'running') {
        Object.assign(t, { status: 'completed', end: e.ts, cost: e.cost, tokens: e.tokens, model: e.model, result: e.last });
        if (e.model) lastModel.set('lead', e.model);
      }
      lastSeen.set('Lead', e.ts);
    } else if (e.ev === 'queued') {
      if (!e.tuid || queuedByTuid.has(e.tuid)) continue; // duplicate: keep the first
      const t = { id: `q:${e.tuid}`, kind: 'worker', type: e.type, agent: '', desc: e.desc || e.type,
        status: 'queued', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: 'Lead', background: e.bg,
        queuedAt: e.ts, pid: e.pid, cpid: e.cpid };
      queuedByTuid.set(e.tuid, t); tasks.push(t);
    } else if (e.ev === 'queue_timeout') {
      const t = e.tuid ? queuedByTuid.get(e.tuid) : undefined;
      if (t && t.status === 'queued') {
        Object.assign(t, { status: 'failed', end: e.ts, waitedMs: e.waitedMs, result: `Gave up waiting for a free ${t.type} agent` });
      }
    } else if (e.ev === 'dispatch') {
      const q = e.tuid ? queuedByTuid.get(e.tuid) : undefined;
      if (q && q.status === 'queued') { tasks.splice(tasks.indexOf(q), 1); e.waitedMs = e.ts - q.queuedAt; }
      const k = `${e.sid}|${e.type}`;
      if (!dispatchQ.has(k)) dispatchQ.set(k, []);
      dispatchQ.get(k).push(e);
    } else if (e.ev === 'agent_start') {
      const prev = byAgentId.get(e.aid);
      if (prev) { Object.assign(prev, { status: 'running', end: null }); lastSeen.set(prev.agent, e.ts); continue; } // resumed via SendMessage: same task (agent_stop cost is cumulative)
      const d = takeDispatch(dispatchQ.get(`${e.sid}|${e.type}`), e.ts);
      const t = { id: e.aid, kind: 'worker', type: e.type, desc: d ? d.desc : e.type, brief: d && d.brief,
        status: 'running', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: 'Lead', background: d && d.bg,
        cpid: e.cpid || (d && d.cpid) };
      if (d && d.waitedMs != null) t.waitedMs = d.waitedMs;
      t.agent = slotFor(e.type, e.aid);
      byAgentId.set(e.aid, t); tasks.push(t); lastSeen.set(t.agent, e.ts);
    } else if (e.ev === 'agent_stop') {
      const t = byAgentId.get(e.aid);
      if (t) {
        Object.assign(t, { status: workerStatus(e.last), end: e.ts, cost: e.cost, tokens: e.tokens, model: e.model, result: e.last });
        if (e.model) lastModel.set(t.type, e.model);
        lastSeen.set(t.agent, e.ts);
      }
    } else if (e.ev === 'session_end') {
      for (const t of tasks) if (t.sid === e.sid && (t.status === 'running' || t.status === 'queued')) { t.status = 'interrupted'; t.end = e.ts; }
    }
  }
  // best guess for when a crashed process stopped: the newest event its Claude Code process wrote
  const diedAt = (t) => Math.max(t.start, lastTsOfCpid.get(t.cpid) || 0);
  for (const t of tasks) {
    if (t.status !== 'running' && t.status !== 'queued') continue;
    // its Claude Code process crashed / was killed without a session_end
    if (!alive(t.cpid)) { t.status = 'interrupted'; t.end = diedAt(t); }
    else if (t.status === 'running' && now - t.start > STALE_MS) t.status = 'lost';
    // a waiter that outlived the max wait without a timeout event, or whose hook process died
    else if (t.status === 'queued' && now - t.start > maxWait + RESERVE_MS) { t.status = 'interrupted'; t.end = t.start + maxWait + RESERVE_MS; }
    else if (t.status === 'queued' && !alive(t.pid)) { t.status = 'interrupted'; t.end = diedAt(t); }
  }
  const queuedOf = (type) => tasks.filter((t) => t.status === 'queued' && t.type === type).length;

  const agents = [];
  for (const r of R) {
    for (const name of r.slots) {
      const mine = tasks.filter((t) => t.agent === name);
      const running = mine.filter((t) => t.status === 'running');
      agents.push({
        name, type: r.type, icon: r.icon, color: r.color,
        status: running.length ? 'busy' : 'idle',
        active: running.length, capacity: r.capacity, queued: queuedOf(r.type),
        current: running.map((t) => t.desc),
        model: lastModel.get(r.type) || null,
        tasks: mine.length, cost: mine.reduce((a, t) => a + (t.cost || 0), 0),
        lastUpdated: lastSeen.get(name) || null,
      });
    }
  }
  // Unknown subagent types (built-ins like Explore) get their own row when used.
  for (const t of tasks) {
    if (t.agent && !agents.some((a) => a.name === t.agent)) {
      const mine = tasks.filter((x) => x.agent === t.agent);
      const running = mine.filter((x) => x.status === 'running');
      agents.push({ name: t.agent, type: t.type, icon: '•', color: '#71717a', status: running.length ? 'busy' : 'idle',
        active: running.length, capacity: 1, queued: 0, current: running.map((x) => x.desc), model: lastModel.get(t.type) || null,
        tasks: mine.length, cost: mine.reduce((a, x) => a + (x.cost || 0), 0), lastUpdated: lastSeen.get(t.agent) || null });
    }
  }
  tasks.sort((a, b) => b.start - a.start);
  return { agents, tasks, now };
}

module.exports = { HOME, EVENTS, STATE_DIR, append, readEvents, parseEvents, usageFromTranscript, buildState, readJson,
  roster, baseType, capacityOf, queueState, maxWaitMs, pidAlive, RESERVE_MS, QUEUE_TAIL_BYTES, DEFAULT_ROSTER };
