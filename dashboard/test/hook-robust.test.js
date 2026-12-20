'use strict';
// hook.js robustness: queue lock ownership/stealing, cpid discovery fallback, cancelled waiters, fail-open.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-hr-'));
process.env.SWARM_HOME = HOME; // before require: hook.js/lib.js resolve their paths at load
const HOOK = path.join(__dirname, '..', 'hook.js');
const hook = require(HOOK);
const { LOCK, NO_LOCK } = hook;

const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;
const makeLock = (owner) => {
  fs.mkdirSync(LOCK);
  if (owner) fs.writeFileSync(path.join(LOCK, 'owner'), JSON.stringify(owner));
};
const ownerOf = () => JSON.parse(fs.readFileSync(path.join(LOCK, 'owner'), 'utf8'));
const clean = () => { for (const f of fs.readdirSync(HOME)) if (f.startsWith('lock')) fs.rmSync(path.join(HOME, f), { recursive: true, force: true }); };
const leftovers = () => fs.readdirSync(HOME).filter((f) => f.startsWith('lock'));

test('findClaudePid: skips shells, else unknown (undefined) when the walk fails or finds no non-shell', () => {
  const tree = { 10: { ppid: 9, comm: 'sh' }, 9: { ppid: 8, comm: '/bin/bash' }, 8: { ppid: 1, comm: 'claude' } };
  const parent = (pid) => { if (!tree[pid]) throw new Error('no such pid'); return tree[pid]; };
  assert.equal(hook.findClaudePid(parent, 'linux', 10), 8);
  assert.equal(hook.findClaudePid(parent, 'darwin', 8), 8, 'parent is not a shell: it is Claude Code');
  assert.equal(hook.findClaudePid(() => { throw new Error('EACCES'); }, 'linux', 10), undefined, 'walk failed');
  const allShells = (pid) => ({ ppid: pid - 1, comm: 'sh' });
  assert.equal(hook.findClaudePid(allShells, 'linux', 100), undefined, 'no non-shell ancestor within reach');
  assert.equal(hook.findClaudePid(allShells, 'linux', 3), undefined, 'reached init');
});

test('findClaudePid on win32: one encoded PowerShell walk from the start pid; any failure is unknown', () => {
  const calls = [];
  const run = (file, args, opts) => { calls.push({ file, args, opts }); return '4242\r\n'; };
  assert.equal(hook.findClaudePid(null, 'win32', 1234, run), 4242);
  const { file, args, opts } = calls[0];
  assert.equal(file, path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
  assert.deepEqual(args.slice(0, 3), ['-NoProfile', '-NonInteractive', '-EncodedCommand']);
  const script = Buffer.from(args[3], 'base64').toString('utf16le');
  assert.match(script, /^\$p = 1234;/);
  assert.match(script, /\$shells = @\('cmd.exe', 'bash.exe', 'sh.exe', 'powershell.exe', 'pwsh.exe'\)/);
  assert.match(script, /\$claude = @\('claude.exe', 'node.exe', 'bun.exe'\)/);
  // only Claude Code is accepted: past shells, and any other process (a launcher that may exit) is unknown
  assert.match(script, /if \(\$claude -contains \$n\) \{ \$p; break \}\n  if \(\$shells -notcontains \$n\) \{ break \}/);
  assert.ok(opts.windowsHide && opts.timeout > 0);
  assert.equal(hook.findClaudePid(null, 'win32', 1234, () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }); }), undefined);
  assert.equal(hook.findClaudePid(null, 'win32', 1234, () => ''), undefined, 'only shells within reach');
  assert.equal(hook.findClaudePid(null, 'win32', 1234, () => 'garbage'), undefined);
  const tried = [];
  const noAbs = (file) => { tried.push(file); if (tried.length === 1) throw Object.assign(new Error('spawn'), { code: 'ENOENT' }); return '7'; };
  assert.equal(hook.findClaudePid(null, 'win32', 1234, noAbs), 7);
  assert.equal(tried[1], 'powershell.exe', 'falls back to PATH only when the absolute path is missing');
});

test('cachedClaudePid: reuses a live cached pid, looks a dead one up again, keeps a failure for 10 min', () => {
  let n = 0;
  const find = (pid) => () => { n++; return pid; };
  fs.rmSync(hook.cpidFile('w/1'), { force: true });
  assert.equal(hook.cachedClaudePid('w/1', find(process.pid)), process.pid);
  assert.equal(hook.cachedClaudePid('w/1', find(1)), process.pid, 'cache hit');
  assert.equal(n, 1);
  fs.writeFileSync(hook.cpidFile('w/1'), String(deadPid()));
  assert.equal(hook.cachedClaudePid('w/1', find(process.pid)), process.pid, 'dead cached pid: recomputed');
  assert.equal(n, 2);
  fs.rmSync(hook.cpidFile('w/2'), { force: true });
  assert.equal(hook.cachedClaudePid('w/2', find(undefined)), undefined);
  assert.equal(hook.cachedClaudePid('w/2', find(process.pid)), undefined, 'recent failure: no new lookup');
  assert.equal(n, 3);
  const old = (Date.now() - 11 * 60e3) / 1000;
  fs.utimesSync(hook.cpidFile('w/2'), old, old);
  assert.equal(hook.cachedClaudePid('w/2', find(process.pid)), process.pid, 'old failure: looked up again');
  assert.equal(n, 4);
});

test('SessionStart resume drops the cached Claude Code pid', () => {
  fs.mkdirSync(path.dirname(hook.cpidFile('r1')), { recursive: true });
  fs.writeFileSync(hook.cpidFile('r1'), String(process.pid));
  spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'r1', source: 'resume' }),
    env: { ...process.env, SWARM_HOME: HOME, SWARM_DASH_AUTOSTART: '0', SWARM_AUTO_UPDATE: '0' } });
  assert.ok(!fs.existsSync(hook.cpidFile('r1')));
});

test('agentTranscript: agent_transcript_path if given, else derived from transcript_path (POSIX and Windows paths)', () => {
  const { agentTranscript } = hook;
  assert.equal(agentTranscript({ agent_transcript_path: '/t/a.jsonl', transcript_path: '/p/s.jsonl', agent_id: 'a1' }), '/t/a.jsonl');
  assert.equal(agentTranscript({ transcript_path: '/h/.claude/projects/p/sid.jsonl', agent_id: 'a1' }, path.posix),
    '/h/.claude/projects/p/sid/subagents/agent-a1.jsonl');
  assert.equal(agentTranscript({ transcript_path: 'C:\\Users\\x\\.claude\\projects\\p\\sid.jsonl', agent_id: 'a1' }, path.win32),
    'C:\\Users\\x\\.claude\\projects\\p\\sid\\subagents\\agent-a1.jsonl');
  for (const h of [{}, { transcript_path: '/p/s.jsonl' }, { transcript_path: '/p/s.txt', agent_id: 'a1' }, { transcript_path: 7, agent_id: 'a1' }]) {
    assert.equal(agentTranscript(h), undefined);
  }
});

test('SubagentStart logs the subagent transcript as tp', () => {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-hr-'));
  const run = (x) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ hook_event_name: 'SubagentStart', session_id: 's1',
    cwd: '/w', agent_type: 'coder', ...x }), env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0' } });
  run({ agent_id: 'a1', transcript_path: path.join(h, 's1.jsonl') });
  run({ agent_id: 'a2', transcript_path: path.join(h, 's1.jsonl'), agent_transcript_path: path.join(h, 'given.jsonl') });
  run({ agent_id: 'a3' });
  assert.deepEqual(evs(h).filter((e) => e.ev === 'agent_start').map((e) => [e.aid, e.tp]),
    [['a1', path.join(h, 's1', 'subagents', 'agent-a1.jsonl')], ['a2', path.join(h, 'given.jsonl')], ['a3', undefined]]);
});

test('lock: stale when its owner process is dead, even if fresh', () => {
  clean();
  makeLock({ token: 'dead', pid: deadPid() });
  assert.equal(hook.withLock(() => 'ran'), 'ran');
  assert.deepEqual(leftovers(), []);
});

test('lock: a live, fresh lock is respected; the hook gives up (NO_LOCK) at the deadline', () => {
  clean();
  makeLock({ token: 'live', pid: process.pid });
  process.env.SWARM_LOCK_WAIT_MS = '300';
  try {
    let ran = false;
    const t0 = Date.now();
    assert.equal(hook.withLock(() => { ran = true; }), NO_LOCK);
    assert.equal(ran, false);
    assert.ok(Date.now() - t0 < 3000);
    assert.equal(ownerOf().token, 'live', 'the live lock is untouched');
  } finally { delete process.env.SWARM_LOCK_WAIT_MS; clean(); }
});

test('lock: a stale lock whose steal keeps losing the race still ends at the deadline (no spin)', () => {
  clean();
  makeLock({ token: 'dead', pid: deadPid() }); // stale: owner is dead
  process.env.SWARM_LOCK_WAIT_MS = '200';
  const realRename = fs.renameSync;
  fs.renameSync = (a, b) => { if (String(a) === LOCK) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return realRename(a, b); };
  try {
    const t0 = Date.now();
    let ran = false;
    assert.equal(hook.withLock(() => { ran = true; }), NO_LOCK);
    assert.equal(ran, false);
    assert.ok(Date.now() - t0 < 3000, 'returned promptly instead of spinning');
  } finally { fs.renameSync = realRename; delete process.env.SWARM_LOCK_WAIT_MS; clean(); }
});

test('lock steal race: a lock replaced after it was judged stale is put back, not deleted', () => {
  clean();
  makeLock({ token: 'stale', pid: deadPid() });
  const judged = hook.lockIdentity();
  // another stealer removes it and a live hook takes the lock before our rename
  fs.rmSync(LOCK, { recursive: true });
  makeLock({ token: 'live', pid: process.pid });
  assert.equal(hook.stealLock(judged, 'me'), 'raced');
  assert.equal(ownerOf().token, 'live');
  assert.deepEqual(leftovers(), ['lock']);
  // the one it judged is removed
  clean();
  makeLock({ token: 'stale', pid: deadPid() });
  assert.equal(hook.stealLock(hook.lockIdentity(), 'me'), 'stolen');
  assert.deepEqual(leftovers(), []);
});

test('lock release: never removes a lock it no longer owns', () => {
  clean();
  hook.withLock(() => {
    // our lock got stolen and a live hook holds a new one
    fs.rmSync(LOCK, { recursive: true });
    makeLock({ token: 'other', pid: process.pid });
  });
  assert.equal(ownerOf().token, 'other');
  clean();
  hook.withLock(() => {});
  assert.deepEqual(leftovers(), [], 'releases its own lock');
});

// A test that fails while a hook is still queued must not leave it waiting (up to 30 min): its stdio pipes
// would keep this file's process, and `npm test`, alive.
const children = new Set();
test.after(() => children.forEach((c) => c.kill()));
function runHook(home, { sid = 's1', tuid, type, env = {} }) {
  const child = spawn(process.execPath, [HOOK], {
    env: { ...process.env, SWARM_HOME: home, SWARM_DASH_AUTOSTART: '0', SWARM_QUEUE_POLL_MS: '100', ...env },
  });
  children.add(child);
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const done = new Promise((resolve) => child.on('exit', (code) => resolve({ code, out })));
  child.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', session_id: sid, cwd: '/w', tool_name: 'Agent',
    tool_use_id: tuid, tool_input: { subagent_type: type, description: `task ${tuid}`, prompt: 'do it' } }));
  return done;
}
const evs = (h) => { try { return fs.readFileSync(path.join(h, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const put = (h, ...e) => fs.appendFileSync(path.join(h, 'events.jsonl'), e.map((x) => JSON.stringify({ ts: Date.now(), ...x }) + '\n').join(''));

test('a waiter cancelled with Esc (new turn from its sid) never dispatches when the slot frees', async () => {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-hr-'));
  put(h, { ev: 'agent_start', sid: 'other', aid: 't0', type: 'tester' });
  const done = runHook(h, { tuid: 'tw', type: 'tester' });
  const t0 = Date.now();
  while (!evs(h).some((e) => e.ev === 'queued')) {
    assert.ok(Date.now() - t0 < 30e3, 'queued in time'); // a deadline only: a slow runner can take seconds per process start
    await new Promise((r) => setTimeout(r, 25));
  }
  put(h, { ev: 'lead_start', sid: 's1', prompt: 'next turn' }, { ev: 'agent_stop', sid: 'other', aid: 't0', type: 'tester' });
  const { code, out } = await done;
  assert.equal(code, 0); assert.equal(out, '');
  assert.ok(!evs(h).some((e) => e.ev === 'dispatch' && e.tuid === 'tw'));
});

test('fail open: an unusable SWARM_HOME never blocks the call', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-hr-')), 'not-a-dir');
  fs.writeFileSync(f, '');
  // Blocking would mean waiting for the lock or the queue: both set to 60 s, so finishing sooner shows the hook failed
  // open at once, without a wall-clock guess at how slow a runner starts a process.
  const t0 = Date.now();
  const { code, out } = await runHook(f, { tuid: 'tf', type: 'tester', env: { SWARM_LOCK_WAIT_MS: '60000', SWARM_QUEUE_MAX_WAIT_S: '60' } });
  assert.equal(code, 0); assert.equal(out, '');
  assert.ok(Date.now() - t0 < 60e3);
});
