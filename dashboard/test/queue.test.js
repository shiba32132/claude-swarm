'use strict';
// Swarm queue: per-role capacity enforced by the PreToolUse hook across sessions.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');

const HOOK = path.join(__dirname, '..', 'hook.js');
const LIB = path.join(__dirname, '..', 'lib.js');

function home() { return fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-q-')); }
const eventsFile = (h) => path.join(h, 'events.jsonl');
function write(h, ...evs) {
  fs.appendFileSync(eventsFile(h), evs.map((e) => JSON.stringify({ ts: Date.now(), ...e }) + '\n').join(''));
}
function events(h) {
  try { return fs.readFileSync(eventsFile(h), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
const running = (h, type, n) => write(h, ...Array.from({ length: n }, (_, i) => ({ ev: 'agent_start', sid: 'other', aid: `${type}${i}`, type })));

// A test that fails while a hook is still queued must not leave it waiting (up to 30 min): its stdio pipes
// would keep this file's process, and `npm test`, alive.
const children = new Set();
test.after(() => children.forEach((c) => c.kill()));
function runHook(h, { tuid, type, env = {}, sid = 's1' }) {
  const child = spawn(process.execPath, [HOOK], {
    env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0', SWARM_QUEUE_POLL_MS: '100', ...env },
  });
  children.add(child);
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const done = new Promise((resolve) => child.on('exit', (code) => resolve({ code, out })));
  child.stdin.end(JSON.stringify({ hook_event_name: 'PreToolUse', session_id: sid, cwd: '/w', tool_name: 'Agent',
    tool_use_id: tuid, tool_input: { subagent_type: type, description: `task ${tuid}`, prompt: 'do it' } }));
  return { child, done, exited: () => child.exitCode !== null };
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms = 30e3) { // a deadline only: returns as soon as cond holds
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await delay(25); }
}

test('(a) 3rd coder-lite waits until one of 2 running coder-lites stops', async () => {
  const h = home();
  running(h, 'coder-lite', 2);
  const r = runHook(h, { tuid: 't3', type: 'claude-swarm:coder-lite' });
  await until(() => events(h).some((e) => e.ev === 'queued')); // a node start can take > 500 ms on a Windows runner
  assert.equal(r.exited(), false, 'hook should still be waiting');
  const q = events(h).filter((e) => e.ev === 'queued');
  assert.equal(q.length, 1);
  assert.equal(q[0].tuid, 't3'); assert.equal(q[0].busy, 2); assert.equal(q[0].cap, 2);
  assert.equal(q[0].brief, undefined, 'queued events carry no brief');
  assert.equal(q[0].desc, 'task t3');
  write(h, { ev: 'agent_stop', sid: 'other', aid: 'coder-lite0', type: 'coder-lite' });
  const { code, out } = await r.done;
  assert.equal(code, 0); assert.equal(out, '');
  const d = events(h).filter((e) => e.ev === 'dispatch');
  assert.equal(d.length, 1); assert.equal(d[0].tuid, 't3'); assert.equal(d[0].brief, 'do it');
});

test('roster: coder (Opus) cap 1, coder-lite (Sonnet) cap 2, reviewer cap 4', async () => {
  const h = home();
  running(h, 'coder', 1);
  const r = runHook(h, { tuid: 'tc', type: 'coder', env: { SWARM_QUEUE_MAX_WAIT_S: '1' } });
  assert.match((await r.done).out, /all 1 coder agents are busy/);
  const lib = require(LIB);
  assert.deepEqual(['coder', 'coder-lite', 'reviewer', 'tester'].map((t) => lib.capacityOf(t, lib.DEFAULT_ROSTER)), [1, 2, 4, 1]);
});

test('(b) two simultaneous calls with one free slot: one dispatches, one queues', async () => {
  const h = home();
  running(h, 'coder-lite', 1);
  const a = runHook(h, { tuid: 'ta', type: 'coder-lite' });
  const b = runHook(h, { tuid: 'tb', type: 'coder-lite' });
  await until(() => events(h).some((e) => e.ev === 'queued'));
  await Promise.race([a.done, b.done]);
  await delay(300);
  const ev = events(h);
  const d = ev.filter((e) => e.ev === 'dispatch'), q = ev.filter((e) => e.ev === 'queued');
  assert.equal(d.length, 1); assert.equal(q.length, 1);
  assert.notEqual(d[0].tuid, q[0].tuid);
  assert.equal([a, b].filter((x) => x.exited()).length, 1);
  a.child.kill(); b.child.kill();
});

test('(c) gives up after SWARM_QUEUE_MAX_WAIT_S and denies the call', async () => {
  const h = home();
  running(h, 'tester', 1);
  const { code, out } = await runHook(h, { tuid: 'tt', type: 'tester', env: { SWARM_QUEUE_MAX_WAIT_S: '1' } }).done;
  assert.equal(code, 0);
  const o = JSON.parse(out).hookSpecificOutput;
  assert.equal(o.hookEventName, 'PreToolUse'); assert.equal(o.permissionDecision, 'deny');
  assert.match(o.permissionDecisionReason, /^Swarm queue: all 1 tester agents are busy; waited 0 min\./);
  const t = events(h).filter((e) => e.ev === 'queue_timeout');
  assert.equal(t.length, 1); assert.equal(t[0].tuid, 'tt'); assert.ok(t[0].waitedMs >= 900);
  assert.ok(!events(h).some((e) => e.ev === 'dispatch'));
});

test('a subagent hand-back prompt does not cancel a queued call of the same session', async () => {
  const h = home();
  running(h, 'coder', 1);
  const r = runHook(h, { tuid: 'q1', type: 'coder' });
  await until(() => events(h).some((e) => e.ev === 'queued'));
  const hb = spawn(process.execPath, [HOOK], { env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0' } });
  children.add(hb);
  hb.stdin.end(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/w',
    prompt: '<agent-message from="abc">\n[Subagent hand-back] OK' }));
  await new Promise((res) => hb.on('exit', res));
  await delay(400);
  assert.equal(r.exited(), false, 'queued call must keep waiting');
  assert.equal(events(h).some((e) => e.ev === 'lead_start'), false);
  r.child.kill();
});

test('(d) types outside the roster (Explore) never queue', async () => {
  const h = home();
  running(h, 'Explore', 10);
  const { code, out } = await runHook(h, { tuid: 'te', type: 'Explore' }).done;
  assert.equal(code, 0); assert.equal(out, '');
  assert.ok(!events(h).some((e) => e.ev === 'queued'));
  assert.equal(events(h).filter((e) => e.ev === 'dispatch').length, 1);
});

test('(e) a granted dispatch reserves a slot for 60s only', async () => {
  const h = home();
  // fresh reservation: the only researcher slot is taken
  write(h, { ev: 'dispatch', sid: 'x', tuid: 'old', type: 'researcher' });
  const r = runHook(h, { tuid: 'tr', type: 'researcher', env: { SWARM_QUEUE_MAX_WAIT_S: '1' } });
  assert.match((await r.done).out, /deny/);
  // a reservation older than 60s (denied by the user, never started) doesn't count
  const h2 = home();
  write(h2, { ts: Date.now() - 61e3, ev: 'dispatch', sid: 'x', tuid: 'old', type: 'researcher' });
  const r2 = await runHook(h2, { tuid: 'tr', type: 'researcher' }).done;
  assert.equal(r2.out, '');
  assert.ok(!events(h2).some((e) => e.ev === 'queued'));
});

test('(f) buildState shows a waiting task as queued, then normal after dispatch + agent_start', () => {
  const h = home();
  running(h, 'reviewer', 4);
  const now = Date.now();
  write(h, { ts: now, ev: 'queued', sid: 's1', cwd: '/w', tuid: 'tq', type: 'claude-swarm:reviewer', desc: 'review it',
    brief: 'b', bg: false, busy: 4, cap: 4, pid: process.pid });
  const state = () => JSON.parse(execFileSync(process.execPath, ['-e',
    `process.stdout.write(JSON.stringify(require(${JSON.stringify(LIB)}).buildState()))`], { env: { ...process.env, SWARM_HOME: h } }));

  let s = state();
  const q = s.tasks.find((t) => t.status === 'queued');
  assert.ok(q); assert.equal(q.agent, ''); assert.equal(q.desc, 'review it'); assert.equal(q.type, 'reviewer');
  const revs = s.agents.filter((a) => a.type === 'reviewer');
  assert.deepEqual(revs.map((a) => [a.name, a.active, a.queued]), [['Reviewer 1', 2, 1], ['Reviewer 2', 2, 1]]);
  assert.ok(s.agents.filter((a) => a.type !== 'reviewer').every((a) => a.queued === 0));

  write(h, { ev: 'agent_stop', sid: 'other', aid: 'reviewer0', type: 'reviewer', last: 'Verdict: PASS' },
    { ts: now + 5000, ev: 'dispatch', sid: 's1', cwd: '/w', tuid: 'tq', type: 'claude-swarm:reviewer', desc: 'review it', brief: 'b', bg: false },
    { ts: now + 5100, ev: 'agent_start', sid: 's1', aid: 'rnew', type: 'claude-swarm:reviewer' });
  s = state();
  assert.ok(!s.tasks.some((t) => t.status === 'queued'));
  const t = s.tasks.find((x) => x.id === 'rnew');
  assert.equal(t.status, 'running'); assert.equal(t.desc, 'review it'); assert.equal(t.waitedMs, 5000);
  assert.equal(t.agent, 'Reviewer 1'); // the slot freed by reviewer0
  assert.ok(s.agents.every((a) => a.queued === 0));
});

test('buildState: queue_timeout marks the waiting task failed', () => {
  const h = home();
  write(h, { ev: 'queued', sid: 's1', tuid: 'tq', type: 'ux', desc: 'd', busy: 1, cap: 1, pid: process.pid },
    { ev: 'queue_timeout', sid: 's1', tuid: 'tq', type: 'ux', waitedMs: 1800e3 });
  const s = JSON.parse(execFileSync(process.execPath, ['-e',
    `process.stdout.write(JSON.stringify(require(${JSON.stringify(LIB)}).buildState()))`], { env: { ...process.env, SWARM_HOME: h } }));
  const t = s.tasks.find((x) => x.id === 'q:tq');
  assert.equal(t.status, 'failed'); assert.equal(t.result, 'Gave up waiting for a free ux agent');
  assert.ok(!s.agents.some((a) => a.name === ''));
});

test('FIFO: the older waiter gets the freed slot first', async () => {
  const h = home();
  running(h, 'tester', 1);
  const a = runHook(h, { tuid: 'first', type: 'tester' });
  await until(() => events(h).some((e) => e.ev === 'queued' && e.tuid === 'first'));
  const b = runHook(h, { tuid: 'second', type: 'tester' });
  await until(() => events(h).some((e) => e.ev === 'queued' && e.tuid === 'second'));
  write(h, { ev: 'agent_stop', sid: 'other', aid: 'tester0', type: 'tester' });
  await a.done;
  await delay(400);
  assert.equal(b.exited(), false, 'the newer waiter keeps waiting (the dispatch holds the slot)');
  assert.deepEqual(events(h).filter((e) => e.ev === 'dispatch').map((e) => e.tuid), ['first']);
  b.child.kill();
});

test('resumed session: agents started after its session_end still hold slots', async () => {
  const h = home();
  const t = Date.now();
  write(h, { ts: t - 5000, ev: 'agent_start', sid: 'old', aid: 'before', type: 'tester' },
    { ts: t - 4000, ev: 'session_end', sid: 'old' },
    { ts: t - 3000, ev: 'agent_start', sid: 'old', aid: 'after', type: 'tester' });
  const r = await runHook(h, { tuid: 'tn', type: 'tester', sid: 'new', env: { SWARM_QUEUE_MAX_WAIT_S: '1' } }).done;
  assert.match(r.out, /deny/);
  const q = events(h).filter((e) => e.ev === 'queued');
  assert.equal(q.length, 1); assert.equal(q[0].busy, 1);
});

test('lock: an unremovable fresh lock makes the hook fail open (dispatch + allow) after the deadline', async () => {
  const h = home();
  fs.writeFileSync(path.join(h, 'lock'), 'not a dir'); // fresh, so never stale, and mkdir always fails
  const t0 = Date.now();
  const r = await runHook(h, { tuid: 'tl', type: 'tester', env: { SWARM_LOCK_WAIT_MS: '500' } }).done;
  assert.ok(Date.now() - t0 < 5000, 'exits within a few seconds');
  assert.equal(r.code, 0); assert.equal(r.out, '');
  assert.deepEqual(events(h).filter((e) => e.ev === 'dispatch').map((e) => e.tuid), ['tl']);
});

test('lock: a stale lock dir with files in it is stolen and removed', async () => {
  const h = home();
  const lock = path.join(h, 'lock');
  fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'owner'), 'someone-else');
  const old = new Date(Date.now() - 60e3);
  fs.utimesSync(lock, old, old);
  const r = await runHook(h, { tuid: 'ts', type: 'tester' }).done;
  assert.equal(r.code, 0); assert.equal(r.out, '');
  assert.deepEqual(events(h).filter((e) => e.ev === 'dispatch').map((e) => e.tuid), ['ts']);
  assert.deepEqual(fs.readdirSync(h).filter((f) => f.startsWith('lock')), [], 'no lock left behind');
});

test('cpid: records the Claude Code process, skipping the /bin/sh -c wrapper', { skip: process.platform === 'win32' }, () => {
  const h = home();
  // Claude Code runs hooks as `/bin/sh -c "<command>"`: our pid plays the Claude Code process here
  execFileSync('/bin/sh', ['-c', `SWARM_DASH_AUTOSTART=0 "${process.execPath}" "${HOOK}"`], {
    input: JSON.stringify({ hook_event_name: 'SubagentStart', session_id: 's1', agent_id: 'a1', agent_type: 'coder' }),
    env: { ...process.env, SWARM_HOME: h },
  });
  const e = events(h).find((x) => x.ev === 'agent_start');
  assert.equal(e.cpid, process.pid);
});

test('PermissionDenied on an Agent call logs `denied`, which frees the slot its dispatch reserved', () => {
  const h = home();
  write(h, { ev: 'dispatch', sid: 's1', tuid: 'td', type: 'coder' });
  const run = (input) => execFileSync(process.execPath, [HOOK], { input: JSON.stringify({ session_id: 's1', cwd: '/w', ...input }),
    env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0' } });
  run({ hook_event_name: 'PermissionDenied', tool_name: 'Bash', tool_use_id: 'tb', tool_input: {}, reason: 'no' });
  run({ hook_event_name: 'PermissionDenied', tool_name: 'Agent', tool_use_id: 'td', tool_input: { subagent_type: 'claude-swarm:coder' }, reason: 'no' });
  assert.deepEqual(events(h).filter((e) => e.ev === 'denied').map((e) => [e.sid, e.tuid, e.type]), [['s1', 'td', 'claude-swarm:coder']]);
  const lib = require(LIB);
  assert.equal(lib.queueState('coder', lib.parseEvents(fs.readFileSync(eventsFile(h), 'utf8'))).busy, 0);
});

test('a killed task-notification logs the agent_stop SubagentStop never sent, which frees the slot', () => {
  const h = home();
  write(h, { ev: 'agent_start', sid: 's1', aid: 'k1', type: 'tester' }, { ev: 'agent_start', sid: 's1', aid: 'c1', type: 'coder' });
  const note = (id, status) => `<task-notification>\n<task-id>${id}</task-id>\n<status>${status}</status>\n</task-notification>`;
  const run = (prompt) => execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's1', cwd: '/w', prompt }),
    env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0' } });
  const stops = () => events(h).filter((e) => e.ev === 'agent_stop').map((e) => [e.aid, e.type]);
  run(note('c1', 'completed')); // SubagentStop logs this one
  run(note('bash1', 'killed')); // a background command, not an agent
  run(`why? ${note('c1', 'killed')}`); // quoted by the user
  assert.deepEqual(stops(), []);
  run(`${note('c1', 'completed')}\n${note('k1', 'killed')}`);
  run(note('k1', 'killed')); // already stopped
  assert.deepEqual(stops(), [['k1', 'tester']]);
  const lib = require(LIB);
  const evs = lib.parseEvents(fs.readFileSync(eventsFile(h), 'utf8'));
  assert.equal(lib.queueState('tester', evs).busy, 0);
  assert.equal(lib.queueState('coder', evs).busy, 1);
  assert.equal(lib.buildState(evs).tasks.find((t) => t.id === 'k1').status, 'interrupted');
});

test('PostToolUse of TaskStop frees the slot at once; the notification that follows adds no second stop', () => {
  const h = home();
  write(h, { ev: 'agent_start', sid: 's1', aid: 'k1', type: 'tester' });
  const run = (input) => execFileSync(process.execPath, [HOOK], { input: JSON.stringify({ session_id: 's1', cwd: '/w', ...input }),
    env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0' } });
  run({ hook_event_name: 'PostToolUse', tool_name: 'TaskStop', tool_input: { task_id: 'k1' }, tool_response: { task_id: 'k1', task_type: 'local_agent' } });
  const lib = require(LIB);
  assert.equal(lib.queueState('tester', lib.parseEvents(fs.readFileSync(eventsFile(h), 'utf8'))).busy, 0);
  run({ hook_event_name: 'UserPromptSubmit', prompt: '<task-notification>\n<task-id>k1</task-id>\n<status>killed</status>\n</task-notification>' });
  assert.equal(events(h).filter((e) => e.ev === 'agent_stop').length, 1);
});

// No cpid (Windows when the PowerShell walk fails): a silent agent still holds its slot; the deny names it.
test('no cpid + old transcript: the slot stays held; the deny names the agent and how to stop it', async () => {
  const h = home();
  const tp = path.join(h, 'agent-x.jsonl');
  fs.writeFileSync(tp, '{}\n');
  const old = (Date.now() - 3600e3) / 1000;
  fs.utimesSync(tp, old, old);
  write(h, { ts: Date.now() - 3600e3, ev: 'agent_start', sid: 's1', aid: 'mine', type: 'coder', tp },
    { ev: 'agent_start', sid: 'other', aid: 'theirs', type: 'coder' });
  const r = await runHook(h, { tuid: 'tc', type: 'coder', env: { SWARM_QUEUE_MAX_WAIT_S: '1' } }).done;
  const reason = JSON.parse(r.out).hookSpecificOutput.permissionDecisionReason;
  assert.equal(events(h).filter((e) => e.ev === 'queued').length, 1);
  assert.ok(!events(h).some((e) => e.ev === 'dispatch'));
  assert.match(reason, /mine \(silent 60 min\): if it is stuck, stop it with TaskStop mine, then retry/);
  assert.match(reason, /theirs \(silent 0 min\): running in another session; ask the user to stop it/);
});
