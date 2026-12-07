'use strict';
// lead-reminder.js (UserPromptSubmit hook) and how install.sh registers it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const HOOK = path.join(ROOT, 'dashboard', 'lead-reminder.js');

function run(stdin, env = {}) {
  const env0 = { ...process.env }; delete env0.SWARM_LEAD_REMINDER;
  return spawnSync(process.execPath, [HOOK], { input: stdin, env: { ...env0, ...env }, encoding: 'utf8' });
}
const prompt = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'fix the bug' });

test('prints additionalContext for UserPromptSubmit', () => {
  const r = run(prompt);
  assert.equal(r.status, 0);
  const o = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(o.hookEventName, 'UserPromptSubmit');
  assert.match(o.additionalContext, /you are Lead/);
});

test('prints nothing for other events, when disabled, or on garbage', () => {
  for (const [stdin, env] of [
    [JSON.stringify({ hook_event_name: 'Stop', session_id: 's' }), {}],
    [JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Agent' }), {}],
    [prompt, { SWARM_LEAD_REMINDER: '0' }],
    ['not json {', {}],
    ['', {}],
  ]) {
    const r = run(stdin, env);
    assert.equal(r.status, 0, stdin);
    assert.equal(r.stdout, '', stdin);
  }
});

test('mentions coder-lite routing and the 3-failure escalation', () => {
  const t = JSON.parse(run(prompt).stdout).hookSpecificOutput.additionalContext;
  assert.match(t, /coder-lite/);
  assert.match(t, /3 times/);
});

test('agent_type: reminds for lead or absent, silent for any other explicit agent', () => {
  const withType = (agent_type) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'x', agent_type });
  assert.equal(run(withType('coder')).stdout, '');
  assert.equal(run(withType('researcher')).stdout, '');
  assert.match(run(withType('lead')).stdout, /you are Lead/);
  assert.match(run(prompt).stdout, /you are Lead/);
});

function install(home, ...args) {
  const r = spawnSync('bash', [path.join(ROOT, 'install.sh'), ...args], { env: { ...process.env, HOME: home, SWARM_SKIP_PLUGIN: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
}
const cmds = (s, ev) => (s.hooks?.[ev] || []).flatMap((g) => g.hooks.map((h) => path.basename(h.command.replace(/"/g, ''))));

test('install.sh registers the reminder once, next to hook.js, and keeps foreign hooks', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  fs.mkdirSync(path.join(home, '.claude'));
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'mine.sh' }] }] } }));
  install(home, '--no-default-lead');
  const s = install(home, '--no-default-lead');
  assert.deepEqual(cmds(s, 'UserPromptSubmit'), ['mine.sh', 'hook.js', 'lead-reminder.js']);
  const g = s.hooks.UserPromptSubmit[1];
  assert.deepEqual(g.hooks.map((h) => h.timeout), [10, 10]);
  assert.equal(s.hooks.PreToolUse[0].hooks[0].timeout, 1900);
  assert.equal(s.agent, undefined);
  assert.ok(fs.existsSync(path.join(home, '.claude', 'swarm', 'app', 'lead-reminder.js')));

  // --no-lead-reminder removes it again; --no-board still installs it
  assert.deepEqual(cmds(install(home, '--no-lead-reminder'), 'UserPromptSubmit'), ['mine.sh', 'hook.js']);
  const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  const s2 = install(home2, '--no-board');
  assert.deepEqual(Object.keys(s2.hooks), ['UserPromptSubmit']);
  assert.deepEqual(cmds(s2, 'UserPromptSubmit'), ['lead-reminder.js']);
});
