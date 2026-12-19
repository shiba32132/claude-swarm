#!/usr/bin/env node
// Local handoff: the old session records its Claude Code process, the new session closes it (the local
// equivalent of archive_session). A pid alone may be reused by another program, so the process is identified by
// pid + start time + a command line that contains "claude", and is closed only when all three still match.
//   node old-session.js record              -> Old process: pid=<pid> start=<start> cmd=<command line>
//   node old-session.js close <pid> <start> -> closes that process, or says why not (exit 1)
// Never touches any other pid, never closes this session (its own ancestors) or the terminal window.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const lib = require('./lib');

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const defaults = () => ({
  platform: process.platform, ppid: process.ppid, self: process.pid, run: execFileSync,
  read: (f) => fs.readFileSync(f, 'utf8'), kill: (pid, sig) => process.kill(pid, sig), sleep, log: console.log,
  parent: lib.parentOf,
});
const exec = (d, file, args) => String(d.run(file, args, { encoding: 'utf8', windowsHide: true, timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }));
// Claude Code itself: the executable (argv[0]) is claude / claude.exe, or node / bun running a claude-code package.
// "claude" elsewhere in the line (a prompt, an editor opening claude.md) does not count.
function isClaude(cmd) {
  const m = String(cmd || '').trim().match(/^"([^"]*)"|^\S+/);
  const exe = m ? path.win32.basename(m[1] !== undefined ? m[1] : m[0]).toLowerCase() : '';
  if (/^claude(\.exe)?$/.test(exe)) return true;
  return /^(node|bun)(\.exe)?$/.test(exe) && /claude-code/i.test(cmd);
}

// { start, cmd } of a running process, null when there is no such process, undefined when it cannot be read
// (no access, timeout: the caller must not take that for "gone"). `start` has no spaces, so it is one shell word.
// Linux: /proc stat field 22 (start ticks since boot); macOS: ps lstart; Windows: Win32_Process CreationDate (UTC).
function procInfo(pid, d) {
  try {
    let start, cmd;
    if (d.platform === 'linux') {
      const st = d.read(`/proc/${pid}/stat`);
      start = st.slice(st.lastIndexOf(')') + 2).split(' ')[19]; // fields after comm start at field 3
      cmd = d.read(`/proc/${pid}/cmdline`).split('\0').join(' ');
    } else if (d.platform === 'win32') {
      const [first, ...rest] = lib.runPowerShell(`$w = Get-CimInstance Win32_Process -Filter "ProcessId = ${Number(pid) || 0}" -ErrorAction Stop
if ($w) { $w.CreationDate.ToUniversalTime().ToString('o'); [string]$w.CommandLine }`, d.run).split(/\r?\n/);
      start = first;
      cmd = rest.join(' ');
    } else {
      start = exec(d, 'ps', ['-o', 'lstart=', '-p', String(pid)]);
      cmd = exec(d, 'ps', ['-o', 'command=', '-p', String(pid)]);
    }
    start = String(start || '').trim().replace(/\s+/g, '_');
    return start ? { start, cmd: String(cmd).trim() } : null; // empty PowerShell output: no such process
  } catch (e) {
    if (e && e.code === 'ENOENT' && d.platform === 'linux') return null; // no /proc/<pid>
    if (e && e.status === 1 && !String(e.stdout || '').trim() && d.platform !== 'win32') return null; // ps: no such pid
    return undefined;
  }
}

// This session's own process chain, from `start` up (Set of pids), or undefined when it cannot be read.
function ancestors(start, d) {
  try {
    if (d.platform === 'win32') {
      const out = lib.runPowerShell(`$p = ${Number(start) || 0}
for ($i = 0; $i -lt 32 -and $p -gt 0; $i++) {
  $p
  $w = Get-CimInstance Win32_Process -Filter "ProcessId = $p"
  if (-not $w) { break }
  $p = $w.ParentProcessId
}`, d.run);
      const pids = out.split(/\s+/).map(Number).filter((n) => n > 0);
      return pids.length ? new Set(pids) : undefined;
    }
    const pids = new Set();
    for (let pid = start, i = 0; pid > 0 && i < 64 && !pids.has(pid); i++) { pids.add(pid); pid = d.parent(pid).ppid; }
    return pids;
  } catch { return undefined; }
}

function record(d) {
  const pid = lib.findClaudePid(d.parent, d.platform, d.ppid, d.run);
  const info = pid && procInfo(pid, d);
  if (!info || !isClaude(info.cmd)) { d.log('Old process: unknown (Claude Code process not found)'); return 1; }
  d.log(`Old process: pid=${pid} start=${info.start} cmd=${info.cmd}`);
  return 0;
}

// '' when pid still is the recorded Claude Code process, else why not.
const UNREADABLE = 'could not be read (not checked)';
function mismatch(pid, start, d) {
  const info = procInfo(pid, d);
  if (info === undefined) return UNREADABLE;
  if (!info) return 'is not running';
  if (info.start !== start) return `started at ${info.start}, not ${start} (another process)`;
  if (!isClaude(info.cmd)) return 'is not Claude Code';
  return '';
}

function close(pidArg, start, d) {
  const pid = Number(pidArg);
  const no = (why) => { d.log(`Not closed: pid=${pidArg} ${why}`); return 1; };
  if (!Number.isInteger(pid) || pid <= 1 || !start) return no('usage: close <pid> <start>');
  const own = ancestors(d.ppid, d);
  if (!own) return no('not checked: this session\'s own processes could not be read');
  if (own.has(pid) || pid === d.self) return no('is this session');
  const why = mismatch(pid, start, d);
  if (why) return no(why);
  const taskkill = path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
  const stop = (force) => {
    try {
      if (d.platform === 'win32') exec(d, taskkill, force ? ['/PID', String(pid), '/F'] : ['/PID', String(pid)]);
      else d.kill(pid, force ? 'SIGKILL' : 'SIGTERM');
    } catch { /* checked below */ }
  };
  // The last check after waiting: gone (a reason), still there ('') or UNREADABLE, which is never taken for gone.
  const wait = (tries) => { let m; for (let i = 0; i < tries; i++) { d.sleep(1000); m = mismatch(pid, start, d); if (m && m !== UNREADABLE) break; } return m; };
  stop(false);
  let left = wait(5);
  if (left === '') { stop(true); left = wait(2); } // force only a process still confirmed to be the old session
  if (left === '') return no('is still running');
  if (left === UNREADABLE) return no('may still be running: it could not be read after the close request');
  d.log(`Closed old session: pid=${pid}`);
  return 0;
}

function main(argv, d = defaults()) {
  if (argv[0] === 'record') return record(d);
  if (argv[0] === 'close') return close(argv[1], argv[2], d);
  d.log('usage: old-session.js record | close <pid> <start>');
  return 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
else module.exports = { main, procInfo, ancestors };
