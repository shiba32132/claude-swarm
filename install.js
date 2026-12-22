#!/usr/bin/env node
// Install the Claude Code swarm (Windows, macOS, Linux; Node >= 18, built-ins only):
//  - agents (Lead + workers) and skills
//  - Lead as the default agent of the main session (auto-routing)
//  - activity hook -> ~/.claude/swarm/events.jsonl
//  - "swarm-board" pane beside the chat (Agents / Tasks), plus a web dashboard on localhost:7777
//  - self-update: each session start pulls this checkout at most every 15 min and re-runs this installer (SWARM_AUTO_UPDATE=0: off)
//
//   node install.js                     user level (~/.claude): every project
//   node install.js --project <repo>    one repo (<repo>/.claude); the log and the pane stay user level
//   node install.js --no-default-lead   don't make Lead the default agent
//   node install.js --no-board          don't install the hook, pane and dashboard
//   node install.js --no-lead-reminder  don't remind every session (incl. resumed old ones) that it is Lead
//   node install.js --no-read-guard     don't install the hook that denies whole-file Reads of big files
//   SWARM_QUEUE_TOKEN=<t> node install.js --queue-url <url>   share one queue with every machine (queue-server/);
//                                       saved to ~/.claude/swarm/remote.json (mode 0600), kept by later runs.
//                                       --queue-token <t> also works, but lands in the shell history
//   SWARM_SKIP_PLUGIN=1 node install.js don't call `claude plugin ...` (dry runs, CI)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const die = (msg) => { console.error(msg); process.exit(1); };
const SRC = __dirname;
let DEFAULT_LEAD = true, BOARD = true, REMINDER = true, READ_GUARD = true, ROOT = '', QUEUE_URL = '', QUEUE_TOKEN = '';
const argv = process.argv.slice(2);
const flags = []; // what the self-update re-runs with: never the queue token (remote.json keeps the queue)
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--queue-url') { QUEUE_URL = argv[++i]; if (!/^https?:\/\/[^/\s]+/.test(QUEUE_URL || '')) die('--queue-url: an http(s) URL is required'); continue; }
  if (a === '--queue-token') { QUEUE_TOKEN = argv[++i]; if (!QUEUE_TOKEN) die('--queue-token: token required'); continue; }
  flags.push(a);
  if (a === '--project') { ROOT = argv[++i]; if (!ROOT) die('--project: project path required'); flags.push(ROOT); }
  else if (a === '--no-default-lead') DEFAULT_LEAD = false;
  else if (a === '--no-board') BOARD = false;
  else if (a === '--no-lead-reminder') REMINDER = false;
  else if (a === '--no-read-guard') READ_GUARD = false;
  else die(`unknown option: ${a}`);
}
if (Number(process.versions.node.split('.')[0]) < 18) die(`Node.js >= 18 is required (found ${process.version})`);

const USER_CLAUDE = path.join(os.homedir(), '.claude');
const DEST = ROOT ? path.join(path.resolve(ROOT), '.claude') : USER_CLAUDE;
const MD = ROOT ? path.join(path.resolve(ROOT), 'CLAUDE.md') : path.join(DEST, 'CLAUDE.md');
const SWARM = path.join(USER_CLAUDE, 'swarm');
const APP = path.join(SWARM, 'app');
const fwd = (p) => p.split(path.sep).join('/'); // hook commands use / on every platform (Windows node accepts C:/...)
// On Windows a portable node may be on the user PATH only, which the desktop app can miss: pin the absolute path.
// Elsewhere keep plain `node` (nvm users switch versions). SWARM_TEST_PLATFORM exists only for tests.
// Quote only the runs of spaces and shell specials inside a path, never the whole path: raw `cmd /c` strips the
// first and last quote of a line that starts with one, so `"C:/Program Files/node.exe" "D:/my home/hook.js"`
// breaks. `C:/Program" "Files/node.exe D:/my" "home/hook.js` starts with no quote and reads the same in raw
// `cmd /c`, `cmd /s /c "..."` and bash. SWARM_TEST_PLATFORM and SWARM_TEST_NODE exist only for tests.
const q = (p) => p.replace(/[\s&()^;,]+/g, '"$&"');
const NODE = (process.env.SWARM_TEST_PLATFORM || process.platform) === 'win32' ? q(fwd(process.env.SWARM_TEST_NODE || process.execPath)) : 'node';

// 1) Agents and skills
fs.mkdirSync(path.join(DEST, 'agents'), { recursive: true });
fs.mkdirSync(path.join(DEST, 'skills'), { recursive: true });
for (const f of fs.readdirSync(path.join(SRC, 'agents')).filter((f) => f.endsWith('.md'))) {
  fs.copyFileSync(path.join(SRC, 'agents', f), path.join(DEST, 'agents', f));
}
fs.cpSync(path.join(SRC, 'skills'), path.join(DEST, 'skills'), { recursive: true });

// 2) Dashboard app, marketplace (pane plugin), reminder
if (BOARD) {
  const market = path.join(SWARM, 'marketplace');
  fs.mkdirSync(APP, { recursive: true });
  fs.mkdirSync(market, { recursive: true });
  for (const f of fs.readdirSync(path.join(SRC, 'dashboard')).filter((f) => f.endsWith('.js') || f === 'index.html')) {
    fs.copyFileSync(path.join(SRC, 'dashboard', f), path.join(APP, f));
  }
  for (const d of ['plugins', '.claude-plugin']) {
    fs.rmSync(path.join(market, d), { recursive: true, force: true });
    fs.cpSync(path.join(SRC, d), path.join(market, d), { recursive: true });
  }
}
if (REMINDER) {
  fs.mkdirSync(APP, { recursive: true });
  fs.copyFileSync(path.join(SRC, 'dashboard', 'lead-reminder.js'), path.join(APP, 'lead-reminder.js'));
}
if (READ_GUARD) {
  fs.mkdirSync(APP, { recursive: true });
  fs.copyFileSync(path.join(SRC, 'dashboard', 'read-guard.js'), path.join(APP, 'read-guard.js'));
}

// 3) Shared conventions block in CLAUDE.md (only the marked block is replaced).
fs.mkdirSync(path.dirname(MD), { recursive: true });
const block = fs.readFileSync(path.join(SRC, 'swarm-conventions.md'), 'utf8').trim();
let text = fs.existsSync(MD) ? fs.readFileSync(MD, 'utf8') : '';
const re = /<!-- claude-swarm:begin -->[\s\S]*?<!-- claude-swarm:end -->/;
text = re.test(text) ? text.replace(re, () => block) : (text.trimEnd() + '\n\n' + block + '\n').trimStart();
fs.writeFileSync(MD, text);

// 4) settings.json
const settingsPath = path.join(DEST, 'settings.json');
let s = {};
try {
  const raw = fs.readFileSync(settingsPath, 'utf8');
  if (raw.trim()) s = JSON.parse(raw);
} catch (e) {
  if (e.code !== 'ENOENT') die(`cannot read ${settingsPath}: ${e.message}`);
}
if (DEFAULT_LEAD) { s.agent = 'lead'; s.model = 'opus'; } // Lead always on Opus (the agent file's model does not override the session's)
// Pin the opus/sonnet aliases (Lead, agent frontmatter, the Agent tool's `model`) to the current models: Claude Code's
// built-in aliases can lag a release behind.
s.env = { ...s.env, ANTHROPIC_DEFAULT_OPUS_MODEL: 'claude-opus-5-6', ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-5-6' };
s.hooks = s.hooks || {};
// Replace our hooks in one event: drop earlier copies of the scripts we manage (keep everything else),
// then add one group with the commands still wanted. Matches / and \ so re-runs on Windows don't duplicate.
const isManaged = (cmd, file) => new RegExp(`[\\\\/]swarm[\\\\/]app[\\\\/]${file.replace(/\./g, '\\.')}`).test(String(cmd || ''));
const set = (event, matcher, managed, cmds) => {
  const list = s.hooks[event] || [];
  for (const g of list) g.hooks = (g.hooks || []).filter((h) => !managed.some((m) => isManaged(h.command, m)));
  s.hooks[event] = list.filter((g) => g.hooks.length);
  if (cmds.length) {
    s.hooks[event].push({
      ...(matcher ? { matcher } : {}),
      hooks: cmds.map(([f, timeout]) => ({ type: 'command', command: `${NODE} ${q(fwd(path.join(APP, f)))}`, timeout })),
    });
  }
  if (!s.hooks[event].length) delete s.hooks[event];
};
// The reminder is always managed (so --no-lead-reminder removes an earlier install); hook.js only with the board.
const managed = BOARD ? ['hook.js', 'lead-reminder.js'] : ['lead-reminder.js'];
const withReminder = [...(BOARD ? [['hook.js', 10]] : []), ...(REMINDER ? [['lead-reminder.js', 10]] : [])];
set('UserPromptSubmit', null, managed, withReminder);
set('SessionStart', null, managed, withReminder); // the reminder only resets its per-session marker here
if (BOARD) {
  ['Stop', 'SubagentStart', 'SubagentStop', 'SessionEnd'].forEach((e) => set(e, null, ['hook.js'], [['hook.js', 10]]));
  set('PreToolUse', 'Agent|Task', ['hook.js'], [['hook.js', 1900]]); // may wait in the swarm queue (SWARM_QUEUE_MAX_WAIT_S, default 1800)
  set('PermissionDenied', 'Agent|Task', ['hook.js'], [['hook.js', 10]]); // PreToolUse ran before the denial: free its slot
  set('PostToolUse', 'TaskStop', ['hook.js'], [['hook.js', 10]]); // no SubagentStop for a stopped agent: free its slot
}
set('PreToolUse', 'Read', ['read-guard.js'], READ_GUARD ? [['read-guard.js', 10]] : []); // always managed so --no-read-guard removes it
if (!Object.keys(s.hooks).length) delete s.hooks;
try {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2) + '\n');
} catch (e) {
  die(`cannot write ${settingsPath}: ${e.message}`);
}

// 5) Remember where this checkout is, for the self-update (dashboard/update.js). Project installs are per repo: skip.
if (!ROOT) {
  const env = process.env.SWARM_SKIP_PLUGIN === undefined ? {} : { SWARM_SKIP_PLUGIN: process.env.SWARM_SKIP_PLUGIN };
  fs.mkdirSync(SWARM, { recursive: true });
  fs.writeFileSync(path.join(SWARM, 'source.json'), JSON.stringify({ dir: SRC, flags, env }, null, 2) + '\n');
}

// 6) Shared queue (dashboard/lib.js remoteConfig): url + token, readable by this user only where the OS supports it.
const REMOTE = path.join(SWARM, 'remote.json');
// the env token applies with --queue-url or to a queue already configured; else it is ignored (self-updates)
if (!QUEUE_TOKEN && process.env.SWARM_QUEUE_TOKEN && (QUEUE_URL || fs.existsSync(REMOTE))) QUEUE_TOKEN = process.env.SWARM_QUEUE_TOKEN;
if (QUEUE_URL || QUEUE_TOKEN) {
  const file = REMOTE;
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* new */ }
  if (QUEUE_URL) cfg.url = QUEUE_URL.replace(/\/+$/, '');
  if (QUEUE_TOKEN) cfg.token = QUEUE_TOKEN;
  if (!cfg.url) die('--queue-token needs --queue-url (no queue configured yet)');
  fs.mkdirSync(SWARM, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch { /* Windows: ACLs of the user profile apply */ }
  console.log(`Shared queue: ${cfg.url}${cfg.token ? ' (token saved)' : ' (no token: e.g. a proxy adds it)'} -> ${file}`);
}

console.log(`Installed agents -> ${path.join(DEST, 'agents')}, skills -> ${path.join(DEST, 'skills')}, conventions -> ${MD}`);
if (DEFAULT_LEAD) console.log(`Lead is the default agent, model opus (${settingsPath})`);
if (REMINDER) console.log(`Lead reminder: full on a session's first prompt, a one-line nudge after (${settingsPath}; SWARM_LEAD_REMINDER=0 to mute)`);

// 7) Pane plugin via the claude CLI (optional; failures are warnings)
const onPath = (cmd) => {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  return (process.env.PATH || '').split(path.delimiter).filter(Boolean)
    .some((dir) => exts.some((ext) => { try { return fs.statSync(path.join(dir, cmd + ext)).isFile(); } catch { return false; } }));
};
const claude = (...args) => {
  const r = spawnSync('claude', args, { stdio: 'ignore', shell: process.platform === 'win32' });
  return !r.error && r.status === 0;
};
if (BOARD) {
  const market = path.join(SWARM, 'marketplace');
  const skip = process.env.SWARM_SKIP_PLUGIN === '1';
  let paneOk = skip;
  if (skip) console.log('Pane plugin: skipped (SWARM_SKIP_PLUGIN=1)');
  else if (onPath('claude')) {
    const q = process.platform === 'win32' ? `"${market}"` : market; // shell:true on Windows needs quoting
    claude('plugin', 'marketplace', 'add', q) || claude('plugin', 'marketplace', 'update', 'claude-swarm');
    if (claude('plugin', 'install', 'swarm-board@claude-swarm', '--scope', 'user') || claude('plugin', 'update', 'swarm-board@claude-swarm')) {
      console.log('Pane plugin installed: swarm-board@claude-swarm');
      paneOk = true;
    }
  }
  if (!paneOk) {
    console.log(`Pane plugin not installed automatically. In Claude Code, run:\n  /plugin marketplace add ${fwd(market)}\n  /plugin install swarm-board@claude-swarm\nthen restart Claude Code.`);
  }
  console.log(`Activity log -> ${path.join(SWARM, 'events.jsonl')}`);
  if (paneOk) console.log('Pane: restart Claude Code; it opens beside the chat (or type /swarm-board)');
  console.log(`Web dashboard: http://localhost:7777  (starts with each session; or: node "${fwd(path.join(APP, 'server.js'))}")`);
}
