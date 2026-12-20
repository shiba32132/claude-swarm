'use strict';
// Self-update: install.js records its checkout, update.js pulls it at most every 15 min and re-runs install.js,
// hook.js SessionStart starts it in the background without delay or output.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..', '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-up-'));
const git = (dir, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'init.defaultBranch=main', '-C', dir, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};

// A machine: temp home, a bare origin with this repo's files, a clone of it installed with install.js.
function machine() {
  const root = tmp();
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const env = { ...process.env, HOME: home, USERPROFILE: home, SWARM_SKIP_PLUGIN: '1' };
  delete env.SWARM_HOME; delete env.SWARM_AUTO_UPDATE;
  const work = path.join(root, 'work');
  fs.mkdirSync(work);
  for (const f of ['install.js', 'swarm-conventions.md', 'agents', 'skills', 'dashboard', 'plugins', '.claude-plugin']) {
    fs.cpSync(path.join(REPO, f), path.join(work, f), { recursive: true });
  }
  git(work, 'init', '-q');
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'v1');
  const origin = path.join(root, 'origin.git');
  git(root, 'clone', '-q', '--bare', work, origin);
  git(work, 'remote', 'add', 'origin', origin);
  const source = path.join(root, 'source');
  git(root, 'clone', '-q', origin, source);
  const r = spawnSync(process.execPath, [path.join(source, 'install.js'), '--no-lead-reminder'], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const swarm = path.join(home, '.claude', 'swarm');
  const push = () => {
    fs.writeFileSync(path.join(work, 'agents', 'zz-new.md'), '# new agent\n');
    git(work, 'add', '-A');
    git(work, 'commit', '-qm', 'v2');
    git(work, 'push', '-q', 'origin', 'HEAD:' + git(source, 'rev-parse', '--abbrev-ref', 'HEAD'));
  };
  const update = (extra = {}) => spawnSync(process.execPath, [path.join(swarm, 'app', 'update.js')], { env: { ...env, ...extra }, encoding: 'utf8', timeout: 30e3 });
  const installed = () => fs.existsSync(path.join(home, '.claude', 'agents', 'zz-new.md'));
  const head = () => git(source, 'rev-parse', 'HEAD');
  const log = () => { try { return fs.readFileSync(path.join(swarm, 'update.log'), 'utf8'); } catch { return ''; } };
  return { home, env, swarm, source, push, update, installed, head, log };
}

test('install.js records its checkout and flags (not for --project)', () => {
  const m = machine();
  const src = JSON.parse(fs.readFileSync(path.join(m.swarm, 'source.json'), 'utf8'));
  assert.equal(src.dir, fs.realpathSync(m.source)); // install.js's __dirname is the real path (macOS: /private/var)
  assert.deepEqual(src.flags, ['--no-lead-reminder']);
  assert.deepEqual(src.env, { SWARM_SKIP_PLUGIN: '1' });

  const home = tmp();
  const proj = tmp();
  const r = spawnSync(process.execPath, [path.join(REPO, 'install.js'), '--project', proj],
    { env: { ...process.env, HOME: home, USERPROFILE: home, SWARM_SKIP_PLUGIN: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!fs.existsSync(path.join(home, '.claude', 'swarm', 'source.json')));
});

test('update: pulls and re-runs install when origin moved; a second run within 15 min does nothing', () => {
  const m = machine();
  const v1 = m.head();
  m.push();
  const r = m.update();
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.notEqual(m.head(), v1, 'pulled');
  assert.ok(m.installed(), 'install.js re-ran');
  assert.match(m.log(), /updated .* install\.js exit 0/);
  assert.ok(!fs.existsSync(path.join(m.swarm, 'update.lock')), 'lock released');

  // within 15 min: nothing, even with a newer origin
  fs.rmSync(path.join(m.home, '.claude', 'agents', 'zz-new.md'));
  const lines = m.log();
  m.update();
  assert.equal(m.log(), lines);
  assert.ok(!m.installed());
});

test('update: does nothing when another session holds the lock, when disabled, or without source.json', () => {
  const m = machine();
  const v1 = m.head();
  m.push();

  fs.mkdirSync(path.join(m.swarm, 'update.lock'));
  m.update();
  assert.equal(m.head(), v1, 'lock held');
  fs.rmSync(path.join(m.swarm, 'update.lock'), { recursive: true });

  m.update({ SWARM_AUTO_UPDATE: '0' });
  assert.equal(m.head(), v1, 'disabled');

  fs.renameSync(path.join(m.swarm, 'source.json'), path.join(m.swarm, 'source.off'));
  m.update();
  assert.equal(m.head(), v1, 'no source.json');
  assert.equal(m.log(), '');
  assert.ok(!m.installed());

  // a stale lock (> 10 min) is taken over
  fs.renameSync(path.join(m.swarm, 'source.off'), path.join(m.swarm, 'source.json'));
  const lock = path.join(m.swarm, 'update.lock');
  fs.mkdirSync(lock);
  const old = new Date(Date.now() - 11 * 60e3);
  fs.utimesSync(lock, old, old);
  m.update();
  assert.notEqual(m.head(), v1, 'stale lock taken over');
});

test('update: errors (source is not a git checkout) are logged, exit 0', () => {
  const m = machine();
  fs.writeFileSync(path.join(m.swarm, 'source.json'), JSON.stringify({ dir: tmp(), flags: [] }));
  const r = m.update();
  assert.equal(r.status, 0);
  assert.match(m.log(), /error: git rev-parse/);
});

test('hook.js SessionStart returns promptly, prints nothing, and updates in the background', async () => {
  const m = machine();
  const v1 = m.head();
  m.push();
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(m.swarm, 'app', 'hook.js')], {
    env: { ...m.env, SWARM_DASH_AUTOSTART: '0' },
    input: JSON.stringify({ hook_event_name: 'SessionStart', session_id: 's1', cwd: '/w' }), encoding: 'utf8',
  });
  assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`);
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  while (!m.installed()) {
    assert.ok(Date.now() - t0 < 20e3, 'background update finished');
    await new Promise((res) => setTimeout(res, 100));
  }
  assert.notEqual(m.head(), v1);
});
