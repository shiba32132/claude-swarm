// Shared helpers for the swarm dashboard: event log, cost from transcripts, state replay.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const tls = require('tls');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const core = require('./queue-core');

const HOME = process.env.SWARM_HOME || path.join(os.homedir(), '.claude', 'swarm');
const EVENTS = path.join(HOME, 'events.jsonl');
// Other machines' events, copied from the shared queue by sync.js. Older than REMOTE_FRESH_MS (sync stopped,
// queue unreachable): ignored, the board shows this machine only.
const REMOTE_EVENTS = path.join(HOME, 'remote-events.jsonl');
const REMOTE_FRESH_MS = 90e3;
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

// USD per 1M tokens (cacheWrite = 5-minute cache writes, cacheWrite1h = 1-hour cache writes, 2x input). List prices; add others in pricing.json.
const DEFAULT_PRICING = {
  'claude-opus-5-6': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWrite1h: 8 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5, cacheWrite1h: 8 },
  'claude-sonnet-5-6': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWrite1h: 4 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5, cacheWrite1h: 4 },
};

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
const roster = () => readJson(path.join(HOME, 'roster.json'), DEFAULT_ROSTER);
const pricing = () => ({ ...DEFAULT_PRICING, ...readJson(path.join(HOME, 'pricing.json'), {}) });

// Events appended by this process, for the shared queue (hook.js sends them to the server). `mirror` false:
// local only (the server already wrote its own copy, or it is about the connection itself).
const outbox = [];
function append(ev, mirror = true) {
  const e = { ts: Date.now(), ...ev };
  fs.mkdirSync(HOME, { recursive: true });
  fs.appendFileSync(EVENTS, JSON.stringify(e) + '\n');
  if (mirror) outbox.push(e);
}

const { baseType, STALE_MS, RESERVE_MS, takeDispatch } = core;

// The log rotates (rotateEvents) into ROTATED_EVENTS; a reader of EVENTS whose tail reaches past the start of
// the current file continues into the rotated one, so a rotation never hides recent events.
const ROTATED_EVENTS = path.join(HOME, 'events.1.jsonl');
const ROTATE_BYTES = 32 * 1024 * 1024; // past this, SessionStart rotates the log
const STATE_TAIL_BYTES = 8 * 1024 * 1024; // the statusline and the board's /api/state read only this much

// Newest `maxBytes` of a file as text, starting at a full line ('' if missing). `atStart`: no line was cut.
function readTail(file, maxBytes) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, maxBytes);
      const buf = Buffer.alloc(len);
      let off = 0;
      while (off < len) { const n = fs.readSync(fd, buf, off, len - off, size - len + off); if (!n) break; off += n; }
      const text = buf.toString('utf8', 0, off);
      return len < size ? { text: text.slice(text.indexOf('\n') + 1), size } : { text, size, atStart: true }; // drop the partial first line
    } finally { fs.closeSync(fd); }
  } catch { return { text: '', size: 0, atStart: true }; }
}

// Read the event log, or only its newest `maxBytes` (starting at the first full line) when given.
function readEvents(maxBytes = Infinity, file = EVENTS) {
  const cur = readTail(file, maxBytes);
  let text = cur.text;
  if (file === EVENTS && cur.atStart && cur.size < maxBytes) {
    const old = readTail(ROTATED_EVENTS, maxBytes - cur.size).text;
    if (old) text = old + (old.endsWith('\n') ? '' : '\n') + text;
  }
  return parseEvents(text);
}

// Move a log over ROTATE_BYTES to ROTATED_EVENTS (replacing the previous one). Call it under the queue lock,
// so two sessions never rotate twice in a row. Appenders open the path each time, so they continue in a new
// file. Returns true if it rotated; any error leaves the log as it is.
const needsRotation = (limit = ROTATE_BYTES) => { try { return fs.statSync(EVENTS).size > limit; } catch { return false; } };
function rotateEvents(limit = ROTATE_BYTES) {
  try {
    if (!needsRotation(limit)) return false;
    fs.renameSync(EVENTS, ROTATED_EVENTS);
    return true;
  } catch { return false; }
}

// This machine's events (only the newest `maxBytes` when given) plus the fresh copy of every other machine's
// (deduped: two syncs may both append). Without one, exactly readEvents(maxBytes).
function allEvents(now = Date.now(), maxBytes = Infinity) {
  const local = readEvents(maxBytes);
  let remote = [];
  try { if (now - fs.statSync(REMOTE_EVENTS).mtimeMs <= REMOTE_FRESH_MS) remote = readEvents(4 * 1024 * 1024, REMOTE_EVENTS); } catch { /* none */ }
  return mergeEvents(local, remote);
}
// Clocks of machines differ a little; the board replays everything in ts order.
function mergeEvents(local, remote) {
  if (!remote.length) return local;
  const seen = new Set();
  remote = remote.filter((e) => { const k = JSON.stringify(e); return !seen.has(k) && seen.add(k); });
  return [...local, ...remote].sort((a, b) => a.ts - b.ts);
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

// ---- Queue: per-role capacity across every session on the machine (logic in queue-core.js) ----
const QUEUE_TAIL_BYTES = 4 * 1024 * 1024; // the hook only reads this much of the log (under the lock)
// Seconds a call may wait, capped below the PreToolUse hook timeout (1900s).
const maxWaitMs = () => {
  const s = Number(process.env.SWARM_QUEUE_MAX_WAIT_S);
  return Math.min(s > 0 ? s : 1800, 1850) * 1000;
};

// Total capacity of a role (sum over its slots), or 0 if the type is not in the roster (never queued).
const capacityOf = (type, R = roster()) => core.capacityOf(type, R);

function pidAlive(pid) {
  if (!pid) return true; // unknown: assume alive
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
const memoAlive = () => { const m = new Map(); return (pid) => { if (!m.has(pid)) m.set(pid, pidAlive(pid)); return m.get(pid); }; };

// The Claude Code process that runs a hook or a Bash tool command. Claude Code starts those via a shell, and the
// shell does not exec the command, so process.ppid is that short-lived shell: walk up to the first non-shell.
const SHELLS = new Set(['sh', 'bash', 'dash', 'zsh', 'ksh', 'mksh', 'ash', 'busybox', 'fish', 'env']);
function parentOf(pid) {
  if (process.platform === 'linux') {
    const st = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const close = st.lastIndexOf(')'); // comm may contain spaces/parens
    return { ppid: Number(st.slice(close + 2).split(' ')[1]), comm: st.slice(st.indexOf('(') + 1, close) };
  }
  const [ppid, ...comm] = execFileSync('ps', ['-o', 'ppid=,comm=', '-p', String(pid)], { encoding: 'utf8' }).trim().split(/\s+/);
  return { ppid: Number(ppid), comm: comm.join(' ') };
}
// One PowerShell call by absolute path (a bare `powershell.exe` only if that path is missing). The script goes in
// base64 (UTF-16LE, as -EncodedCommand wants), so no cmd/PowerShell quoting applies. Throws on failure.
function runPowerShell(script, run = execFileSync) {
  const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
  const opts = { encoding: 'utf8', windowsHide: true, timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] };
  const exe = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try { return String(run(exe, args, opts)); } catch (e) { if (e && e.code === 'ENOENT') return String(run('powershell.exe', args, opts)); throw e; }
}
// Windows has no ps: one PowerShell call walks Win32_Process up from `start` past the shells Claude Code may run
// hooks through, to Claude Code itself. Anything else on the way (a shim, a launcher) may exit early, and a cached
// dead pid would free slots of live agents: unknown instead.
const WIN_SHELLS = ['cmd.exe', 'bash.exe', 'sh.exe', 'powershell.exe', 'pwsh.exe'];
const WIN_CLAUDE = ['claude.exe', 'node.exe', 'bun.exe'];
const psList = (a) => `@(${a.map((n) => `'${n}'`).join(', ')})`;
const winScript = (start) => `$p = ${Number(start) || 0}; $shells = ${psList(WIN_SHELLS)}; $claude = ${psList(WIN_CLAUDE)}
for ($i = 0; $i -lt 8 -and $p -gt 0; $i++) {
  $w = Get-CimInstance Win32_Process -Filter "ProcessId = $p"
  if (-not $w) { break }
  $n = $w.Name.ToLower()
  if ($claude -contains $n) { $p; break }
  if ($shells -notcontains $n) { break }
  $p = $w.ParentProcessId
}`;
function winClaudePid(start, run) {
  try {
    const pid = Number(runPowerShell(winScript(start), run).trim());
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch { return undefined; } // no PowerShell, timeout, access denied
}
// undefined when unknown (walk failed, no non-shell ancestor): readers treat unknown as alive (the slot stays held).
function findClaudePid(parent = parentOf, platform = process.platform, start = process.ppid, run = execFileSync) {
  if (platform === 'win32') return winClaudePid(start, run);
  try {
    let pid = start;
    for (let i = 0; i < 8 && pid > 1; i++) {
      const { ppid, comm } = parent(pid);
      if (!SHELLS.has(path.basename(comm).replace(/^-/, ''))) return pid;
      pid = ppid;
    }
  } catch { /* unknown */ }
  return undefined;
}

// Seconds of transcript silence after which the board marks a running agent stuck (display only).
const stuckMs = () => { const s = Number(process.env.SWARM_STUCK_S); return (s > 0 ? s : 2700) * 1000; };
const mtimeOf = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return null; } };

// Busy count and still-waiting queue entries for one role, from the event log.
function queueState(type, events = readEvents(QUEUE_TAIL_BYTES), now = Date.now()) {
  return core.queueState(type, events, now, { cap: capacityOf(type), alive: memoAlive(), maxWaitMs: maxWaitMs() });
}

// ---- Shared queue (queue-server/): remote.json {url, token} or env SWARM_QUEUE_URL / SWARM_QUEUE_TOKEN ----
// null when not configured. In cloud sessions the agent proxy injects the token, so it may be empty.
function remoteConfig() {
  const f = readJson(path.join(HOME, 'remote.json'), {}) || {};
  const url = process.env.SWARM_QUEUE_URL || f.url;
  if (!url || typeof url !== 'string') return null;
  return { url: url.replace(/\/+$/, ''), token: process.env.SWARM_QUEUE_TOKEN || f.token || '' };
}

// Stable id of this machine (or cloud container): its pids only mean something there.
function hostId() {
  const f = path.join(HOME, 'host-id');
  const read = () => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return ''; } };
  let id = read();
  if (id) return id;
  id = `${os.hostname()}-${crypto.randomBytes(4).toString('hex')}`;
  try { fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(f, id, { flag: 'wx' }); } catch { return read() || id; } // lost a race: use the winner's
  return id;
}

// The proxy for an https URL (HTTPS_PROXY, minus NO_PROXY), or null. Node's fetch ignores these variables,
// and cloud sessions can only reach the internet through that proxy.
function proxyFor(host) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxy) return null;
  const skip = (process.env.NO_PROXY || process.env.no_proxy || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (skip.includes('*')) return null;
  const bare = skip.map((s) => s.replace(/^\*?\.?/, '')); // example.com, .example.com, *.example.com
  return bare.some((s) => host === s || host.endsWith(`.${s}`)) ? null : proxy;
}

// JSON request to the shared queue: resolves the parsed reply of a 200, rejects on anything else or after
// timeoutMs (SWARM_REMOTE_TIMEOUT_MS, default 2000, at most 3000 so a hook's few requests fit its 10 s timeout).
// Error messages never contain the token.
const remoteTimeoutMs = () => Math.min(Number(process.env.SWARM_REMOTE_TIMEOUT_MS) || 2000, 3000);
function remoteRequest(cfg, method, p, body, timeoutMs = remoteTimeoutMs()) {
  return new Promise((resolve, reject) => {
    const u = new URL(cfg.url + p);
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = { host: u.host, accept: 'application/json' };
    if (data) Object.assign(headers, { 'content-type': 'application/json', 'content-length': data.length });
    if (cfg.token) headers.authorization = `Bearer ${cfg.token}`;
    const reqs = [];
    let done = false;
    const finish = (err, val) => {
      if (done) return;
      done = true; clearTimeout(timer);
      for (const r of reqs) r.destroy();
      if (err) reject(err); else resolve(val);
    };
    const timer = setTimeout(() => finish(new Error(`no reply within ${timeoutMs} ms`)), timeoutMs);
    const send = (createConnection) => {
      const opts = { method, hostname: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80), path: u.pathname + u.search, headers };
      const mod = createConnection || u.protocol !== 'https:' ? http : https;
      const req = mod.request(createConnection ? { ...opts, createConnection } : opts, (res) => {
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (d) => (buf += d));
        res.on('end', () => {
          if (res.statusCode !== 200) return finish(new Error(`HTTP ${res.statusCode}`));
          try { finish(null, JSON.parse(buf)); } catch { finish(new Error('bad JSON reply')); }
        });
        res.on('error', finish);
      });
      reqs.push(req);
      req.on('error', finish);
      req.end(data || undefined);
    };
    const proxy = u.protocol === 'https:' && proxyFor(u.hostname);
    if (!proxy) return send();
    const pu = new URL(proxy);
    const target = `${u.hostname}:${u.port || 443}`;
    const ph = { host: target };
    if (pu.username) ph['proxy-authorization'] = `Basic ${Buffer.from(`${decodeURIComponent(pu.username)}:${decodeURIComponent(pu.password)}`).toString('base64')}`;
    const c = http.request({ method: 'CONNECT', hostname: pu.hostname, port: pu.port || 80, path: target, headers: ph });
    reqs.push(c);
    c.on('error', finish);
    c.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); return finish(new Error(`proxy CONNECT ${res.statusCode}`)); }
      send(() => tls.connect({ socket, servername: u.hostname }));
    });
    c.end();
  });
}

// Replay the event log into { agents, tasks }. Deterministic given (events, now, roster, opts): task ids are
// lead `${sid}:${ts}`, worker = agent id, queued `q:<tuid>`, so the pane can replay the same fixture.
// opts.alive(pid) (default: process liveness), opts.maxWaitMs (default: maxWaitMs()), opts.mtime(path) and
// opts.stuckMs (default: stuckMs()) are the only inputs from the environment. opts.sid: the viewer's session, whose model the Lead row shows (none without).
// Events with a `host` come from another machine (allEvents): their pids mean nothing here, they end by the
// shared queue's proc_gone {host, pids} instead.
function buildState(events = allEvents(Date.now(), STATE_TAIL_BYTES), now = Date.now(), R = roster(), opts = {}) {
  const alive = opts.alive || memoAlive();
  const maxWait = opts.maxWaitMs ?? maxWaitMs();
  let tasks = [];
  const byAgentId = new Map();
  const leadOpen = new Map(); // sid -> task
  const dispatchQ = new Map(); // sid|type -> [dispatch]
  const runningOn = new Map(); // slot name -> running agents on it
  const waitersOf = new Map(); // sid -> Set of its queued tasks (may hold ones that left the queue)
  const openOf = new Map(); // sid -> Set of its tasks since its last session_end
  const removed = new Set(); // queued rows replaced by their dispatch
  const slotted = new Set(); // worker tasks counted in runningOn
  const queuedByTuid = new Map(); // tuid -> queued task
  const lastTsOfCpid = new Map(); // Claude Code pid -> ts of its newest event
  const lastSeen = new Map(); // slot -> ts
  const lastModel = new Map(); // type -> model
  const goneAt = new Map(); // `${host}:${pid}` -> ts of its last proc_gone

  const count = (s) => runningOn.get(s) || 0;
  const slotFor = (type) => {
    const r = R.find((x) => x.type === type);
    const slots = r ? r.slots : [type];
    const cap = r ? r.capacity || 1 : 1;
    // first slot with room; all full: stack on the least loaded one
    let s = slots.find((x) => count(x) < cap);
    if (!s) s = slots.reduce((a, b) => (count(b) < count(a) ? b : a));
    return s;
  };
  // Every status change of a slotted worker goes through here, so runningOn stays exact.
  const setStatus = (t, status) => {
    if (slotted.has(t) && t.status === 'running') runningOn.set(t.agent, count(t.agent) - 1);
    if (slotted.has(t) && status === 'running') runningOn.set(t.agent, count(t.agent) + 1);
    t.status = status;
  };
  const track = (map, sid, t) => { if (!map.has(sid)) map.set(sid, new Set()); map.get(sid).add(t); };
  const addTask = (t) => { tasks.push(t); track(openOf, t.sid, t); };

  // A new turn of a sid cannot start while its PreToolUse still blocks: that waiter was cancelled (Esc).
  const cancelWaiters = (e) => {
    for (const t of waitersOf.get(e.sid) || []) if (t.status === 'queued') { t.status = 'interrupted'; t.end = e.ts; }
    waitersOf.delete(e.sid);
  };

  for (const e of events) {
    if (e.cpid && !e.host) lastTsOfCpid.set(e.cpid, Math.max(lastTsOfCpid.get(e.cpid) || 0, e.ts));
    if (e.ev === 'proc_gone' && Array.isArray(e.pids)) for (const p of e.pids) goneAt.set(`${e.host}:${p}`, Math.max(goneAt.get(`${e.host}:${p}`) || 0, e.ts));
    if (e.ev === 'lead_start') {
      cancelWaiters(e);
      const t = { id: `${e.sid}:${e.ts}`, kind: 'lead', type: e.type || 'lead', agent: 'Lead', desc: e.prompt,
        status: 'running', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: e.user || 'you', cpid: e.cpid, host: e.host };
      const prev = leadOpen.get(e.sid);
      if (prev && prev.status === 'running') { prev.status = 'interrupted'; prev.end = e.ts; }
      leadOpen.set(e.sid, t); addTask(t); lastSeen.set('Lead', e.ts);
    } else if (e.ev === 'lead_stop') {
      cancelWaiters(e);
      const t = leadOpen.get(e.sid);
      if (t && t.status === 'running') {
        Object.assign(t, { status: 'completed', end: e.ts, cost: e.cost, tokens: e.tokens, model: e.model, result: e.last });
        if (e.model && e.sid === opts.sid) lastModel.set('lead', e.model); // the Lead row: the viewer's own session only
      }
      lastSeen.set('Lead', e.ts);
    } else if (e.ev === 'queued') {
      if (!e.tuid || queuedByTuid.has(e.tuid)) continue; // duplicate: keep the first
      const t = { id: `q:${e.tuid}`, kind: 'worker', type: e.type, agent: '', desc: e.desc || e.type,
        status: 'queued', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: 'Lead', background: e.bg,
        queuedAt: e.ts, pid: e.pid, cpid: e.cpid, host: e.host };
      queuedByTuid.set(e.tuid, t); addTask(t); track(waitersOf, e.sid, t);
    } else if (e.ev === 'queue_timeout') {
      const t = e.tuid ? queuedByTuid.get(e.tuid) : undefined;
      if (t && t.status === 'queued') {
        Object.assign(t, { status: 'failed', end: e.ts, waitedMs: e.waitedMs, result: `Gave up waiting for a free ${t.type} agent` });
      }
    } else if (e.ev === 'dispatch') {
      const q = e.tuid ? queuedByTuid.get(e.tuid) : undefined;
      if (q && q.status === 'queued') { removed.add(q); e.waitedMs = e.ts - q.queuedAt; }
      const k = `${e.sid}|${e.type}`;
      if (!dispatchQ.has(k)) dispatchQ.set(k, []);
      dispatchQ.get(k).push(e);
    } else if (e.ev === 'denied') { // refused by the permission check after its dispatch: never pair it
      const k = `${e.sid}|${e.type}`;
      if (dispatchQ.has(k)) dispatchQ.set(k, dispatchQ.get(k).filter((d) => d.tuid !== e.tuid));
    } else if (e.ev === 'agent_start') {
      const prev = byAgentId.get(e.aid);
      if (prev) { setStatus(prev, 'running'); prev.end = null; track(openOf, prev.sid, prev); lastSeen.set(prev.agent, e.ts); continue; } // resumed via SendMessage: same task (agent_stop cost is cumulative)
      const d = takeDispatch(dispatchQ.get(`${e.sid}|${e.type}`), e.ts);
      const t = { id: e.aid, kind: 'worker', type: e.type, desc: d ? d.desc : e.type, brief: d && d.brief,
        status: 'running', start: e.ts, end: null, sid: e.sid, cwd: e.cwd, requestedBy: 'Lead', background: d && d.bg,
        cpid: e.cpid || (d && d.cpid), host: e.host };
      if (d && d.waitedMs != null) t.waitedMs = d.waitedMs;
      if (e.tp) t.tp = e.tp;
      t.agent = slotFor(e.type);
      slotted.add(t); runningOn.set(t.agent, count(t.agent) + 1);
      byAgentId.set(e.aid, t); addTask(t); lastSeen.set(t.agent, e.ts);
    } else if (e.ev === 'agent_stop') {
      const t = byAgentId.get(e.aid);
      if (t) {
        setStatus(t, e.killed ? 'interrupted' : workerStatus(e.last));
        Object.assign(t, { end: e.ts, cost: e.cost, tokens: e.tokens, model: e.model, result: e.last });
        if (e.model) lastModel.set(t.type, e.model);
        lastSeen.set(t.agent, e.ts);
      }
    } else if (e.ev === 'session_end') {
      for (const t of openOf.get(e.sid) || []) if (t.status === 'running' || t.status === 'queued') { setStatus(t, 'interrupted'); t.end = e.ts; }
      openOf.delete(e.sid);
    }
  }
  if (removed.size) tasks = tasks.filter((t) => !removed.has(t));
  // best guess for when a crashed process stopped: the newest event its Claude Code process wrote
  const diedAt = (t) => Math.max(t.start, lastTsOfCpid.get(t.cpid) || 0);
  // when process `pid` of task t ended, or 0 while it runs (another machine's: as its proc_gone says)
  const deadAt = (t, pid) => {
    if (!t.host) return alive(pid) ? 0 : diedAt(t);
    const g = goneAt.get(`${t.host}:${pid}`) || 0;
    return pid && g >= t.start ? g : 0;
  };
  for (const t of tasks) {
    if (t.status !== 'running' && t.status !== 'queued') continue;
    // its Claude Code process crashed / was killed without a session_end
    if (deadAt(t, t.cpid)) { t.end = deadAt(t, t.cpid); t.status = 'interrupted'; }
    else if (t.status === 'running' && now - t.start > STALE_MS) t.status = 'lost';
    // a waiter that outlived the max wait without a timeout event, or whose hook process died
    else if (t.status === 'queued' && now - t.start > maxWait + RESERVE_MS) { t.status = 'interrupted'; t.end = t.start + maxWait + RESERVE_MS; }
    else if (t.status === 'queued' && deadAt(t, t.pid)) { t.end = deadAt(t, t.pid); t.status = 'interrupted'; }
  }
  // Display only: an agent whose transcript has been silent for stuckMs is marked stuck; it keeps its slot and its
  // status (only TaskStop / its end frees the slot). No transcript (or no tp): silence unknown, never stuck.
  const mtime = opts.mtime || mtimeOf, stuckAfter = opts.stuckMs ?? stuckMs();
  for (const t of tasks) {
    if (t.status !== 'running' || !t.tp) continue;
    const m = mtime(t.tp);
    if (m == null) continue;
    t.silentMs = Math.max(0, now - m);
    if (t.silentMs >= stuckAfter) t.stuck = true;
  }
  const queued = new Map(); // type -> waiting tasks
  const byAgent = new Map(); // agent name -> its tasks, in first-seen order
  for (const t of tasks) {
    if (t.status === 'queued') queued.set(t.type, (queued.get(t.type) || 0) + 1);
    if (!t.agent) continue;
    if (!byAgent.has(t.agent)) byAgent.set(t.agent, []);
    byAgent.get(t.agent).push(t);
  }
  const row = (name, type, mine, extra) => {
    const running = mine.filter((t) => t.status === 'running');
    return { name, type, icon: extra.icon, color: extra.color, status: running.length ? 'busy' : 'idle',
      active: running.length, capacity: extra.capacity, queued: extra.queued,
      current: running.map((t) => t.desc), model: lastModel.get(type) || null,
      tasks: mine.length, cost: mine.reduce((a, t) => a + (t.cost || 0), 0), lastUpdated: lastSeen.get(name) || null };
  };

  const agents = [];
  for (const r of R) {
    for (const name of r.slots) {
      agents.push(row(name, r.type, byAgent.get(name) || [], { icon: r.icon, color: r.color, capacity: r.capacity, queued: queued.get(r.type) || 0 }));
    }
  }
  // Unknown subagent types (built-ins like Explore) get their own row when used.
  const known = new Set(agents.map((a) => a.name));
  for (const [name, mine] of byAgent) {
    if (!known.has(name)) agents.push(row(name, mine[0].type, mine, { icon: '•', color: '#71717a', capacity: 1, queued: 0 }));
  }
  tasks.sort((a, b) => b.start - a.start);
  return { agents, tasks, now };
}

module.exports = { HOME, EVENTS, ROTATED_EVENTS, ROTATE_BYTES, STATE_TAIL_BYTES, rotateEvents, needsRotation, REMOTE_EVENTS, STATE_DIR, append, outbox, readEvents, allEvents, mergeEvents, parseEvents, usageFromTranscript, buildState, readJson,
  roster, baseType, capacityOf, queueState, maxWaitMs, pidAlive, parentOf, findClaudePid, runPowerShell, RESERVE_MS, QUEUE_TAIL_BYTES, DEFAULT_ROSTER,
  remoteConfig, hostId, remoteRequest, proxyFor };
