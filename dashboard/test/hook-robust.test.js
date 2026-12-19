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
  assert.equal(hook.findClaudePid(parent, 'win32', 10), undefined, 'windows');
  const allShells = (pid) => ({ ppid: pid - 1, comm: 'sh' });
  assert.equal(hook.findClaudePid(allShells, 'linux', 100), undefined, 'no non-shell ancestor within reach');
  assert.equal(hook.findClaudePid(allShells, 'linux', 3), undefined, 'reached init');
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

function runHook(home, { sid = 's1', tuid, type, env = {} }) {
  const child = spawn(process.execPath, [HOOK], {
    env: { ...process.env, SWARM_HOME: home, SWARM_DASH_AUTOSTART: '0', SWARM_QUEUE_POLL_MS: '100', ...env },
  });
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
    assert.ok(Date.now() - t0 < 3000, 'queued in time');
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
  const t0 = Date.now();
  const { code, out } = await runHook(f, { tuid: 'tf', type: 'tester' });
  assert.equal(code, 0); assert.equal(out, '');
  assert.ok(Date.now() - t0 < 5000);
});
