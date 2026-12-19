#!/usr/bin/env node
// Claude Code hook: records swarm activity to ~/.claude/swarm/events.jsonl for the dashboard.
// Never fails the session: every error is swallowed and the hook exits 0 (allowing the call).
// The one deliberate block: PreToolUse(Agent|Task) for a roster role waits while every agent of that role
// is busy (machine-wide swarm queue), and denies the call after SWARM_QUEUE_MAX_WAIT_S.
// With a shared queue configured (lib.remoteConfig()), events are mirrored to it and admission happens there,
// for every machine at once; any remote error or slow reply falls back to the local queue for that call.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const lib = require('./lib');
const core = require('./queue-core');

const clip = (s, n) => (typeof s === 'string' ? s.slice(0, n) : s);
const user = () => { try { return os.userInfo().username; } catch { return 'you'; } };

function stateFile(sid) { return path.join(lib.STATE_DIR, `${sid}.json`); }

// Start a script of this app in the background: never delays the session, never prints.
function startDetached(file) {
  try {
    const child = spawn(process.execPath, [path.join(__dirname, file)], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  } catch { /* ignore */ }
}

// The Claude Code process that runs this hook. Claude Code starts hooks via `/bin/sh -c "<command>"`, and sh
// does not exec the command, so process.ppid is that short-lived shell: walk up to the first non-shell.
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
// Windows has no ps: one PowerShell call walks Win32_Process up from `start` past the shells Claude Code may run
// hooks through, to Claude Code itself. Anything else on the way (a shim, a launcher) may exit early, and a cached
// dead pid would free slots of live agents: unknown instead. The script goes in base64 (UTF-16LE, as
// -EncodedCommand wants), so no cmd/PowerShell quoting applies.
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
    const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(winScript(start), 'utf16le').toString('base64')];
    const opts = { encoding: 'utf8', windowsHide: true, timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] };
    const exe = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let out;
    try { out = run(exe, args, opts); } catch (e) { if (e && e.code === 'ENOENT') out = run('powershell.exe', args, opts); else throw e; }
    const pid = Number(String(out).trim());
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
// The subagent's own transcript: how long it has been silent is shown when a call is denied (holdersNote). SubagentStart has no
// agent_transcript_path today: Claude Code writes it at <session transcript minus .jsonl>/subagents/agent-<id>.jsonl.
// `p` is path.win32 in tests (a Windows path on any host).
function agentTranscript(h, p = path) {
  if (typeof h.agent_transcript_path === 'string' && h.agent_transcript_path) return h.agent_transcript_path;
  const t = h.transcript_path;
  if (typeof t !== 'string' || !t.endsWith('.jsonl') || typeof h.agent_id !== 'string' || !h.agent_id) return undefined;
  return p.join(t.slice(0, -'.jsonl'.length), 'subagents', `agent-${h.agent_id}.jsonl`);
}
// Windows: the PowerShell walk takes about a second, so its result is kept per session and reused while that pid
// lives; a dead one (session resumed in a new process) is looked up again. A failed lookup is kept as `0` for
// FAILED_CPID_MS, so a slow or blocked PowerShell does not cost its timeout on every hook.
const FAILED_CPID_MS = 10 * 60e3;
const cpidFile = (sid) => path.join(lib.STATE_DIR, `${String(sid).replace(/[^\w.-]/g, '_')}.cpid`);
function cachedClaudePid(sid, find = findClaudePid) {
  const f = cpidFile(sid);
  try {
    const pid = Number(fs.readFileSync(f, 'utf8'));
    if (pid > 0 && lib.pidAlive(pid)) return pid;
    if (pid === 0 && Date.now() - fs.statSync(f).mtimeMs < FAILED_CPID_MS) return undefined;
  } catch { /* none yet */ }
  const pid = find();
  try { fs.mkdirSync(lib.STATE_DIR, { recursive: true }); fs.writeFileSync(f, String(pid || 0)); } catch { /* look up next time */ }
  return pid;
}
let cpidMemo = null;
const claudePid = (sid) => (cpidMemo === null
  ? (cpidMemo = process.platform === 'win32' ? cachedClaudePid(sid) : findClaudePid()) : cpidMemo);

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const LOCK = path.join(lib.HOME, 'lock');
const OWNER = 'owner';
const NO_LOCK = Symbol('no lock');
const STALE_LOCK_MS = 10e3;
const lockWaitMs = () => Number(process.env.SWARM_LOCK_WAIT_MS) || 15e3;
const removeTree = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* best effort */ } };
const readOwner = (dir) => { try { return fs.readFileSync(path.join(dir, OWNER), 'utf8'); } catch { return null; } };

// What a lock is: its inode + mtime + owner file ({token, pid}). A lock re-created in its place differs.
function lockIdentity(p = LOCK) {
  const st = fs.statSync(p);
  return { id: `${st.ino}:${st.mtimeMs}:${readOwner(p)}`, mtimeMs: st.mtimeMs, owner: readOwner(p) };
}
function isStale(ident, now = Date.now()) {
  let pid = 0;
  try { pid = JSON.parse(ident.owner).pid; } catch { /* no/garbled owner: age decides */ }
  return (pid > 0 && !lib.pidAlive(pid)) || now - ident.mtimeMs > STALE_LOCK_MS;
}
// Move `p` back to LOCK, unless a new lock already took its place. False if it could not be restored.
function restore(p) {
  if (fs.existsSync(LOCK)) return false;
  try { fs.renameSync(p, LOCK); return true; } catch { return false; }
}
// Remove the lock judged stale. Rename it away first (only one stealer wins the rename), then check the
// renamed lock is the one judged: if a live lock got renamed instead, put it back.
// Returns 'stolen', 'raced' (someone else moved it; retry), or 'live' (we hit a live lock and could not
// restore it: the caller fails open).
function stealLock(judged, token) {
  const grave = `${LOCK}.stale.${token}`;
  try { fs.renameSync(LOCK, grave); } catch { return 'raced'; }
  let now; try { now = lockIdentity(grave).id; } catch { now = null; }
  if (now === judged.id) { removeTree(grave); return 'stolen'; }
  if (restore(grave)) return 'raced';
  removeTree(grave);
  return 'live';
}
// Release only our own lock: rename it away, verify the token there, put it back if it was not ours.
function releaseLock(token) {
  const mine = (dir) => { try { return JSON.parse(readOwner(dir)).token === token; } catch { return false; } };
  if (!mine(LOCK)) return;
  const grave = `${LOCK}.rel.${token}`;
  try { fs.renameSync(LOCK, grave); } catch { return; }
  if (mine(grave) || !restore(grave)) removeTree(grave);
}

// Run fn while holding the machine-wide queue lock: a dir (mkdir is atomic) holding an owner file
// {token, pid}. A lock whose owner died, or older than 10s, is stale and gets stolen. Any lock trouble,
// or waiting past lockWaitMs(), returns NO_LOCK: the caller fails open, a hook must never freeze the session.
function withLock(fn) {
  const token = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`;
  const deadline = Date.now() + lockWaitMs();
  try { fs.mkdirSync(lib.HOME, { recursive: true }); } catch { return NO_LOCK; }
  for (let tries = 0; ; tries++) {
    // The deadline is checked on every retry, including steal/race/vanished paths, so the loop always ends.
    if (tries > 0 && Date.now() >= deadline) return NO_LOCK;
    try { fs.mkdirSync(LOCK); } catch (e) {
      if (e.code !== 'EEXIST') return NO_LOCK;
      let ident = null;
      try { ident = lockIdentity(); } catch { /* vanished: retry (deadline still applies) */ continue; }
      if (isStale(ident)) {
        const r = stealLock(ident, token);
        if (r === 'live') return NO_LOCK;
        continue;
      }
      sleep(20);
      continue;
    }
    try { fs.writeFileSync(path.join(LOCK, OWNER), JSON.stringify({ token, pid: process.pid })); } catch {
      removeTree(LOCK); // ours, still without an owner file
      return NO_LOCK;
    }
    break;
  }
  try { return fn(); } finally { releaseLock(token); }
}

// Appended to a deny: who holds the role's slots (this machine's log) and how long each agent's transcript has
// been silent. A live agent never loses its slot on its own, so a stuck one has to be stopped by hand.
function holdersNote(ev, events, now = Date.now()) {
  try {
    const list = lib.queueState(ev.type, events, now).running;
    if (!list.length) return '';
    return ' Running: ' + list.slice(0, 5).map((a) => {
      let last = a.ts;
      try { if (a.tp) last = Math.max(last, fs.statSync(a.tp).mtimeMs); } catch { /* no transcript yet */ }
      const who = `${a.aid} (silent ${Math.round((now - last) / 60e3)} min)`;
      return a.sid === ev.sid ? `${who}: if it is stuck, stop it with TaskStop ${a.aid}, then retry`
        : `${who}: running in another session; ask the user to stop it`;
    }).join('; ') + '.';
  } catch { return ''; }
}

// Grant a slot (write `dispatch`) or wait in the queue. Returns a deny message on timeout, else null.
// `from`: {t0, queuedTs} of a call that already waited in the shared queue (its time counts toward the max wait).
function admit(ev, from = {}) {
  const cap = lib.capacityOf(ev.type);
  const dispatch = () => lib.append({ ev: 'dispatch', ...ev });
  if (!cap) { dispatch(); return null; }
  const { brief, ...light } = ev; // `queued` events stay small; dispatch carries the brief
  const poll = Math.min(Number(process.env.SWARM_QUEUE_POLL_MS) || 2000, 10e3);
  const t0 = from.t0 || Date.now();
  let queuedTs = from.queuedTs || 0;
  for (;;) {
    const out = withLock(() => {
      const now = Date.now();
      const events = lib.readEvents(lib.QUEUE_TAIL_BYTES);
      const r = core.admitStep(ev, events, now, { cap, queuedTs, t0, alive: lib.pidAlive, maxWaitMs: lib.maxWaitMs() });
      if (r.action === 'go') { dispatch(); return 'go'; }
      if (r.action === 'cancelled') return 'cancelled'; // the user cancelled this call (Esc) and started a new turn
      if (!queuedTs) { queuedTs = now; lib.append({ ts: now, ev: 'queued', ...light, busy: r.busy, cap, pid: process.pid }); }
      if (r.action === 'deny') {
        lib.append({ ev: 'queue_timeout', sid: ev.sid, tuid: ev.tuid, type: ev.type, waitedMs: now - queuedTs });
        return core.denyMessage(cap, ev.type, now - queuedTs) + holdersNote(ev, events, now);
      }
      return 'wait';
    });
    if (out === NO_LOCK) { dispatch(); return null; } // fail open
    if (out === 'go' || out === 'cancelled') return null;
    if (out !== 'wait') return out;
    sleep(poll);
  }
}

// ---- Shared queue client ----
const remoteError = (op, e) => lib.append({ ev: 'remote_error', op, error: clip(String((e && e.message) || e), 200) }, false);
const SPOOL = path.join(lib.HOME, 'remote-spool.jsonl'); // events the server did not get yet (sent with the next batch)
const SPOOL_MAX_AGE_MS = 24 * 3600e3;
// Per POST /events: under the server's limits (500 events, 1 MB). At most MAX_CHUNKS per hook call, so a big
// spool never holds a hook long; the rest waits for the next call.
const CHUNK_EVENTS = 200, CHUNK_BYTES = 256e3, MAX_CHUNKS = 3;

// Report pids of this host the server still counts (its reply's `open`) that are no longer running.
async function reap(cfg, open) {
  const pids = (Array.isArray(open) ? open : []).filter((p) => Number.isInteger(p) && p > 0 && !lib.pidAlive(p));
  if (!pids.length) return;
  try { await lib.remoteRequest(cfg, 'POST', '/events', { events: [{ ev: 'proc_gone', host: lib.hostId(), pids }] }); }
  catch (e) { remoteError('proc_gone', e); }
}

// Send this process's events (plus earlier unsent ones) to the server; on failure keep them for next time.
// False when the server could not be reached.
async function flush(cfg) {
  let spooled = [];
  const mine = `${SPOOL}.${process.pid}`;
  try {
    fs.renameSync(SPOOL, mine); // only one hook process takes the spool
    // late: the server keeps their original time; no brief: a late dispatch only needs to hold its slot
    spooled = lib.parseEvents(fs.readFileSync(mine, 'utf8')).filter((e) => Date.now() - e.ts < SPOOL_MAX_AGE_MS)
      .map(({ brief, ...e }) => ({ ...e, late: true }));
    fs.unlinkSync(mine);
  } catch { /* no spool */ }
  const host = lib.hostId();
  // tp (a local transcript path) only means something on this machine: keep it off the shared server
  const batch = [...spooled, ...lib.outbox.splice(0).map(({ tp, ...e }) => ({ ...e, host }))];
  if (!batch.length) return true;
  const chunks = [];
  let cur = [], bytes = 0;
  for (const e of batch) {
    const n = Buffer.byteLength(JSON.stringify(e));
    if (cur.length && (cur.length >= CHUNK_EVENTS || bytes + n > CHUNK_BYTES)) { chunks.push(cur); cur = []; bytes = 0; }
    cur.push(e); bytes += n;
  }
  chunks.push(cur);
  const respool = (list) => { try { fs.appendFileSync(SPOOL, list.flat().map((x) => JSON.stringify(x) + '\n').join('')); } catch { /* lost */ } };
  let open = [];
  for (let i = 0; i < chunks.length; i++) {
    if (i >= MAX_CHUNKS) { respool(chunks.slice(i)); break; }
    try { open = (await lib.remoteRequest(cfg, 'POST', '/events', { events: chunks[i] })).open; } catch (e) {
      remoteError('events', e);
      respool(chunks.slice(i));
      return false;
    }
  }
  await reap(cfg, open);
  return true;
}

// admit() against the shared queue: the server decides (atomically, for every machine); this host writes the
// same dispatch/queued/queue_timeout events to its local log for its pane. Any remote error: local admit().
async function remoteAdmit(ev, cfg) {
  const cap = lib.capacityOf(ev.type);
  if (!cap) { lib.append({ ev: 'dispatch', ...ev }); return null; } // never queued: no need to ask
  const { brief, ...light } = ev;
  const poll = Math.min(Number(process.env.SWARM_REMOTE_POLL_MS) || 5000, 10e3); // the server drops waiters silent for 30 s
  const t0 = Date.now();
  const body = { ev: { ...ev, host: lib.hostId(), cap, pid: process.pid }, maxWaitMs: lib.maxWaitMs() };
  // the server should know everything this host did before it decides; unreachable: the local queue decides
  if (!(await flush(cfg))) return admit(ev, { t0 });
  let queuedTs = 0;
  for (;;) {
    let r;
    try { r = await lib.remoteRequest(cfg, 'POST', '/admit', body); } catch (e) {
      remoteError('admit', e);
      // never freeze, never fail the session: the local queue decides the rest of this call (same max wait)
      return admit(ev, { t0, queuedTs });
    }
    await reap(cfg, r.open);
    if (r.go) { lib.append({ ev: 'dispatch', ...ev }, false); return null; }
    if (r.cancelled) return null;
    if (!queuedTs) { queuedTs = Date.now(); lib.append({ ts: queuedTs, ev: 'queued', ...light, busy: r.busy, cap, pid: process.pid }, false); }
    if (r.deny) {
      lib.append({ ev: 'queue_timeout', sid: ev.sid, tuid: ev.tuid, type: ev.type, waitedMs: r.waitedMs }, false);
      return String(r.deny) + holdersNote(ev, lib.readEvents(lib.QUEUE_TAIL_BYTES));
    }
    await new Promise((res) => setTimeout(res, poll));
  }
}

async function handle(h, remote = lib.remoteConfig()) {
  const sid = h.session_id;
  const base = { sid, cwd: h.cwd };
  switch (h.hook_event_name) {
    case 'SessionStart':
      if (process.env.SWARM_DASH_AUTOSTART !== '0') startDetached('server.js'); // exits by itself if the port is taken
      startDetached('update.js'); // self-update, at most once per 6 h
      // past 32 MB (checked first, so a normal start never waits for the lock); readers continue into events.1.jsonl
      if (lib.needsRotation()) withLock(() => lib.rotateEvents());
      // A resumed session is a new process: agents of its previous process are gone (their stop never logged).
      if (h.source === 'resume') {
        lib.append({ ev: 'session_end', ...base, reason: 'resumed' });
        try { fs.rmSync(cpidFile(sid), { force: true }); } catch { /* a dead cached pid is looked up again anyway */ }
      }
      break;
    case 'UserPromptSubmit': {
      // A subagent's hand-back arrives as a prompt too: not a new Lead turn (it would fake Lead tasks and
      // make a queued call of this session look cancelled, i.e. run without a slot).
      if (/^\s*<agent-message from=/.test(String(h.prompt || ''))) break;
      const ts = Date.now();
      fs.mkdirSync(lib.STATE_DIR, { recursive: true });
      fs.writeFileSync(stateFile(sid), JSON.stringify({ start: ts }));
      lib.append({ ev: 'lead_start', ...base, cpid: claudePid(sid), type: h.agent_type || 'main', prompt: clip(h.prompt, 2000), user: user() });
      break;
    }
    case 'Stop': {
      const st = lib.readJson(stateFile(sid), null);
      const u = lib.usageFromTranscript(h.transcript_path, st ? st.start : 0);
      lib.append({ ev: 'lead_stop', ...base, last: clip(h.last_assistant_message, 1500),
        cost: u && u.priced ? u.cost : null, tokens: u, model: u && u.model });
      break;
    }
    case 'PreToolUse': {
      const i = h.tool_input || {};
      if (h.tool_name !== 'Agent' && h.tool_name !== 'Task') break;
      const call = { ...base, cpid: claudePid(sid), tuid: h.tool_use_id, type: i.subagent_type || 'general-purpose',
        desc: clip(i.description, 300), brief: clip(i.prompt, 4000), bg: !!i.run_in_background };
      const deny = remote ? await remoteAdmit(call, remote) : admit(call);
      if (deny) {
        fs.writeSync(1, JSON.stringify({ hookSpecificOutput: {
          hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: deny } }));
      }
      break;
    }
    case 'PermissionDenied': {
      // PreToolUse (above) already granted this call a slot; the permission check then refused it.
      if (h.tool_name !== 'Agent' && h.tool_name !== 'Task') break;
      const i = h.tool_input || {};
      lib.append({ ev: 'denied', ...base, tuid: h.tool_use_id, type: i.subagent_type || 'general-purpose' });
      break;
    }
    case 'SubagentStart':
      lib.append({ ev: 'agent_start', ...base, cpid: claudePid(sid), aid: h.agent_id, type: h.agent_type, tp: agentTranscript(h) });
      break;
    case 'SubagentStop': {
      const u = lib.usageFromTranscript(h.agent_transcript_path);
      lib.append({ ev: 'agent_stop', ...base, aid: h.agent_id, type: h.agent_type, last: clip(h.last_assistant_message, 1500),
        cost: u && u.priced ? u.cost : null, tokens: u, model: u && u.model });
      break;
    }
    case 'SessionEnd':
      lib.append({ ev: 'session_end', ...base });
      try { fs.unlinkSync(stateFile(sid)); } catch { /* ignore */ }
      break;
  }
}

if (require.main === module) {
  let input = '';
  process.stdin.on('data', (d) => (input += d));
  process.stdin.on('end', async () => {
    let remote = null;
    try { remote = lib.remoteConfig(); await handle(JSON.parse(input), remote); } catch { /* never break the session */ }
    try { if (remote) await flush(remote); } catch { /* never break the session */ }
    try { if (remote && process.env.SWARM_SYNC !== '0' && !require('./sync').running()) startDetached('sync.js'); } catch { /* the board shows this machine only */ }
    process.exit(0);
  });
} else {
  module.exports = { findClaudePid, cachedClaudePid, cpidFile, agentTranscript, withLock, lockIdentity, stealLock, NO_LOCK, LOCK }; // for tests
}
