'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { main, procInfo } = require('../old-session');

// A fake Linux process table: pid -> { ppid, comm, start, cmd }; killed pids disappear (as after a reap).
function linux(table, extra = {}) {
  const procs = { ...table };
  const out = [];
  const kills = [];
  const d = {
    platform: 'linux', ppid: 50, self: 51, run: () => { throw new Error('no run on linux'); },
    read: (f) => {
      const [, pid, kind] = f.match(/^\/proc\/(\d+)\/(stat|cmdline)$/);
      const p = procs[pid];
      if (!p) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      if (kind === 'cmdline') return p.cmd.split(' ').join('\0') + '\0';
      // fields 3..22: state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt utime stime cutime cstime prio nice threads itreal starttime
      return `${pid} (${p.comm}) S ${p.ppid} 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 ${p.start} 100 200`;
    },
    parent: (pid) => { const p = procs[pid]; if (!p) throw new Error('no such pid'); return { ppid: p.ppid, comm: p.comm }; },
    kill: (pid, sig) => { kills.push([pid, sig]); if (!extra.ignoreTerm || sig === 'SIGKILL') delete procs[pid]; },
    sleep: () => {}, log: (s) => out.push(s),
    ...extra,
  };
  return { d, out, kills };
}
const TREE = {
  1: { ppid: 0, comm: 'systemd', start: '1', cmd: '/sbin/init' },
  40: { ppid: 1, comm: 'claude', start: '7000', cmd: '/usr/bin/node /opt/claude-code/cli.js' }, // this session
  50: { ppid: 40, comm: 'bash', start: '7100', cmd: '/bin/bash -c node old-session.js' },
  30: { ppid: 1, comm: 'claude', start: '5000', cmd: '/opt/claude-code/bin/claude Đọc plan và làm tiếp' }, // old session
  31: { ppid: 1, comm: 'vim', start: '5000', cmd: 'vim notes.txt' },
};

test('record prints the Claude Code process of this session, past its shell', () => {
  const { d, out } = linux(TREE);
  assert.equal(main(['record'], d), 0);
  assert.deepEqual(out, ['Old process: pid=40 start=7000 cmd=/usr/bin/node /opt/claude-code/cli.js']);
});

test('record: unknown when the first non-shell ancestor is not Claude Code', () => {
  const { d, out } = linux({ ...TREE, 40: { ...TREE[40], cmd: 'tmux' } });
  assert.equal(main(['record'], d), 1);
  assert.match(out[0], /^Old process: unknown/);
});

test('close: pid, start time and claude command line match -> SIGTERM, nothing else', () => {
  const { d, out, kills } = linux(TREE);
  assert.equal(main(['close', '30', '5000'], d), 0);
  assert.deepEqual(kills, [[30, 'SIGTERM']]);
  assert.deepEqual(out, ['Closed old session: pid=30']);
});

test('close: SIGKILL only when still the same process after SIGTERM', () => {
  const { d, kills } = linux(TREE, { ignoreTerm: true });
  assert.equal(main(['close', '30', '5000'], d), 0);
  assert.deepEqual(kills, [[30, 'SIGTERM'], [30, 'SIGKILL']]);
});

test('close refuses (no kill, exit 1) on start mismatch, non-claude command line, dead pid, own session, bad args', () => {
  for (const [args, why] of [
    [['30', '4999'], /started at 5000, not 4999/],
    [['31', '5000'], /is not Claude Code/],
    [['99', '5000'], /is not running/],
    [['40', '7000'], /is this session/],
    [['1', '1'], /usage/],
    [['30'], /usage/],
  ]) {
    const { d, out, kills } = linux(TREE);
    assert.equal(main(['close', ...args], d), 1, args.join(' '));
    assert.deepEqual(kills, [], args.join(' '));
    assert.match(out[0], why);
  }
  const { d, kills, out } = linux(TREE, { parent: () => { throw new Error('EACCES'); } });
  assert.equal(main(['close', '30', '5000'], d), 1);
  assert.deepEqual(kills, []);
  assert.match(out[0], /could not be read/);
});

test('procInfo: Linux start is /proc stat field 22 even when comm has spaces and parens', () => {
  const d = { platform: 'linux', read: (f) => (f.endsWith('stat') ? '7 (a) b) S 1 1 1 0 -1 0 0 0 0 0 0 0 0 0 20 0 1 0 4242 1 2' : 'claude\0x\0') };
  assert.deepEqual(procInfo(7, d), { start: '4242', cmd: 'claude x' });
});

test('procInfo: macOS ps lstart becomes one word', () => {
  const calls = [];
  const run = (file, args) => { calls.push([file, ...args]); return args[1] === 'lstart=' ? 'Sat Dec 19 10:00:01 2026\n' : '/usr/local/bin/claude\n'; };
  assert.deepEqual(procInfo(7, { platform: 'darwin', run }), { start: 'Sat_Dec_19_10:00:01_2026', cmd: '/usr/local/bin/claude' });
  assert.deepEqual(calls, [['ps', '-o', 'lstart=', '-p', '7'], ['ps', '-o', 'command=', '-p', '7']]);
  assert.equal(procInfo(7, { platform: 'darwin', run: () => { throw new Error('exit 1'); } }), undefined);
});

// Windows: every call is execFile with an absolute exe; PowerShell scripts go in -EncodedCommand.
function win(alive) {
  const calls = [];
  const state = { alive };
  const run = (file, args) => {
    calls.push([file, ...args]);
    if (file.endsWith('taskkill.exe')) { if (args.includes('/F')) state.alive = false; return ''; }
    const script = Buffer.from(args[3], 'base64').toString('utf16le');
    if (script.includes('ParentProcessId')) return '50\r\n40\r\n4\r\n'; // own chain
    return state.alive ? '2026-12-19T03:00:00.1234567Z\r\n"C:\\Users\\u\\.local\\bin\\claude.exe" Đọc plan\r\n' : '';
  };
  const out = [];
  return { d: { platform: 'win32', ppid: 50, self: 51, run, sleep: () => {}, log: (s) => out.push(s) }, calls, out };
}

test('close on win32: taskkill /PID without /F first, /F only when still the same process', () => {
  const { d, calls, out } = win(true);
  assert.equal(main(['close', '30', '2026-12-19T03:00:00.1234567Z'], d), 0);
  const kills = calls.filter(([f]) => f.endsWith('taskkill.exe'));
  assert.ok(path.win32.isAbsolute(kills[0][0]));
  assert.deepEqual(kills.map((k) => k.slice(1)), [['/PID', '30'], ['/PID', '30', '/F']]);
  assert.ok(calls.every(([f]) => path.win32.isAbsolute(f)), 'absolute exe paths only');
  assert.deepEqual(out, ['Closed old session: pid=30']);
});

test('close on win32 refuses a start mismatch and its own chain', () => {
  for (const args of [['30', '2026-12-19T03:00:00Z'], ['40', '2026-12-19T03:00:00.1234567Z']]) {
    const { d, calls } = win(true);
    assert.equal(main(['close', ...args], d), 1);
    assert.equal(calls.filter(([f]) => f.endsWith('taskkill.exe')).length, 0);
  }
});

test('unreadable is never taken for gone: no kill before, no "Closed" or /F after', () => {
  const eacces = () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); };
  const { d, out, kills } = linux(TREE, { read: eacces });
  assert.equal(main(['close', '30', '5000'], d), 1);
  assert.deepEqual(kills, []);
  assert.match(out[0], /could not be read \(not checked\)/);

  // Windows: PowerShell times out once taskkill was sent
  const w = win(true);
  const run = w.d.run;
  let sent = false;
  w.d.run = (file, args, opts) => {
    if (file.endsWith('taskkill.exe')) sent = true;
    if (sent && file.endsWith('powershell.exe')) throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' });
    return run(file, args, opts);
  };
  assert.equal(main(['close', '30', '2026-12-19T03:00:00.1234567Z'], w.d), 1);
  assert.deepEqual(w.calls.filter(([f]) => f.endsWith('taskkill.exe')).map((k) => k.slice(1)), [['/PID', '30']]);
  assert.match(w.out[0], /may still be running/);
});

test('procInfo: no such process is null, unreadable is undefined', () => {
  const enoent = () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); };
  assert.equal(procInfo(7, { platform: 'linux', read: enoent }), null);
  assert.equal(procInfo(7, { platform: 'linux', read: () => { throw Object.assign(new Error('EACCES'), { code: 'EACCES' }); } }), undefined);
  assert.equal(procInfo(7, { platform: 'darwin', run: () => { throw Object.assign(new Error('exit 1'), { status: 1, stdout: '' }); } }), null);
  assert.equal(procInfo(7, { platform: 'win32', run: () => '' }), null);
  assert.equal(procInfo(7, { platform: 'win32', run: () => { throw Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }); } }), undefined);
});

test('only the executable counts as Claude Code, not "claude" elsewhere in the command line', () => {
  for (const [cmd, ok] of [
    ['/opt/claude-code/bin/claude --resume', true],
    ['"C:\\Program Files\\Claude Code\\claude.exe" Đọc plan', true],
    ['/usr/bin/node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js', true],
    ['vim claude.md', false],
    ['/usr/bin/node server.js --name claude', false],
    ['/home/u/claude-tools/run.sh', false],
  ]) {
    const { d, kills } = linux({ ...TREE, 30: { ...TREE[30], cmd } });
    assert.equal(main(['close', '30', '5000'], d), ok ? 0 : 1, cmd);
    assert.equal(kills.length > 0, ok, cmd);
  }
});
