'use strict';
// queue-core.js: the queue logic shared by the local hook and the Cloudflare queue (queue-server/worker.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SWARM_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-core-')); // before require: no roster.json
delete process.env.SWARM_QUEUE_MAX_WAIT_S;
const lib = require('../lib');
const core = require('../queue-core');

test('parity: lib.queueState is queue-core with local liveness, for every role of the shared fixture', () => {
  const events = lib.parseEvents(fs.readFileSync(path.join(__dirname, 'fixtures', 'parity.jsonl'), 'utf8'));
  const now = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'parity.expected.json'), 'utf8')).now;
  for (const r of lib.DEFAULT_ROSTER) {
    const local = lib.queueState(r.type, events, now);
    const shared = core.queueState(r.type, events, now, { cap: core.capacityOf(r.type, lib.DEFAULT_ROSTER), alive: lib.pidAlive, maxWaitMs: lib.maxWaitMs() });
    assert.deepEqual(local, shared, r.type);
  }
});

test('parity: the Worker imports this very module', async () => {
  const worker = await import('../../queue-server/worker.js');
  assert.equal(worker.core, core);
});

const ev = { sid: 's1', tuid: 't1', type: 'claude-swarm:tester' };
const opts = (o = {}) => ({ cap: 1, maxWaitMs: 1000, ...o });

test('admitStep: go when a slot is free, wait when busy, deny past maxWaitMs since t0', () => {
  assert.deepEqual(core.admitStep(ev, [], 100, opts()), { action: 'go', busy: 0, ahead: 0 });
  const busy = [{ ts: 50, ev: 'agent_start', sid: 'o', aid: 'a', type: 'tester' }];
  assert.deepEqual(core.admitStep(ev, busy, 100, opts()), { action: 'wait', busy: 1, ahead: 0 });
  assert.equal(core.admitStep(ev, busy, 1200, opts({ queuedTs: 100, t0: 100 })).action, 'deny');
  assert.equal(core.admitStep(ev, busy, 1200, opts({ queuedTs: 100 })).action, 'deny', 't0 defaults to queuedTs');
  assert.equal(core.admitStep(ev, busy, 200, opts({ alive: (pid) => pid !== 7 })).action, 'wait');
  const deadProc = [{ ...busy[0], cpid: 7 }];
  assert.equal(core.admitStep(ev, deadProc, 200, opts({ alive: (pid) => pid !== 7 })).action, 'go', 'alive(pid) frees slots');
});

test('admitStep: FIFO (older waiters first), cancelled by a newer turn of the same session', () => {
  const evs = [
    { ts: 10, ev: 'queued', sid: 'o', tuid: 'older', type: 'tester' },
    { ts: 20, ev: 'queued', sid: 's1', tuid: 't1', type: 'tester' },
  ];
  assert.deepEqual(core.admitStep(ev, evs, 30, opts({ queuedTs: 20 })), { action: 'wait', busy: 0, ahead: 1 });
  assert.equal(core.admitStep({ ...ev, tuid: 'older', sid: 'o' }, evs, 30, opts({ queuedTs: 10 })).action, 'go');
  evs.push({ ts: 25, ev: 'lead_start', sid: 's1' });
  assert.equal(core.admitStep(ev, evs, 30, opts({ queuedTs: 20 })).action, 'cancelled');
});

test('queueState: staleMs may depend on the event (shorter limit for other machines)', () => {
  const evs = [{ ts: 0, ev: 'agent_start', sid: 'o', aid: 'a', type: 'tester', host: 'B' }];
  assert.equal(core.queueState('tester', evs, 3e3, { cap: 1, maxWaitMs: 1 }).busy, 1);
  assert.equal(core.queueState('tester', evs, 3e3, { cap: 1, maxWaitMs: 1, staleMs: (e) => (e.host === 'A' ? 1e4 : 2e3) }).busy, 0);
  assert.match(core.denyMessage(2, 'x:coder-lite', 125e3), /^Swarm queue: all 2 coder-lite agents are busy; waited 2 min\./);
});

test('queueState: a dispatch the permission check denied (PermissionDenied) frees its reservation at once', () => {
  const evs = [{ ts: 0, ev: 'dispatch', sid: 's1', tuid: 'td', type: 'coder' }];
  assert.equal(core.queueState('coder', evs, 10, { cap: 1, maxWaitMs: 1 }).busy, 1);
  evs.push({ ts: 5, ev: 'denied', sid: 's1', tuid: 'td', type: 'coder' });
  assert.equal(core.queueState('coder', evs, 10, { cap: 1, maxWaitMs: 1 }).busy, 0);
});

test('queueState: an agent resumed after its stop counts again, without taking another call\'s reservation', () => {
  const evs = [
    { ts: 0, ev: 'dispatch', sid: 's1', tuid: 't1', type: 'coder' },
    { ts: 1, ev: 'agent_start', sid: 's1', aid: 'a1', type: 'coder' },
    { ts: 2, ev: 'agent_stop', sid: 's1', aid: 'a1', type: 'coder' }, // its background shell still runs
    { ts: 3, ev: 'dispatch', sid: 's1', tuid: 't2', type: 'coder' }, // slot granted to a new call
    { ts: 4, ev: 'agent_start', sid: 's1', aid: 'a1', type: 'coder' }, // a1 wakes up by itself: no dispatch
  ];
  assert.equal(core.queueState('coder', evs, 10, { cap: 1, maxWaitMs: 1 }).busy, 2);
  evs.push({ ts: 5, ev: 'agent_start', sid: 's1', aid: 'a2', type: 'coder' });
  assert.equal(core.queueState('coder', evs, 10, { cap: 1, maxWaitMs: 1 }).busy, 2);
});
