'use strict';
// In-process tests of dashboard/lib.js replay logic (queueState, buildState, readEvents).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

process.env.SWARM_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-lib-')); // before require: no roster.json
delete process.env.SWARM_QUEUE_MAX_WAIT_S;
const lib = require('../lib');

const FIX = path.join(__dirname, 'fixtures');
const R = lib.DEFAULT_ROSTER;
// a pid that is certainly not alive: a child that has already exited
const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;

test('parity fixture: buildState(events, now) matches parity.expected.json', () => {
  const expected = JSON.parse(fs.readFileSync(path.join(FIX, 'parity.expected.json'), 'utf8'));
  const events = lib.parseEvents(fs.readFileSync(path.join(FIX, 'parity.jsonl'), 'utf8'));
  const s = lib.buildState(events, expected.now, R);
  assert.deepEqual(s.tasks.map((t) => ({ id: t.id, status: t.status, agent: t.agent, waitedMs: t.waitedMs ?? null })), expected.tasks);
  const byName = Object.fromEntries(s.agents.map((a) => [a.name, a]));
  assert.deepEqual(['Coder 1', 'Coder 2', 'Coder 3'].map((n) => [byName[n].type, byName[n].active, byName[n].queued]),
    [['coder', 1, 1], ['coder-lite', 1, 0], ['coder-lite', 1, 0]]);
  assert.ok(s.agents.every((a) => !('roleCapacity' in a)));
});

test('queueState: resumed sid counts entities created after its last session_end', () => {
  const ev = [
    { ts: 1, ev: 'agent_start', sid: 'old', aid: 'a', type: 'tester' },
    { ts: 2, ev: 'session_end', sid: 'old' },
    { ts: 3, ev: 'agent_start', sid: 'old', aid: 'b', type: 'tester' },
    { ts: 4, ev: 'dispatch', sid: 'old', tuid: 'd', type: 'tester' },
  ];
  assert.equal(lib.queueState('tester', ev, 10).busy, 2); // b + the fresh reservation d; a ended
  ev.push({ ts: 5, ev: 'session_end', sid: 'old' });
  assert.equal(lib.queueState('tester', ev, 10).busy, 0);
});

test('queueState/buildState: a dead Claude Code process (cpid) frees its slots', () => {
  const dead = deadPid();
  const now = Date.now();
  const ev = [
    { ts: now - 9000, ev: 'lead_start', sid: 'x', cpid: dead, prompt: 'p' },
    { ts: now - 8000, ev: 'agent_start', sid: 'x', aid: 'a', type: 'tester', cpid: dead },
    { ts: now - 7000, ev: 'dispatch', sid: 'x', tuid: 'd', type: 'ux', cpid: dead },
    { ts: now - 6000, ev: 'queued', sid: 'x', tuid: 'q', type: 'ux', cpid: dead },
    { ts: now - 5000, ev: 'agent_start', sid: 'y', aid: 'live', type: 'tester', cpid: process.pid },
  ];
  assert.equal(lib.queueState('tester', ev, now).busy, 1);
  const ux = lib.queueState('ux', ev, now);
  assert.equal(ux.busy, 0); assert.equal(ux.waiting.length, 0);
  const s = lib.buildState(ev, now, R);
  const st = Object.fromEntries(s.tasks.map((t) => [t.id, [t.status, t.end]]));
  assert.deepEqual(st, { [`x:${now - 9000}`]: ['interrupted', now - 6000], a: ['interrupted', now - 6000],
    'q:q': ['interrupted', now - 6000], live: ['running', null] });
});

test('Esc on a waiting call: a later lead_start/lead_stop of the same sid ends the waiter', () => {
  const now = Date.now();
  for (const next of ['lead_start', 'lead_stop']) {
    const ev = [
      { ts: now - 3000, ev: 'lead_start', sid: 's', prompt: 'p' },
      { ts: now - 2000, ev: 'queued', sid: 's', tuid: 'w', type: 'ux', pid: process.pid },
      { ts: now - 1500, ev: 'queued', sid: 'other', tuid: 'w2', type: 'ux', pid: process.pid },
    ];
    assert.equal(lib.queueState('ux', ev, now).waiting.length, 2);
    ev.push({ ts: now - 1000, ev: next, sid: 's' });
    assert.deepEqual(lib.queueState('ux', ev, now).waiting.map((q) => q.tuid), ['w2'], next);
    const t = lib.buildState(ev, now, R).tasks.find((x) => x.id === 'q:w');
    assert.equal(t.status, 'interrupted'); assert.equal(t.end, now - 1000);
  }
});

test('interrupted tasks always get an end time', () => {
  const now = Date.now();
  const ev = [
    { ts: now - 3000e3, ev: 'queued', sid: 's', tuid: 'old', type: 'ux' }, // outlived the max wait
    { ts: now - 10e3, ev: 'queued', sid: 's', tuid: 'deadhook', type: 'ux', pid: deadPid() },
    { ts: now - 5e3, ev: 'lead_start', sid: 'z', prompt: 'a' },
    { ts: now - 4e3, ev: 'lead_start', sid: 'z', prompt: 'b' },
  ];
  const s = lib.buildState(ev, now, R);
  for (const t of s.tasks.filter((x) => x.status === 'interrupted')) assert.equal(typeof t.end, 'number', t.id);
  assert.equal(s.tasks.filter((x) => x.status === 'interrupted').length, 3);
});

test('duplicate queued with a seen tuid is ignored', () => {
  const now = Date.now();
  const ev = [
    { ts: now - 2000, ev: 'queued', sid: 's', tuid: 'w', type: 'ux', desc: 'first' },
    { ts: now - 1000, ev: 'queued', sid: 's', tuid: 'w', type: 'ux', desc: 'dup' },
  ];
  const q = lib.queueState('ux', ev, now).waiting;
  assert.equal(q.length, 1); assert.equal(q[0].desc, 'first');
  const tasks = lib.buildState(ev, now, R).tasks;
  assert.equal(tasks.length, 1); assert.equal(tasks[0].desc, 'first'); assert.equal(tasks[0].start, now - 2000);
});

test('maxWaitMs is capped below the 1900s hook timeout', () => {
  try {
    process.env.SWARM_QUEUE_MAX_WAIT_S = '99999';
    assert.equal(lib.maxWaitMs(), 1850e3);
    process.env.SWARM_QUEUE_MAX_WAIT_S = '60';
    assert.equal(lib.maxWaitMs(), 60e3);
    process.env.SWARM_QUEUE_MAX_WAIT_S = 'nonsense';
    assert.equal(lib.maxWaitMs(), 1800e3);
  } finally { delete process.env.SWARM_QUEUE_MAX_WAIT_S; }
});

test('readEvents(maxBytes) reads only the tail, starting at the first full line', () => {
  const lines = Array.from({ length: 50 }, (_, i) => JSON.stringify({ ts: i, ev: 'x', type: 'claude-swarm:coder', pad: 'p'.repeat(100) }));
  fs.writeFileSync(lib.EVENTS, lines.join('\n') + '\n');
  assert.equal(lib.readEvents().length, 50);
  const tail = lib.readEvents(1000);
  assert.ok(tail.length > 0 && tail.length < 10);
  assert.equal(tail[tail.length - 1].ts, 49);
  assert.equal(tail[0].ts, 50 - tail.length, 'no torn first line, contiguous');
  assert.equal(tail[0].type, 'coder');
});

test('events without a tuid are ignored by the queue (as in the pane)', () => {
  const now = Date.now();
  const ev = [
    { ts: now - 3000, ev: 'queued', sid: 's', type: 'ux' },
    { ts: now - 2000, ev: 'queue_timeout', sid: 's', type: 'ux' },
    { ts: now - 1000, ev: 'queued', sid: 's', tuid: 'w', type: 'ux' },
  ];
  assert.deepEqual(lib.queueState('ux', ev, now).waiting.map((q) => q.tuid), ['w']);
  assert.deepEqual(lib.buildState(ev, now, R).tasks.map((t) => [t.id, t.status]), [['q:w', 'queued']]);
});

test('buildState takes liveness and max wait as injected inputs', () => {
  const now = 1e12;
  const ev = [
    { ts: now - 120e3, ev: 'queued', sid: 's', tuid: 'w', type: 'ux', cpid: 42 },
    { ts: now - 100e3, ev: 'lead_start', sid: 'other', cpid: 42 },
  ];
  const run = (opts) => lib.buildState(ev, now, R, opts).tasks.find((t) => t.id === 'q:w');
  assert.equal(run({ alive: () => true, maxWaitMs: 1800e3 }).status, 'queued');
  assert.deepEqual([run({ alive: () => true, maxWaitMs: 30e3 })].map((t) => [t.status, t.end]), [['interrupted', now - 120e3 + 90e3]]);
  // died: end = the newest event its Claude Code process (cpid 42) wrote
  assert.deepEqual([run({ alive: (p) => p !== 42, maxWaitMs: 1800e3 })].map((t) => [t.status, t.end]), [['interrupted', now - 100e3]]);
});

test('buildState: an agent resumed via SendMessage (same agent id) stays one task', () => {
  const T = 1_800_000_000_000;
  const ev = [
    { ts: T, ev: 'agent_start', sid: 's', aid: 'a1', type: 'coder' },
    { ts: T + 60e3, ev: 'agent_start', sid: 's', aid: 'a1', type: 'coder' },
    { ts: T + 120e3, ev: 'agent_stop', sid: 's', aid: 'a1', type: 'coder', last: 'done' },
  ];
  const s = lib.buildState(ev, T + 180e3, R);
  const workers = s.tasks.filter((t) => t.id === 'a1');
  assert.strictEqual(workers.length, 1);
  assert.notStrictEqual(workers[0].status, 'running');
});

test('buildState: an agent resumed after it stopped is the same row; its cost is the latest cumulative cost', () => {
  const T = 1_800_000_000_000;
  const ev = [
    { ts: T, ev: 'agent_start', sid: 's', aid: 'b1', type: 'coder' },
    { ts: T + 10e3, ev: 'agent_stop', sid: 's', aid: 'b1', type: 'coder', last: 'done', cost: 40 },
    { ts: T + 20e3, ev: 'agent_start', sid: 's', aid: 'b1', type: 'coder' },
    { ts: T + 30e3, ev: 'agent_stop', sid: 's', aid: 'b1', type: 'coder', last: 'done', cost: 42 },
  ];
  const rows = lib.buildState(ev, T + 60e3, R).tasks.filter((t) => t.id === 'b1');
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].cost, 42);
});

test('buildState: another host\'s tasks end by its proc_gone, never by a local pid check', () => {
  const dead = deadPid();
  const now = Date.now();
  const ev = [
    { ts: now - 9000, ev: 'agent_start', sid: 'f', aid: 'far', type: 'coder', host: 'vm-b', cpid: dead },
    { ts: now - 8000, ev: 'agent_start', sid: 'g', aid: 'gone', type: 'tester', host: 'vm-b', cpid: 4242 },
    { ts: now - 7000, ev: 'queued', sid: 'g', tuid: 'w', type: 'ux', host: 'vm-b', cpid: 4243, pid: 4244 },
    { ts: now - 6000, ev: 'proc_gone', host: 'vm-b', pids: [4242, 4244] },
    { ts: now - 5000, ev: 'proc_gone', host: 'vm-c', pids: [dead] }, // same pid on another host: not this one
    { ts: now - 4000, ev: 'agent_start', sid: 'l', aid: 'local', type: 'reviewer', cpid: dead }, // this host: checked here
  ];
  const s = lib.buildState(ev, now, R);
  const st = Object.fromEntries(s.tasks.map((t) => [t.id, [t.status, t.end]]));
  assert.deepEqual(st, { far: ['running', null], gone: ['interrupted', now - 6000], 'q:w': ['interrupted', now - 6000],
    local: ['interrupted', now - 4000] });
  assert.equal(s.agents.find((a) => a.name === 'Coder 1').status, 'busy');
});

test('allEvents: merges a fresh copy of other machines\' events (deduped, in ts order); stale or missing: local only', () => {
  fs.rmSync(lib.REMOTE_EVENTS, { force: true });
  const now = Date.now();
  const local = [{ ts: now - 3000, ev: 'lead_start', sid: 'a' }, { ts: now - 1000, ev: 'lead_stop', sid: 'a' }];
  fs.writeFileSync(lib.EVENTS, local.map((e) => JSON.stringify(e) + '\n').join(''));
  assert.deepEqual(lib.allEvents(now), lib.readEvents());
  const far = { ts: now - 2000, ev: 'agent_start', sid: 'b', aid: 'x', type: 'coder', host: 'vm-b' };
  fs.writeFileSync(lib.REMOTE_EVENTS, `${JSON.stringify(far)}\n${JSON.stringify(far)}\n`);
  assert.deepEqual(lib.allEvents(now).map((e) => e.ts), [now - 3000, now - 2000, now - 1000]);
  const old = new Date(now - 10 * 60e3);
  fs.utimesSync(lib.REMOTE_EVENTS, old, old);
  assert.deepEqual(lib.allEvents(now), lib.readEvents());
  fs.rmSync(lib.REMOTE_EVENTS); fs.rmSync(lib.EVENTS);
});

test('buildState: a denied dispatch is never paired with a later agent_start', () => {
  const ev = [
    { ts: 1, ev: 'dispatch', sid: 's1', tuid: 'td', type: 'coder', desc: 'denied call' },
    { ts: 2, ev: 'denied', sid: 's1', tuid: 'td', type: 'coder' },
    { ts: 3, ev: 'dispatch', sid: 's1', tuid: 'tr', type: 'coder', desc: 'real call' },
    { ts: 4, ev: 'agent_start', sid: 's1', aid: 'a1', type: 'coder' },
  ];
  const s = lib.buildState(ev, 10, R, { alive: () => true, maxWaitMs: 1000 });
  assert.deepEqual(s.tasks.map((t) => t.desc), ['real call']);
});

test('buildState: the Lead row shows the model of the given session only (none without a session)', () => {
  const ev = [
    { ts: 1, ev: 'lead_start', sid: 'mine', prompt: 'a' },
    { ts: 2, ev: 'lead_stop', sid: 'mine', model: 'claude-opus-5-5' },
    { ts: 3, ev: 'lead_start', sid: 'other', prompt: 'b', host: 'far' },
    { ts: 4, ev: 'lead_stop', sid: 'other', model: 'claude-sonnet-5-5', host: 'far' },
  ];
  const lead = (opts) => lib.buildState(ev, 10, R, { alive: () => true, maxWaitMs: 1000, ...opts }).agents.find((a) => a.name === 'Lead');
  assert.equal(lead({ sid: 'mine' }).model, 'claude-opus-5-5');
  assert.equal(lead({}).model, null);
});

test('buildState: a running agent whose transcript is silent for stuckMs is marked stuck (display only)', () => {
  const now = 10_000_000;
  const ev = [
    { ts: now - 5e6, ev: 'agent_start', sid: 's', aid: 'old', type: 'tester', cpid: process.pid, tp: '/t/old.jsonl' },
    { ts: now - 5e6, ev: 'agent_start', sid: 's', aid: 'fresh', type: 'tester', cpid: process.pid, tp: '/t/fresh.jsonl' },
    { ts: now - 5e6, ev: 'agent_start', sid: 's', aid: 'nofile', type: 'tester', cpid: process.pid, tp: '/t/none.jsonl' },
    { ts: now - 5e6, ev: 'agent_start', sid: 's', aid: 'notp', type: 'tester', cpid: process.pid },
    { ts: now - 5e6, ev: 'agent_start', sid: 's', aid: 'done', type: 'tester', cpid: process.pid, tp: '/t/old.jsonl' },
    { ts: now - 1e6, ev: 'agent_stop', sid: 's', aid: 'done', type: 'tester', last: 'Status: completed' },
  ];
  const mt = { '/t/old.jsonl': now - 3000e3, '/t/fresh.jsonl': now - 60e3 };
  const s = lib.buildState(ev, now, R, { mtime: (p) => mt[p] ?? null, stuckMs: 2700e3 });
  const by = Object.fromEntries(s.tasks.map((t) => [t.id, [t.status, t.stuck ?? false, t.silentMs ?? null]]));
  assert.deepEqual(by, { old: ['running', true, 3000e3], fresh: ['running', false, 60e3], nofile: ['running', false, null],
    notp: ['running', false, null], done: ['completed', false, null] });
  assert.equal(s.agents.find((a) => a.name === 'Tester').active, 4, 'a stuck agent still counts as running');
});

test('rotateEvents: only past the limit; readEvents continues into the rotated log, newest bytes first', () => {
  const line = (ts) => JSON.stringify({ ts, ev: 'lead_start', sid: 'r' }) + '\n';
  fs.rmSync(lib.ROTATED_EVENTS, { force: true });
  fs.writeFileSync(lib.EVENTS, line(1) + line(2) + line(3));
  assert.equal(lib.rotateEvents(1e6), false);
  assert.equal(lib.rotateEvents(10), true);
  assert.ok(!fs.existsSync(lib.EVENTS));
  assert.equal(lib.rotateEvents(10), false); // nothing to rotate: the rotated log stays
  lib.append({ ev: 'lead_stop', sid: 'r', ts: 4 }, false);
  assert.deepEqual(lib.readEvents().map((e) => e.ts), [1, 2, 3, 4]);
  // a tail of the current log plus about one more line of the rotated one (its cut first line dropped)
  const cur = fs.statSync(lib.EVENTS).size;
  assert.deepEqual(lib.readEvents(cur + line(3).length + 2).map((e) => e.ts), [3, 4]);
  assert.deepEqual(lib.readEvents(cur).map((e) => e.ts), [4]);
  // another file never reads the rotated log
  assert.deepEqual(lib.readEvents(Infinity, lib.REMOTE_EVENTS), []);
  fs.rmSync(lib.EVENTS); fs.rmSync(lib.ROTATED_EVENTS);
});

test('buildState: a second dispatch of an already-dispatched queued call drops no other task', () => {
  const ev = [
    { ts: 1, ev: 'lead_start', sid: 's' },
    { ts: 2, ev: 'queued', sid: 's', type: 'coder', tuid: 'w' },
    { ts: 3, ev: 'dispatch', sid: 's', type: 'coder', tuid: 'w', desc: 'job' },
    { ts: 4, ev: 'dispatch', sid: 's', type: 'coder', tuid: 'w', desc: 'job' },
  ];
  const s = lib.buildState(ev, 10, R, { alive: () => true, maxWaitMs: 1000 });
  assert.deepEqual(s.tasks.map((t) => t.id), ['s:1']);
});
