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
  { type: 'coder', slots: ['Coder 1', 'Coder 2', 'Coder 3'], capacity: 1, icon: '⌨', color: '#6366f1' },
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

function readEvents() {
  let text = '';
  try { text = fs.readFileSync(EVENTS, 'utf8'); } catch { return []; }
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

// Replay the event log into { agents, tasks }.
function buildState(now = Date.now()) {
  const R = roster();
  const tasks = [];
  const byAgentId = new Map();
  const leadOpen = new Map(); // sid -> task
  const dispatchQ = new Map(); // sid|type -> [dispatch]
  const slotBusy = new Map(); // slot name -> agent id
  const endedSessions = new Set();
  const lastSeen = new Map(); // slot -> ts
  const lastModel = new Map(); // type -> model

  const slotFor = (type, aid) => {
    const r = R.find((x) => x.type === type);
    const slots = r ? r.slots : [type];
    for (const s of slots) {
      const holder = slotBusy.get(s);
      const t = holder && byAgentId.get(holder);
      if (!t || t.status !== 'running') { slotBusy.set(s, aid); return s; }
    }
    // all busy: stack on the slot with capacity
    const s = slots[0]; return s;
  };

  for (const e of readEvents()) {
    if (e.ev === 'lead_start') {
      const t = { id: `${e.sid}:${e.ts}`, kind: 'lead', type: e.type || 'lead', agent: 'Lead', desc: e.prompt,
        status: 'running', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: e.user || 'you' };
      const prev = leadOpen.get(e.sid);
      if (prev && prev.status === 'running') { prev.status = 'interrupted'; prev.end = e.ts; }
      leadOpen.set(e.sid, t); tasks.push(t); lastSeen.set('Lead', e.ts);
    } else if (e.ev === 'lead_stop') {
      const t = leadOpen.get(e.sid);
      if (t && t.status === 'running') {
        Object.assign(t, { status: 'completed', end: e.ts, cost: e.cost, tokens: e.tokens, model: e.model, result: e.last });
        if (e.model) lastModel.set('lead', e.model);
      }
      lastSeen.set('Lead', e.ts);
    } else if (e.ev === 'dispatch') {
      const k = `${e.sid}|${e.type}`;
      if (!dispatchQ.has(k)) dispatchQ.set(k, []);
      dispatchQ.get(k).push(e);
    } else if (e.ev === 'agent_start') {
      const d = (dispatchQ.get(`${e.sid}|${e.type}`) || []).shift();
      const t = { id: e.aid, kind: 'worker', type: e.type, desc: d ? d.desc : e.type, brief: d && d.brief,
        status: 'running', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: 'Lead', background: d && d.bg };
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
      endedSessions.add(e.sid);
      for (const t of tasks) if (t.sid === e.sid && t.status === 'running') { t.status = 'interrupted'; t.end = e.ts; }
    }
  }
  for (const t of tasks) if (t.status === 'running' && now - t.start > STALE_MS) t.status = 'lost';

  const agents = [];
  for (const r of R) {
    for (const name of r.slots) {
      const mine = tasks.filter((t) => t.agent === name);
      const running = mine.filter((t) => t.status === 'running');
      agents.push({
        name, type: r.type, icon: r.icon, color: r.color,
        status: running.length ? 'busy' : 'idle',
        active: running.length, capacity: r.capacity,
        current: running.map((t) => t.desc),
        model: lastModel.get(r.type) || null,
        tasks: mine.length, cost: mine.reduce((a, t) => a + (t.cost || 0), 0),
        lastUpdated: lastSeen.get(name) || null,
      });
    }
  }
  // Unknown subagent types (built-ins like Explore) get their own row when used.
  for (const t of tasks) {
    if (!agents.some((a) => a.name === t.agent)) {
      const mine = tasks.filter((x) => x.agent === t.agent);
      const running = mine.filter((x) => x.status === 'running');
      agents.push({ name: t.agent, type: t.type, icon: '•', color: '#71717a', status: running.length ? 'busy' : 'idle',
        active: running.length, capacity: 1, current: running.map((x) => x.desc), model: lastModel.get(t.type) || null,
        tasks: mine.length, cost: mine.reduce((a, x) => a + (x.cost || 0), 0), lastUpdated: lastSeen.get(t.agent) || null });
    }
  }
  tasks.sort((a, b) => b.start - a.start);
  return { agents, tasks, now };
}

module.exports = { HOME, EVENTS, STATE_DIR, append, readEvents, usageFromTranscript, buildState, readJson };
