#!/usr/bin/env node
// Self-update, started detached by hook.js on SessionStart. At most once per 15 min: `git pull --ff-only` the
// checkout install.js was run from (swarm/source.json) and, if HEAD moved, re-run install.js with the same flags.
// One log line per attempt in swarm/update.log. Never prompts, never fails: errors are logged, exit 0.
// Off with SWARM_AUTO_UPDATE=0. Takes effect in sessions started after the update.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { HOME, readJson } = require('./lib');

const SOURCE = path.join(HOME, 'source.json');
const STAMP = path.join(HOME, 'update.stamp');
const LOCK = path.join(HOME, 'update.lock');
const LOG = path.join(HOME, 'update.log');
const EVERY_MS = 15 * 60e3;
const STALE_LOCK_MS = 10 * 60e3;

const age = (p) => { try { return Date.now() - fs.statSync(p).mtimeMs; } catch { return Infinity; } };

function log(msg) {
  try {
    let lines = [];
    try { lines = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean); } catch { /* new log */ }
    lines.push(`${new Date().toISOString()} ${msg}`);
    fs.writeFileSync(LOG, lines.slice(-200).join('\n') + '\n');
  } catch { /* ignore */ }
}

function git(dir, ...args) {
  const r = spawnSync('git', ['-c', 'credential.helper=', '-C', dir, ...args], {
    encoding: 'utf8', timeout: 60e3, windowsHide: true, shell: false,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
  });
  if (r.error) throw new Error(r.error.code === 'ENOENT' ? 'git not found' : `git ${args[0]}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${(r.stderr || '').trim().split('\n').pop() || `exit ${r.status}`}`);
  return r.stdout.trim();
}

function update(src) {
  const dir = src.dir;
  const before = git(dir, 'rev-parse', 'HEAD');
  git(dir, 'pull', '--ff-only', '--quiet');
  const after = git(dir, 'rev-parse', 'HEAD');
  if (after === before) return `up to date (${after.slice(0, 7)})`;
  const env = { ...process.env };
  delete env.SWARM_SKIP_PLUGIN;
  Object.assign(env, src.env || {});
  const r = spawnSync(process.execPath, [path.join(dir, 'install.js'), ...(src.flags || [])], {
    cwd: dir, env, stdio: 'ignore', windowsHide: true, timeout: 5 * 60e3,
  });
  const how = r.error ? r.error.message : `exit ${r.status}`;
  return `updated ${before.slice(0, 7)} -> ${after.slice(0, 7)}; install.js ${how}`;
}

function main() {
  if (process.env.SWARM_AUTO_UPDATE === '0' || age(STAMP) < EVERY_MS) return;
  const src = readJson(SOURCE, null);
  if (!src || !src.dir) return;
  try { fs.mkdirSync(LOCK); } catch (e) {
    if (e.code !== 'EEXIST' || age(LOCK) < STALE_LOCK_MS) return; // another session is updating
    try { fs.rmSync(LOCK, { recursive: true, force: true }); fs.mkdirSync(LOCK); } catch { return; }
  }
  try {
    if (age(STAMP) < EVERY_MS) return; // someone finished while we took the lock
    fs.writeFileSync(STAMP, ''); // stamp failures too: retry in 15 min, not every session
    log(update(src));
  } catch (e) {
    log(`error: ${e.message}`);
  } finally {
    try { fs.rmSync(LOCK, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

try { main(); } catch { /* never fail */ }
process.exit(0);
