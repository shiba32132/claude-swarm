'use strict';
// hook.js in shared-queue mode against the real Worker logic behind a local HTTP server: admit go/wait/deny,
// event mirroring, proc_gone reaping, fallback to the local queue on timeout/errors, install --queue-*.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const HOOK = path.join(ROOT, 'dashboard', 'hook.js');
const TOKEN = 'remote-test-token-9f8e7d';

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms = 30e3) { // a deadline only: returns as soon as cond holds
  const t0 = Date.now();
  while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await delay(25); }
}
const deadPid = () => spawnSync(process.execPath, ['-e', '0']).pid;
const localEvents = (h) => { try { return fs.readFileSync(path.join(h, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

// The Worker (auth + Queue over an in-memory store) served over HTTP, like workers.dev.
// legacy: a server from before cursors (GET /events?after= is ignored).
async function startQueue({ legacy = false } = {}) {
  const w = await import('../../queue-server/worker.js');
  const rows = [];
  const store = {
    add: (evs) => { for (const e of evs) rows.push({ ...e }); },
    since: (ts) => rows.filter((e) => e.ts >= ts).sort((a, b) => a.ts - b.ts),
    after: (id, from, limit) => {
      const evs = rows.filter((e) => rows.indexOf(e) + 1 > id && e.ts >= from).slice(0, limit);
      return { events: evs, cursor: evs.length ? rows.indexOf(evs[evs.length - 1]) + 1 : (rows.length ? Math.min(id, rows.length) : id) };
    },
    prune: () => {},
  };
  const queue = new w.Queue(store, {});
  const env = { SWARM_QUEUE_TOKEN: TOKEN, SWARM_QUEUE: { idFromName: (n) => n, get: () => queue } };
  const srv = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const headers = {};
    if (req.headers.authorization) headers.authorization = req.headers.authorization;
    const u = new URL(`http://q${req.url}`);
    if (legacy) u.searchParams.delete('after');
    const r = await w.default.fetch(new Request(u, { method: req.method, headers, body: req.method === 'POST' ? body : undefined }), env);
    res.writeHead(r.status, { 'content-type': 'application/json' });
    res.end(await r.text());
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { rows, queue, url: `http://127.0.0.1:${srv.address().port}`, close: () => srv.close() };
}
// A server that accepts connections and never answers.
async function startHung() {
  const socks = [];
  const srv = http.createServer(() => {});
  srv.on('connection', (s) => socks.push(s));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, close: () => { socks.forEach((s) => s.destroy()); srv.close(); } };
}

function home(url, { token = TOKEN, host = 'host-A' } = {}) {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rq-'));
  fs.writeFileSync(path.join(h, 'remote.json'), JSON.stringify({ url, token }));
  fs.writeFileSync(path.join(h, 'host-id'), host);
  return h;
}
// A test that fails while a hook is still queued must not leave it waiting (up to 30 min): its stdio pipes
// would keep this file's process, and `npm test`, alive.
const children = new Set();
test.after(() => children.forEach((c) => c.kill()));
function runHook(h, input, env = {}) {
  const child = spawn(process.execPath, [HOOK], {
    // the longest reply wait lib allows (3 s): a loaded runner can be slow to answer even from this process
    env: { ...process.env, SWARM_HOME: h, SWARM_DASH_AUTOSTART: '0', SWARM_SYNC: '0', SWARM_REMOTE_POLL_MS: '100', SWARM_QUEUE_POLL_MS: '100', SWARM_REMOTE_TIMEOUT_MS: '3000', ...env },
  });
  children.add(child);
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const done = new Promise((resolve) => child.on('exit', (code) => resolve({ code, out })));
  child.stdin.end(JSON.stringify({ session_id: 's1', cwd: '/w', ...input }));
  return { child, done, exited: () => child.exitCode !== null };
}
const agentCall = (tuid, type) => ({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: tuid,
  tool_input: { subagent_type: type, description: `task ${tuid}`, prompt: 'do it' } });

test('remote: free slot -> dispatch on the server (with host) and in the local log; token never logged', async () => {
  const q = await startQueue();
  try {
    const h = home(q.url);
    const { code, out } = await runHook(h, agentCall('t1', 'claude-swarm:coder')).done;
    assert.equal(code, 0); assert.equal(out, '');
    const d = q.rows.filter((e) => e.ev === 'dispatch');
    assert.equal(d.length, 1); assert.equal(d[0].tuid, 't1'); assert.equal(d[0].host, 'host-A'); assert.equal(d[0].brief, 'do it');
    assert.deepEqual(localEvents(h).map((e) => [e.ev, e.tuid]), [['dispatch', 't1']]);
    // other hooks mirror their events
    await runHook(h, { hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'claude-swarm:coder' }).done;
    const s = q.rows.find((e) => e.ev === 'agent_start');
    assert.equal(s.host, 'host-A'); assert.equal(s.type, 'coder'); assert.equal(s.aid, 'a1');
    assert.ok(!fs.readFileSync(path.join(h, 'events.jsonl'), 'utf8').includes(TOKEN));
  } finally { q.close(); }
});

test('remote: busy on another machine -> waits (queued) until that agent stops, then dispatches', async () => {
  const q = await startQueue();
  try {
    q.queue.ingest({ events: [{ ev: 'agent_start', sid: 'other', aid: 'b1', type: 'tester', host: 'host-B', cpid: 1 }] });
    const h = home(q.url);
    const r = runHook(h, agentCall('tw', 'tester'));
    await until(() => q.rows.some((e) => e.ev === 'queued' && e.tuid === 'tw'));
    await delay(300);
    assert.equal(r.exited(), false, 'still waiting');
    assert.equal(localEvents(h).filter((e) => e.ev === 'queued').length, 1, 'local pane sees it queued');
    q.queue.ingest({ events: [{ ev: 'agent_stop', sid: 'other', aid: 'b1', type: 'tester', host: 'host-B' }] });
    const { out } = await r.done;
    assert.equal(out, '');
    assert.deepEqual(q.rows.filter((e) => e.ev === 'dispatch').map((e) => e.tuid), ['tw']);
    assert.deepEqual(localEvents(h).map((e) => e.ev), ['queued', 'dispatch']);
  } finally { q.close(); }
});

test('remote: denies after SWARM_QUEUE_MAX_WAIT_S', async () => {
  const q = await startQueue();
  try {
    q.queue.ingest({ events: [{ ev: 'agent_start', sid: 'other', aid: 'b1', type: 'coder', host: 'host-B' }] });
    const h = home(q.url);
    const { code, out } = await runHook(h, agentCall('td', 'coder'), { SWARM_QUEUE_MAX_WAIT_S: '1' }).done;
    assert.equal(code, 0);
    const o = JSON.parse(out).hookSpecificOutput;
    assert.equal(o.permissionDecision, 'deny');
    assert.match(o.permissionDecisionReason, /^Swarm queue: all 1 coder agents are busy/);
    assert.equal(q.rows.filter((e) => e.ev === 'queue_timeout').length, 1);
    assert.equal(localEvents(h).filter((e) => e.ev === 'queue_timeout').length, 1);
  } finally { q.close(); }
});

test('remote: a dead process of this host is reported (proc_gone) and its slot freed', async () => {
  const q = await startQueue();
  try {
    const dead = deadPid();
    q.queue.ingest({ events: [{ ev: 'agent_start', sid: 'crashed', aid: 'x', type: 'ux', host: 'host-A', cpid: dead }] });
    const h = home(q.url);
    const { out } = await runHook(h, agentCall('tp', 'ux')).done;
    assert.equal(out, '');
    const g = q.rows.find((e) => e.ev === 'proc_gone');
    assert.ok(g && g.pids.includes(dead) && g.host === 'host-A');
    assert.deepEqual(q.rows.filter((e) => e.ev === 'dispatch').map((e) => e.tuid), ['tp']);
  } finally { q.close(); }
});

test('remote: no reply within the timeout -> local queue decides, error logged locally, events kept and sent later', async () => {
  const hung = await startHung();
  const h = home(hung.url);
  const t0 = Date.now();
  try {
    const { code, out } = await runHook(h, agentCall('tf', 'tester'), { SWARM_REMOTE_TIMEOUT_MS: '300' }).done;
    // the hung server never answers: returning at all shows the client timed out; errs[0] below shows it used the 300 ms
    assert.ok(Date.now() - t0 < 30e3, 'never freezes the session');
    assert.equal(code, 0); assert.equal(out, '');
  } finally { hung.close(); }
  const ev = localEvents(h);
  assert.deepEqual(ev.filter((e) => e.ev === 'dispatch').map((e) => e.tuid), ['tf']);
  const errs = ev.filter((e) => e.ev === 'remote_error');
  assert.deepEqual(errs.map((e) => e.op), ['admit', 'events']);
  assert.match(errs[0].error, /no reply within 300 ms/);
  assert.ok(!fs.readFileSync(path.join(h, 'events.jsonl'), 'utf8').includes(TOKEN));
  assert.ok(fs.existsSync(path.join(h, 'remote-spool.jsonl')), 'the local dispatch waits for the server');

  // the queue is back: the next hook sends the spooled dispatch (keeping its time) with its own events
  const q = await startQueue();
  try {
    fs.writeFileSync(path.join(h, 'remote.json'), JSON.stringify({ url: q.url, token: TOKEN }));
    await runHook(h, { hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'tester' }).done;
    assert.deepEqual(q.rows.map((e) => e.ev), ['dispatch', 'agent_start']);
    assert.equal(q.rows[0].late, true); assert.ok(q.rows[0].ts < q.rows[1].ts || q.rows[0].ts === q.rows[1].ts);
    assert.ok(!fs.existsSync(path.join(h, 'remote-spool.jsonl')));
  } finally { q.close(); }
});

test('remote: wrong token (401) -> local queue, which still enforces local capacity', async () => {
  const q = await startQueue();
  try {
    const h = home(q.url, { token: 'wrong' });
    fs.writeFileSync(path.join(h, 'events.jsonl'), JSON.stringify({ ts: Date.now(), ev: 'agent_start', sid: 'o', aid: 'l1', type: 'tester' }) + '\n');
    const { out } = await runHook(h, agentCall('tl', 'tester'), { SWARM_QUEUE_MAX_WAIT_S: '1' }).done;
    assert.match(out, /all 1 tester agents are busy/);
    assert.equal(q.rows.length, 0);
    assert.match(localEvents(h).find((e) => e.ev === 'remote_error').error, /HTTP 401/);
  } finally { q.close(); }
});

test('remote: a big spool goes in chunks under the server limits, without briefs, over several hook calls', async () => {
  const q = await startQueue();
  try {
    const h = home(q.url);
    const now = Date.now();
    const spool = Array.from({ length: 700 }, (_, i) => JSON.stringify({ ts: now - 1000, ev: 'dispatch', sid: 'x', tuid: `d${i}`,
      type: 'Explore', brief: 'b'.repeat(4000), host: 'host-A' }) + '\n').join('');
    fs.writeFileSync(path.join(h, 'remote-spool.jsonl'), spool); // ~2.9 MB: one request would be refused
    await runHook(h, { hook_event_name: 'SubagentStart', agent_id: 'a1', agent_type: 'tester' }).done;
    assert.equal(q.rows.length, 600, 'three chunks of 200 per hook call');
    assert.ok(fs.existsSync(path.join(h, 'remote-spool.jsonl')), 'the rest waits for the next call');
    await runHook(h, { hook_event_name: 'SubagentStop', agent_id: 'a1', agent_type: 'tester' }).done;
    assert.equal(q.rows.filter((e) => e.ev === 'dispatch').length, 700);
    assert.equal(q.rows.filter((e) => e.ev === 'agent_start' || e.ev === 'agent_stop').length, 2);
    assert.ok(q.rows.every((e) => e.brief === undefined));
    assert.ok(!fs.existsSync(path.join(h, 'remote-spool.jsonl')));
    assert.ok(!localEvents(h).some((e) => e.ev === 'remote_error'));
  } finally { q.close(); }
});

test('remote: the queue fails mid-wait -> the local queue continues the same wait (same max wait, no second queued)', async () => {
  const q = await startQueue();
  const h = home(q.url);
  q.queue.ingest({ events: [{ ev: 'agent_start', sid: 'other', aid: 'b1', type: 'coder', host: 'host-B' }] });
  fs.writeFileSync(path.join(h, 'events.jsonl'), JSON.stringify({ ts: Date.now(), ev: 'agent_start', sid: 'o', aid: 'l1', type: 'coder' }) + '\n');
  // 1 s: a request caught by the close ends well before a restarted wait could
  const r = runHook(h, agentCall('tm', 'coder'), { SWARM_QUEUE_MAX_WAIT_S: '2', SWARM_REMOTE_TIMEOUT_MS: '1000' });
  await until(() => q.rows.some((e) => e.ev === 'queued'));
  await delay(800);
  const closed = Date.now();
  q.close();
  const { out } = await r.done;
  assert.match(out, /all 1 coder agents are busy/);
  // a restarted wait would start after the close and deny 2 s after it at the earliest
  const end = localEvents(h).find((e) => e.ev === 'queue_timeout');
  assert.ok(end && end.ts < closed + 2000, `the wait did not restart (denied ${end && end.ts - closed} ms after the close)`);
  assert.equal(localEvents(h).filter((e) => e.ev === 'queued').length, 1);
  assert.equal(localEvents(h).filter((e) => e.ev === 'queue_timeout').length, 1);
});

test('remoteRequest: NO_PROXY forms, Proxy-Authorization from the proxy URL, timeout capped at 3 s', async () => {
  const saved = { ...process.env };
  const lib = require('../lib');
  try {
    // Windows env names are case-insensitive: delete the lowercase forms before setting HTTPS_PROXY.
    for (const k of ['https_proxy', 'no_proxy']) delete process.env[k];
    process.env.HTTPS_PROXY = 'http://127.0.0.1:9';
    process.env.NO_PROXY = '*';
    assert.equal(lib.proxyFor('x.workers.dev'), null);
    for (const np of ['workers.dev', '.workers.dev', '*.workers.dev']) {
      process.env.NO_PROXY = np;
      assert.equal(lib.proxyFor('x.workers.dev'), null, np);
      assert.equal(lib.proxyFor('workers.dev.evil.com'), 'http://127.0.0.1:9', np);
    }
    process.env.NO_PROXY = '';
    let seen = null;
    const px = http.createServer();
    px.on('connect', (req, sock) => { seen = req.headers['proxy-authorization']; sock.end('HTTP/1.1 407 Auth\r\n\r\n'); });
    await new Promise((res) => px.listen(0, '127.0.0.1', res));
    process.env.HTTPS_PROXY = `http://us%40er:p%3Ass@127.0.0.1:${px.address().port}`;
    await assert.rejects(lib.remoteRequest({ url: 'https://q.example', token: '' }, 'GET', '/'), /proxy CONNECT 407/);
    assert.equal(seen, `Basic ${Buffer.from('us@er:p:ss').toString('base64')}`);
    px.close();
    const hung = await startHung();
    process.env.SWARM_REMOTE_TIMEOUT_MS = '60000';
    const t0 = Date.now();
    await assert.rejects(lib.remoteRequest({ url: hung.url, token: '' }, 'GET', '/'), /no reply within 3000 ms/);
    assert.ok(Date.now() - t0 < 4000);
    hung.close();
  } finally { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); }
});

function install(home, ...args) {
  return spawnSync(process.execPath, [path.join(ROOT, 'install.js'), '--no-board', '--no-lead-reminder', '--no-read-guard', ...args],
    { env: { ...process.env, HOME: home, USERPROFILE: home, SWARM_SKIP_PLUGIN: '1' }, encoding: 'utf8' });
}

test('install --queue-url/--queue-token: remote.json (0600), token kept out of source.json and output', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rqi-'));
  const file = path.join(home, '.claude', 'swarm', 'remote.json');
  let r = install(home, '--queue-url', 'https://swarm-queue.example.workers.dev/', '--queue-token', 'sekrit-tok');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { url: 'https://swarm-queue.example.workers.dev', token: 'sekrit-tok' });
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(!r.stdout.includes('sekrit-tok'));
  const src = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'swarm', 'source.json'), 'utf8'));
  assert.deepEqual(src.flags, ['--no-board', '--no-lead-reminder', '--no-read-guard']);
  // a later run (self-update) keeps the queue; a new token alone keeps the url
  assert.equal(install(home).status, 0);
  assert.equal(install(home, '--queue-token', 'tok2').status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { url: 'https://swarm-queue.example.workers.dev', token: 'tok2' });
  // bad input
  assert.equal(install(home, '--queue-url', 'not-a-url').status, 1);
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rqi-'));
  assert.equal(install(fresh, '--queue-token', 'x').status, 1, 'a token without any url');
});

test('install: SWARM_QUEUE_TOKEN from the environment (kept out of shell history); ignored without a queue', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rqi-'));
  const file = path.join(home, '.claude', 'swarm', 'remote.json');
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'install.js'), '--no-board', '--no-lead-reminder', '--no-read-guard', ...args],
    { env: { ...process.env, HOME: home, USERPROFILE: home, SWARM_SKIP_PLUGIN: '1', SWARM_QUEUE_TOKEN: 'env-tok' }, encoding: 'utf8' });
  assert.equal(run().status, 0, 'no queue configured: the env token is ignored');
  assert.ok(!fs.existsSync(file));
  assert.equal(run('--queue-url', 'https://q.example.workers.dev').status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { url: 'https://q.example.workers.dev', token: 'env-tok' });
});

test('board: sync.js copies the other hosts\' events (not its own), so buildState shows every machine', async () => {
  const q = await startQueue();
  const a = home(q.url, { host: 'host-A' }), b = home(q.url, { host: 'host-B' });
  let syncPid = 0;
  try {
    // host B runs a coder; host A only has its own Lead turn, then its hook starts the sync
    await runHook(b, { session_id: 'sb', hook_event_name: 'SubagentStart', agent_id: 'far', agent_type: 'coder' }).done;
    await runHook(a, { session_id: 'sa', hook_event_name: 'UserPromptSubmit', prompt: 'mine' }, { SWARM_SYNC: '1' }).done;
    const copy = path.join(a, 'remote-events.jsonl');
    await until(() => fs.existsSync(path.join(a, 'sync.pid')) && fs.existsSync(copy) && fs.readFileSync(copy, 'utf8').includes('"far"'));
    syncPid = Number(fs.readFileSync(path.join(a, 'sync.pid'), 'utf8'));
    const copied = fs.readFileSync(copy, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.deepEqual(copied.map((e) => [e.host, e.ev]), [['host-B', 'agent_start']]); // A's own lead_start is not copied back
    const r = spawnSync(process.execPath, ['-e', `process.stdout.write(JSON.stringify(require(${JSON.stringify(path.join(ROOT, 'dashboard', 'lib.js'))}).buildState()))`],
      { env: { ...process.env, SWARM_HOME: a }, encoding: 'utf8' });
    const s = JSON.parse(r.stdout);
    assert.deepEqual(s.tasks.map((t) => [t.kind, t.status, t.agent]).sort(), [['lead', 'running', 'Lead'], ['worker', 'running', 'Coder 1']]);
    // a second hook call leaves the running sync alone
    await runHook(a, { session_id: 'sa', hook_event_name: 'Stop' }, { SWARM_SYNC: '1' }).done;
    await delay(300);
    assert.equal(Number(fs.readFileSync(path.join(a, 'sync.pid'), 'utf8')), syncPid);
  } finally {
    if (syncPid) try { process.kill(syncPid); } catch { /* gone */ }
    q.close();
  }
});

test('board: sync.pull pages past this host\'s events and keeps only the others\'', async () => {
  const q = await startQueue();
  try {
    const now = Date.now();
    q.rows.push({ ts: now - 3, ev: 'lead_start', sid: 'x', host: 'me' }, { ts: now - 2, ev: 'lead_start', sid: 'y', host: 'other' },
      { ts: now - 1, ev: 'proc_gone', host: 'me', pids: [1] });
    const sync = require('../sync');
    const r = await sync.pull({ url: q.url, token: TOKEN }, 0, 'me');
    assert.deepEqual(r.events.map((e) => e.sid), ['y']);
    assert.equal(r.since, now - 1);
    await assert.rejects(sync.pull({ url: q.url, token: 'wrong' }, 0, 'me'), /HTTP 401/);
  } finally { q.close(); }
});

test('board: sync.step copies a late event of another host (spool sent with its old ts); an old server still works', async () => {
  for (const legacy of [false, true]) {
    const q = await startQueue({ legacy });
    const h = home(q.url, { host: 'me' });
    const prev = process.env.SWARM_HOME;
    try {
      const now = Date.now();
      q.rows.push({ ts: now - 2000, ev: 'lead_start', sid: 'x', host: 'other' });
      process.env.SWARM_HOME = h;
      delete require.cache[require.resolve('../lib')]; delete require.cache[require.resolve('../sync')];
      const sync = require('../sync');
      const cfg = { url: q.url, token: TOKEN };
      const st = { fresh: true, since: 0, after: null };
      assert.equal(await sync.step(cfg, st), 1);
      assert.equal(st.after, legacy ? null : 1);
      q.rows.push({ ts: now - 5000, ev: 'agent_stop', sid: 'late', host: 'spooled' }); // arrives now, keeps its old ts
      assert.equal(await sync.step(cfg, st), legacy ? 0 : 1, legacy ? 'an old server only filters by ts' : 'the late event is copied');
      if (!legacy) {
        const copied = fs.readFileSync(path.join(h, 'remote-events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).sid);
        assert.deepEqual(copied, ['x', 'late']);
        q.rows.length = 0; q.rows.push({ ts: now, ev: 'lead_start', sid: 'new', host: 'other' }); // store reset: the cursor goes back, the next step pulls afresh
        assert.equal(await sync.step(cfg, st), 0);
        assert.equal(st.fresh, true);
        assert.equal(await sync.step(cfg, st), 1);
        assert.equal(st.after, 1);
      }
    } finally {
      if (prev === undefined) delete process.env.SWARM_HOME; else process.env.SWARM_HOME = prev;
      delete require.cache[require.resolve('../lib')]; delete require.cache[require.resolve('../sync')];
      q.close();
    }
  }
});

test('board: sync waits longer while nothing changes (10 -> 20 -> 40 -> 60 s) and drops back on any change', () => {
  const { nextWait } = require('../sync');
  const waits = [];
  let w = 10e3;
  for (let i = 0; i < 5; i++) waits.push((w = nextWait(w, false, 10e3)));
  assert.deepEqual(waits, [20e3, 40e3, 60e3, 60e3, 60e3]);
  assert.equal(nextWait(60e3, true, 10e3), 10e3);
  assert.equal(nextWait(90e3, false, 90e3), 90e3); // a base above the cap is kept
});
