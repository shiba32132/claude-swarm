'use strict';
// queue-server/worker.js: auth, admit go/wait/deny over the shared log, proc_gone, staleness, storage.
const test = require('node:test');
const assert = require('node:assert');

const load = () => import('../../queue-server/worker.js');
const TOKEN = 'test-token-123';

// In-memory store with the Durable Object's storage interface.
function memStore() {
  const rows = [];
  return {
    rows,
    add: (evs) => { for (const e of evs) rows.push({ ...e, _id: (rows.seq = (rows.seq || 0) + 1) }); },
    since: (ts) => rows.filter((e) => e.ts >= ts).sort((a, b) => a.ts - b.ts).map(({ _id, ...e }) => e),
    after: (id, from, limit) => {
      const evs = rows.filter((e) => e._id > id && e.ts >= from).slice(0, limit);
      return { events: evs.map(({ _id, ...e }) => e), cursor: evs.length ? evs[evs.length - 1]._id : (rows.length ? Math.min(id, Math.max(...rows.map((e) => e._id))) : id) };
    },
    prune: (before) => { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].ts < before) rows.splice(i, 1); },
  };
}
async function setup(env = {}) {
  const w = await load();
  const clock = { t: 1e12 };
  const store = memStore();
  const queue = new w.Queue(store, env, () => clock.t);
  const ns = { idFromName: (n) => n, get: () => queue };
  const fullEnv = { SWARM_QUEUE_TOKEN: TOKEN, SWARM_QUEUE: ns, ...env };
  const call = async (method, p, body, token = TOKEN) => {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const r = await w.default.fetch(new Request(`https://q.example${p}`, { method, headers, body: body && JSON.stringify(body) }), fullEnv);
    return { status: r.status, body: await r.json() };
  };
  return { w, clock, store, queue, call, env: fullEnv };
}
const call1 = (over = {}) => ({ sid: 's1', tuid: 't1', type: 'claude-swarm:coder', desc: 'd', brief: 'b', host: 'A', cap: 1, pid: 4242, cpid: 11, ...over });

test('auth: missing, wrong or unconfigured token -> 401; constant-time compare', async () => {
  const { call, w, env } = await setup();
  assert.equal((await call('POST', '/admit', { ev: call1() }, null)).status, 401);
  assert.equal((await call('POST', '/admit', { ev: call1() }, 'wrong')).status, 401);
  assert.equal((await call('POST', '/admit', { ev: call1() }, TOKEN + 'x')).status, 401);
  assert.equal((await call('POST', '/admit', { ev: call1() })).status, 200);
  const noSecret = await w.default.fetch(new Request('https://q.example/events', { headers: { authorization: 'Bearer ' } }), { ...env, SWARM_QUEUE_TOKEN: '' });
  assert.equal(noSecret.status, 401);
  assert.equal(w.safeEqual('abc', 'abc'), true);
  assert.equal(w.safeEqual('abd', 'abc'), false);
  assert.equal(w.safeEqual('', 'abc'), false);
  assert.equal(w.safeEqual('abcd', 'abc'), false);
});

test('admit: go writes dispatch; busy -> wait (queued once); freed -> go; deny after maxWaitMs', async () => {
  const { call, store, clock } = await setup();
  let r = await call('POST', '/admit', { ev: call1() });
  assert.equal(r.body.go, true);
  const d = store.rows.filter((e) => e.ev === 'dispatch');
  assert.equal(d.length, 1); assert.equal(d[0].type, 'coder'); assert.equal(d[0].brief, 'b'); assert.equal(d[0].host, 'A');

  r = await call('POST', '/admit', { ev: call1({ sid: 's2', tuid: 't2', host: 'B' }) });
  assert.deepEqual({ ...r.body, open: undefined }, { wait: true, busy: 1, cap: 1, ahead: 0, open: undefined });
  clock.t += 1000;
  await call('POST', '/admit', { ev: call1({ sid: 's2', tuid: 't2', host: 'B' }) });
  const q = store.rows.filter((e) => e.ev === 'queued');
  assert.equal(q.length, 1, 'queued is written once'); assert.equal(q[0].brief, undefined); assert.equal(q[0].pid, 4242);

  clock.t += 60e3; // the reservation of t1 expired (never started): free
  r = await call('POST', '/admit', { ev: call1({ sid: 's2', tuid: 't2', host: 'B' }) });
  assert.equal(r.body.go, true);

  // a busy role past maxWaitMs: deny + queue_timeout
  await call('POST', '/events', { events: [{ ev: 'agent_start', sid: 's2', aid: 'a2', type: 'coder', host: 'B' }] });
  r = await call('POST', '/admit', { ev: call1({ sid: 's3', tuid: 't3' }), maxWaitMs: 1000 });
  assert.equal(r.body.wait, true);
  clock.t += 1500;
  r = await call('POST', '/admit', { ev: call1({ sid: 's3', tuid: 't3' }), maxWaitMs: 1000 });
  assert.match(r.body.deny, /^Swarm queue: all 1 coder agents are busy/);
  assert.equal(r.body.waitedMs, 1500);
  assert.equal(store.rows.filter((e) => e.ev === 'queue_timeout' && e.tuid === 't3').length, 1);
});

test('admit: types outside the roster (cap 0) always go; FIFO across hosts; Esc cancels', async () => {
  const { call, store, clock } = await setup();
  assert.equal((await call('POST', '/admit', { ev: call1({ cap: 0, type: 'Explore' }) })).body.go, true);
  await call('POST', '/events', { events: [{ ev: 'agent_start', sid: 'x', aid: 'busy', type: 'coder', host: 'C' }] });
  await call('POST', '/admit', { ev: call1({ sid: 'old', tuid: 'old', host: 'B' }) });
  clock.t += 10;
  await call('POST', '/admit', { ev: call1({ sid: 'new', tuid: 'new', host: 'A' }) });
  await call('POST', '/events', { events: [{ ev: 'agent_stop', sid: 'x', aid: 'busy', type: 'coder', host: 'C' }] });
  clock.t += 10;
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'new', tuid: 'new', host: 'A' }) })).body.ahead, 1, 'the older waiter goes first');
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'old', tuid: 'old', host: 'B' }) })).body.go, true);
  await call('POST', '/events', { events: [{ ev: 'lead_start', sid: 'new', host: 'A' }] });
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'new', tuid: 'new', host: 'A' }) })).body.cancelled, true);
  assert.equal(store.rows.filter((e) => e.ev === 'dispatch' && e.tuid === 'new').length, 0);
});

test('proc_gone: the caller sees its own open pids; reporting one dead frees its slot (other hosts untouched)', async () => {
  const { call, clock } = await setup();
  await call('POST', '/events', { events: [
    { ev: 'agent_start', sid: 'a', aid: 'ag', type: 'coder', host: 'A', cpid: 77 },
    { ev: 'agent_start', sid: 'b', aid: 'bg', type: 'tester', host: 'B', cpid: 77 },
  ] });
  let r = await call('POST', '/admit', { ev: call1({ cpid: 5 }) });
  assert.equal(r.body.wait, true);
  assert.deepEqual(r.body.open, [77], 'pids of host A only');
  clock.t += 1;
  r = await call('POST', '/admit', { ev: call1({ cpid: 5 }) });
  assert.deepEqual(r.body.open.sort(), [5, 77, 4242].sort(), 'now also its own cpid and waiting hook pid');
  r = await call('POST', '/events', { events: [{ ev: 'proc_gone', host: 'A', pids: [77] }] });
  assert.ok(!r.body.open.includes(77));
  clock.t += 1;
  assert.equal((await call('POST', '/admit', { ev: call1({ cpid: 5 }) })).body.go, true);
  r = await call('POST', '/admit', { ev: call1({ tuid: 'tt', type: 'tester', host: 'A' }) });
  assert.equal(r.body.wait, true, 'pid 77 of host B is a different process');
  // a reused pid: an entity created after the proc_gone is alive again
  clock.t += 1;
  await call('POST', '/events', { events: [{ ev: 'agent_start', sid: 'c', aid: 'cg', type: 'ux', host: 'A', cpid: 77 }] });
  assert.equal((await call('POST', '/admit', { ev: call1({ tuid: 'tu', type: 'ux', host: 'A' }) })).body.wait, true);
});

test('staleness: other hosts hold a slot for SWARM_REMOTE_STALE_MS, the caller\'s host for 6 h', async () => {
  const { call, clock } = await setup({ SWARM_REMOTE_STALE_MS: '1000' });
  await call('POST', '/events', { events: [{ ev: 'agent_start', sid: 'b', aid: 'bg', type: 'coder', host: 'B' }] });
  clock.t += 2000;
  assert.equal((await call('POST', '/admit', { ev: call1({ tuid: 't9', host: 'A' }) })).body.go, true, 'other host: stale');
  clock.t += 61e3; // t9's reservation expired
  assert.equal((await call('POST', '/admit', { ev: call1({ host: 'B' }) })).body.wait, true, 'own host: still running');
});

test('events: server time orders events, late ones keep theirs; GET since; bad input -> 400; prune after 7 days', async () => {
  const { call, store, clock } = await setup();
  const t = clock.t;
  await call('POST', '/events', { events: [
    { ts: t + 5e6, ev: 'agent_start', sid: 's', aid: 'a', type: 'x:coder', host: 'A' },
    { ts: t - 5000, ev: 'agent_stop', sid: 's', aid: 'o', type: 'coder', host: 'A', late: true },
    { ts: t + 5000, ev: 'lead_stop', sid: 's', host: 'A', late: true },
    'junk', { no: 'ev' },
  ] });
  assert.deepEqual(store.rows.map((e) => [e.ev, e.ts - t, e.type]), [['agent_start', 0, 'coder'], ['agent_stop', -5000, 'coder'], ['lead_stop', 0, undefined]]);
  const got = await call('GET', `/events?since=${t - 1}`);
  assert.deepEqual(got.body.events.map((e) => e.ev), ['agent_start', 'lead_stop']);
  assert.equal((await call('POST', '/events', { events: 'nope' })).status, 400);
  assert.equal((await call('POST', '/admit', { ev: { sid: 1 } })).status, 400);
  assert.equal((await call('POST', '/nope', {})).status, 404);
  clock.t += 8 * 24 * 3600e3;
  await call('POST', '/events', { events: [{ ev: 'lead_start', sid: 'n', host: 'A' }] });
  assert.deepEqual(store.rows.map((e) => e.ev), ['lead_start']);
});

test('events: GET after=<cursor> returns a late event (old ts) that since=<ts> misses; from bounds ts; cursor holds', async () => {
  const { call, clock } = await setup();
  const t = clock.t;
  await call('POST', '/events', { events: [{ ev: 'lead_start', sid: 'a', host: 'A' }] });
  const first = await call('GET', '/events?after=0');
  assert.deepEqual(first.body.events.map((e) => e.sid), ['a']);
  const cur = first.body.cursor;
  clock.t += 60e3;
  await call('POST', '/events', { events: [{ ev: 'lead_start', sid: 'now', host: 'A' }] });
  const sinceTs = (await call('GET', `/events?since=${t - 1}`)).body.events.at(-1).ts;
  // host B comes back online and sends its spool: kept with B's old time, before what A already pulled
  await call('POST', '/events', { events: [{ ts: t + 1000, ev: 'agent_stop', sid: 'late', host: 'B', late: true }] });
  assert.deepEqual((await call('GET', `/events?since=${sinceTs}`)).body.events, [], 'by ts the late event is lost');
  const next = await call('GET', `/events?after=${cur}`);
  assert.deepEqual(next.body.events.map((e) => e.sid), ['now', 'late']);
  assert.deepEqual((await call('GET', `/events?after=${next.body.cursor}`)).body, { events: [], cursor: next.body.cursor });
  assert.deepEqual((await call('GET', `/events?after=0&from=${t + 2000}`)).body.events.map((e) => e.sid), ['now']);
});

let sqlite = null;
try { sqlite = require('node:sqlite'); } catch { /* Node < 22.5: skip */ }
test('sqlStore over SQLite (as in the Durable Object): add, since in ts order, after in arrival order, prune', { skip: !sqlite }, async () => {
  const { sqlStore } = await load();
  const db = new sqlite.DatabaseSync(':memory:');
  const sql = { exec: (q, ...args) => { const st = db.prepare(q); return /^\s*SELECT/i.test(q) ? { toArray: () => st.all(...args) } : (st.run(...args), { toArray: () => [] }); } };
  const s = sqlStore(sql);
  sqlStore(sql); // idempotent schema
  s.add([{ ts: 30, ev: 'c' }, { ts: 10, ev: 'a' }, { ts: 20, ev: 'b' }]);
  assert.deepEqual(s.since(15).map((e) => e.ev), ['b', 'c']);
  assert.deepEqual(s.after(0, 15, 10), { events: [{ ts: 30, ev: 'c' }, { ts: 20, ev: 'b' }], cursor: 3 });
  assert.deepEqual(s.after(1, 0, 1), { events: [{ ts: 10, ev: 'a' }], cursor: 2 });
  assert.deepEqual(s.after(0, 25, 10), { events: [{ ts: 30, ev: 'c' }], cursor: 1 });
  assert.deepEqual(s.after(0, 99, 10), { events: [], cursor: 3 }, 'nothing in the window: the cursor skips to the last id');
  s.prune(25);
  assert.deepEqual(s.since(0).map((e) => e.ev), ['c']);
  assert.deepEqual(s.after(9, 0, 10).cursor, 1, 'a cursor past the last id comes back lower (store reset)');
  s.prune(99);
  assert.deepEqual(s.after(3, 0, 10), { events: [], cursor: 3 }, 'an empty table keeps the cursor');
});

test('events: a batch over 500 events is refused whole (413), never cut', async () => {
  const { call, store } = await setup();
  const events = Array.from({ length: 501 }, (_, i) => ({ ev: 'lead_start', sid: `s${i}`, host: 'A' }));
  assert.equal((await call('POST', '/events', { events })).status, 413);
  assert.equal(store.rows.length, 0);
  assert.equal((await call('POST', '/events', { events: events.slice(0, 500) })).status, 200);
  assert.equal(store.rows.length, 500);
});

test('heartbeat: a waiter that stopped polling for SWARM_WAITER_TTL_MS loses its place', async () => {
  const { call, clock } = await setup({ SWARM_WAITER_TTL_MS: '30000' });
  await call('POST', '/events', { events: [{ ev: 'agent_start', sid: 'x', aid: 'busy', type: 'coder', host: 'C' }] });
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'gone', tuid: 'gone', host: 'B' }) })).body.wait, true);
  clock.t += 10;
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'n', tuid: 'n', host: 'A' }) })).body.wait, true);
  await call('POST', '/events', { events: [{ ev: 'agent_stop', sid: 'x', aid: 'busy', type: 'coder', host: 'C' }] });
  clock.t += 20e3; // `gone` was seen 20 s ago: still ahead
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'n', tuid: 'n', host: 'A' }) })).body.ahead, 1);
  clock.t += 11e3; // 31 s without a poll from `gone`
  assert.equal((await call('POST', '/admit', { ev: call1({ sid: 'n', tuid: 'n', host: 'A' }) })).body.go, true);
});
