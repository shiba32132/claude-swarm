#!/usr/bin/env node
// CI smoke test: run every hook command install.js wrote into <home>/.claude/settings.json the way a shell runs it,
// with a sample event on stdin, and fail on a non-zero exit or any stderr. On Windows each command goes through
// cmd.exe twice (as Node's shell option passes it, and raw `cmd /c <command>`, which strips the first and last quote
// of a line with more than two) and through Git Bash when present. Prints each run's time, then the slowest runs.
// Usage: node .github/scripts/hook-smoke.js <home>
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const home = process.argv[2];
if (!home) { console.error('usage: node .github/scripts/hook-smoke.js <home>'); process.exit(2); }
const settings = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
const env = { ...process.env, HOME: home, USERPROFILE: home, SWARM_HANDOFF: '0' };
delete env.CLAUDE_CODE_REMOTE;

const sample = (event, matcher) => ({
  hook_event_name: event,
  session_id: 'smoke',
  cwd: home,
  transcript_path: path.join(home, 'none.jsonl'),
  prompt: 'smoke test',
  agent_id: 'a1',
  agent_type: 'coder-lite',
  tool_use_id: 'tu1',
  ...(matcher === 'Read'
    ? { tool_name: 'Read', tool_input: { file_path: path.join(home, '.claude', 'settings.json') } }
    : matcher === 'TaskStop' ? { tool_name: 'TaskStop', tool_input: { task_id: 'a1' }, tool_response: { task_id: 'a1' } }
    : matcher ? { tool_name: 'Agent', tool_input: { subagent_type: 'coder-lite', description: 'smoke', prompt: 'x' } } : {}),
});

const shells = process.platform === 'win32'
  ? [
      ['cmd (node shell)', (c) => [c, [], { shell: true }]],
      ['cmd /c raw', (c) => [process.env.ComSpec || 'cmd.exe', ['/d', '/c', c], { windowsVerbatimArguments: true }]],
      ...(fs.existsSync('C:\\Program Files\\Git\\bin\\bash.exe') ? [['git bash', (c) => ['C:\\Program Files\\Git\\bin\\bash.exe', ['-c', c], {}]]] : []),
    ]
  : [['sh', (c) => ['/bin/sh', ['-c', c], {}]]];

let runs = 0, failed = 0;
const times = [];
for (const [event, groups] of Object.entries(settings.hooks || {})) {
  for (const g of groups) {
    for (const h of g.hooks || []) {
      for (const [name, mk] of shells) {
        const [file, args, opts] = mk(h.command);
        // A fresh swarm state per run: earlier runs' queue slots must not make this one wait.
        const runEnv = { ...env, SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-smoke-')) };
        const t0 = Date.now();
        const r = spawnSync(file, args, { ...opts, env: runEnv, input: JSON.stringify(sample(event, g.matcher)), encoding: 'utf8', timeout: 30000 });
        const ms = Date.now() - t0;
        const label = `${event}${g.matcher ? `[${g.matcher}]` : ''} via ${name}`;
        times.push([ms, label, h.command]);
        console.log(`${String(ms).padStart(6)} ms  ${label}`);
        runs++;
        const bad = r.error || r.status !== 0 || (r.stderr || '').trim();
        if (bad) {
          failed++;
          console.log(`FAIL ${label}: ${h.command}\n  exit=${r.status} ${r.error || ''}\n  ${(r.stderr || '').trim().split('\n').join('\n  ')}`);
        }
      }
    }
  }
}
console.log('Slowest runs:');
for (const [ms, label, cmd] of times.sort((a, b) => b[0] - a[0]).slice(0, 5)) console.log(`${String(ms).padStart(6)} ms  ${label}: ${cmd}`);
console.log(`${runs - failed}/${runs} hook runs passed`);
process.exit(runs && !failed ? 0 : 1);
