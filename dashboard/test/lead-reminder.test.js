'use strict';
// lead-reminder.js (UserPromptSubmit hook) and how install.js registers it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const HOOK = path.join(ROOT, 'dashboard', 'lead-reminder.js');

// Each call gets a fresh SWARM_HOME unless one is passed, so the per-session marker starts empty.
function run(stdin, env = {}) {
  const env0 = { ...process.env, SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')) };
  delete env0.SWARM_LEAD_REMINDER;
  delete env0.CLAUDE_CODE_REMOTE;
  delete env0.SWARM_HANDOFF_TOKENS; delete env0.SWARM_CONTEXT_WINDOW; delete env0.ANTHROPIC_MODEL;
  return spawnSync(process.execPath, [HOOK], { input: stdin, env: { ...env0, ...env }, encoding: 'utf8' });
}
const prompt = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'fix the bug' });
const context = (r) => JSON.parse(r.stdout).hookSpecificOutput.additionalContext;

test('prints additionalContext for UserPromptSubmit', () => {
  const r = run(prompt);
  assert.equal(r.status, 0);
  const o = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(o.hookEventName, 'UserPromptSubmit');
  assert.match(o.additionalContext, /you are Lead/);
});

test('full reminder on the first prompt, a one-line nudge after, full again after SessionStart', () => {
  const env = { SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')) };
  const first = context(run(prompt, env));
  assert.match(first, /coder-lite/);
  const nudge = context(run(prompt, env));
  assert.match(nudge, /you are Lead/);
  assert.ok(nudge.split(/\s+/).length <= 25, nudge);
  assert.ok(nudge.length < first.length / 3);
  // another session still gets the full reminder
  assert.match(context(run(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 't', prompt: 'x' }), env)), /coder-lite/);
  for (const source of ['startup', 'resume', 'compact']) {
    const r = run(JSON.stringify({ hook_event_name: 'SessionStart', session_id: 's', source }), env);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
    assert.equal(context(run(prompt, env)), first, source);
    assert.equal(context(run(prompt, env)), nudge, source);
  }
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

test('mentions lite mode, coder-lite routing and the 3-failure escalation', () => {
  const t = JSON.parse(run(prompt).stdout).hookSpecificOutput.additionalContext;
  assert.match(t, /small work yourself/);
  assert.match(t, /coder-lite/);
  assert.match(t, /3 times/);
});

test('agent_type: reminds for lead or absent, silent for any other explicit agent', () => {
  const withType = (agent_type) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'x', agent_type });
  assert.equal(run(withType('coder')).stdout, '');
  assert.equal(run(JSON.stringify({ hook_event_name: 'SessionStart', session_id: 's', agent_type: 'coder' })).stdout, '');
  assert.equal(run(withType('researcher')).stdout, '');
  assert.match(run(withType('lead')).stdout, /you are Lead/);
  assert.match(run(prompt).stdout, /you are Lead/);
});

test('long session: suggests a handoff once per 15 prompts; off when small, disabled, or after SessionStart', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-'));
  const big = path.join(home, 'big.jsonl');
  const small = path.join(home, 'small.jsonl');
  fs.writeFileSync(big, 'x'.repeat(2048));
  fs.writeFileSync(small, 'x');
  const P = (tp) => JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'long', prompt: 'x', transcript_path: tp });
  const has = (r) => /This session is long/.test(context(r));
  const env = { SWARM_HOME: home, SWARM_HANDOFF_KB: '1' };
  assert.ok(has(run(P(big), env)));
  assert.match(context(run(P(big), env)), /you are Lead/); // not the suggestion this time
  assert.ok(!has(run(P(big), env)));
  for (let i = 0; i < 12; i++) assert.ok(!has(run(P(big), env)), String(i));
  assert.ok(has(run(P(big), env))); // 16th prompt: 15 after the first suggestion
  // small transcript, few prompts
  assert.ok(!has(run(P(small), { SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')), SWARM_HANDOFF_KB: '1' })));
  // disabled
  assert.ok(!has(run(P(big), { SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')), SWARM_HANDOFF_KB: '1', SWARM_HANDOFF: '0' })));
  // prompt-count threshold, and SessionStart resets the counter
  const env2 = { SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')), SWARM_HANDOFF_PROMPTS: '3' };
  assert.ok(!has(run(P(small), env2)));
  assert.ok(!has(run(P(small), env2)));
  assert.ok(has(run(P(small), env2)));
  run(JSON.stringify({ hook_event_name: 'SessionStart', session_id: 'long', source: 'compact' }), env2);
  assert.ok(!has(run(P(small), env2)));
});

test('long session: uses context tokens from the transcript, not its size, when usage is there', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-'));
  const tp = path.join(home, 't.jsonl');
  const line = (o) => JSON.stringify(o) + '\n';
  const reply = (n, side) => line({ type: 'assistant', isSidechain: !!side, message: { usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: n } } });
  const P = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 't', prompt: 'x', transcript_path: tp });
  const has = (env) => /This session is long/.test(context(run(P, { SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')), ...env })));
  // big file (tool lists) but small context: no suggestion even with a 1 KB limit
  fs.writeFileSync(tp, 'x'.repeat(4096) + '\n' + reply(140000));
  assert.ok(!has({ SWARM_HANDOFF_KB: '1' }));
  // context over the limit: suggestion names the tokens
  fs.writeFileSync(tp, reply(500000));
  const t = context(run(P, { SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')) }));
  assert.match(t, /~500k context tokens/);
  // a subagent's (sidechain) larger context does not count; the main chain's last reply does
  fs.writeFileSync(tp, reply(100000) + reply(900000, true));
  assert.ok(!has({}));
  assert.ok(has({ SWARM_HANDOFF_TOKENS: '50000' }));
  // default limit is 75% of the window: 300k of 400k, 750k of 1M (SWARM_CONTEXT_WINDOW or a [1m] model)
  fs.writeFileSync(tp, reply(320000));
  assert.ok(has({}));
  assert.ok(!has({ SWARM_CONTEXT_WINDOW: '1000000' }));
  assert.ok(!has({ ANTHROPIC_MODEL: 'opus[1m]' }));
  fs.writeFileSync(tp, reply(760000));
  assert.ok(has({ SWARM_CONTEXT_WINDOW: '1000000' }));
});

test('long session: cloud and local both say to hand off and start the new session itself', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-'));
  const big = path.join(home, 'big.jsonl');
  fs.writeFileSync(big, 'x'.repeat(2048));
  const P = JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'c', prompt: 'x', transcript_path: big });
  const mk = () => ({ SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-rem-')), SWARM_HANDOFF_KB: '1' });
  for (const remote of ['true', 'false']) {
    const t = context(run(P, { ...mk(), CLAUDE_CODE_REMOTE: remote }));
    assert.match(t, /hand off and start the new session yourself/);
    assert.doesNotMatch(t, /offer the user/);
  }
});

function install(home, ...args) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...args], { env: { ...process.env, ...install.env, HOME: home, USERPROFILE: home, SWARM_SKIP_PLUGIN: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
}
install.env = {};
const cmds = (s, ev) => (s.hooks?.[ev] || []).flatMap((g) => g.hooks.map((h) => path.basename(h.command.replace(/"/g, ''))));

test('install.js registers the reminder once, next to hook.js, and keeps foreign hooks', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  fs.mkdirSync(path.join(home, '.claude'));
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'mine.sh' }] }] } }));
  install(home, '--no-default-lead');
  const s = install(home, '--no-default-lead');
  assert.deepEqual(cmds(s, 'UserPromptSubmit'), ['mine.sh', 'hook.js', 'lead-reminder.js']);
  assert.deepEqual(cmds(s, 'SessionStart'), ['hook.js', 'lead-reminder.js']);
  const g = s.hooks.UserPromptSubmit[1];
  assert.deepEqual(g.hooks.map((h) => h.timeout), [10, 10]);
  assert.equal(s.hooks.PreToolUse[0].hooks[0].timeout, 1900);
  assert.equal(s.agent, undefined);
  assert.ok(fs.existsSync(path.join(home, '.claude', 'swarm', 'app', 'lead-reminder.js')));

  // --no-lead-reminder removes it again; --no-board still installs it
  const s1 = install(home, '--no-lead-reminder');
  assert.deepEqual(cmds(s1, 'UserPromptSubmit'), ['mine.sh', 'hook.js']);
  assert.deepEqual(cmds(s1, 'SessionStart'), ['hook.js']);
  const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  const s2 = install(home2, '--no-board');
  assert.deepEqual(Object.keys(s2.hooks), ['UserPromptSubmit', 'SessionStart', 'PreToolUse']);
  assert.deepEqual(cmds(s2, 'UserPromptSubmit'), ['lead-reminder.js']);
  assert.deepEqual(cmds(s2, 'SessionStart'), ['lead-reminder.js']);
});

test('install.js run twice gives identical settings and installs the files', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  const read = () => fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8');
  install(home);
  const first = read();
  install(home);
  assert.equal(read(), first);
  const s = JSON.parse(first);
  assert.equal(s.agent, 'lead');
  assert.equal(s.env.ANTHROPIC_DEFAULT_OPUS_MODEL, 'claude-opus-5-6');
  assert.equal(s.env.ANTHROPIC_DEFAULT_SONNET_MODEL, 'claude-sonnet-5-6');
  for (const ev of ['SessionStart', 'Stop', 'SubagentStart', 'SubagentStop', 'SessionEnd']) assert.equal(s.hooks[ev].length, 1, ev);
  assert.deepEqual(s.hooks.PreToolUse.map((g) => g.matcher), ['Agent|Task', 'Read']);
  assert.deepEqual(s.hooks.PermissionDenied.map((g) => g.matcher), ['Agent|Task']); // frees the slot of a denied dispatch
  assert.deepEqual(s.hooks.PostToolUse.map((g) => g.matcher), ['TaskStop']); // frees the slot of a stopped agent
  for (const g of Object.values(s.hooks).flat()) for (const h of g.hooks) assert.ok(!h.command.includes('\\'), h.command);
  for (const f of ['agents/lead.md', 'skills', 'swarm/app/hook.js', 'swarm/app/server.js', 'swarm/marketplace/.claude-plugin/marketplace.json', 'CLAUDE.md']) {
    assert.ok(fs.existsSync(path.join(home, '.claude', f)), f);
  }
});

test('install.js replaces Windows-style (backslash) hook paths instead of duplicating them', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  fs.mkdirSync(path.join(home, '.claude'));
  const win = (f) => ({ type: 'command', command: `node "C:\\Users\\me\\.claude\\swarm\\app\\${f}"`, timeout: 10 });
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify({ hooks: {
    UserPromptSubmit: [{ hooks: [win('hook.js'), win('lead-reminder.js')] }], Stop: [{ hooks: [win('hook.js')] }] } }));
  const s = install(home);
  assert.deepEqual(cmds(s, 'UserPromptSubmit'), ['hook.js', 'lead-reminder.js']);
  assert.equal(s.hooks.Stop.length, 1);
  assert.equal(s.hooks.Stop[0].hooks.length, 1);
});

test('install.js on win32 pins the absolute node path, unquoted (cmd /c strips quotes), and replaces old hooks', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  install(home); // plain `node` form first
  install.env = { SWARM_TEST_PLATFORM: 'win32' };
  try {
    install(home);
    const s = install(home);
    const all = Object.values(s.hooks).flatMap((g) => g.flatMap((x) => x.hooks.map((h) => h.command)));
    const mine = all.filter((c) => /swarm\/app\//.test(c));
    assert.ok(mine.length >= 2 && mine.every((c) => c.startsWith(`${process.execPath.split(path.sep).join('/')} `) && !c.includes('"')), mine.join('\n'));
    assert.equal(mine.length, 12); // same hook count as a plain-node install: no duplicates
    assert.equal(s.hooks.UserPromptSubmit.flatMap((g) => g.hooks).length, 2);
  } finally { install.env = {}; }
});

for (const [nodeSub, homeSub] of [['Program Files (x86)', 'my home'], ['Program Files (x86)', 'home'], ['nodejs', 'my home']]) {
  test(`install.js on win32, node under "${nodeSub}", profile "${homeSub}": no leading quote, runs in a shell`, { skip: process.platform === 'win32' }, () => {
    // Raw `cmd /c` strips the first and last quote of a line that starts with one: quote only the spaces.
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
    const home = path.join(base, homeSub);
    const nodeDir = path.join(base, nodeSub, 'bin');
    fs.mkdirSync(home);
    fs.mkdirSync(nodeDir, { recursive: true });
    const node = path.join(nodeDir, 'node');
    fs.symlinkSync(process.execPath, node);
    install.env = { SWARM_TEST_PLATFORM: 'win32', SWARM_TEST_NODE: node };
    try {
      const s = install(home);
      const mine = Object.values(s.hooks).flatMap((g) => g.flatMap((x) => x.hooks.map((h) => h.command))).filter((c) => /swarm\/app\//.test(c));
      assert.equal(mine.length, 12);
      const b = base.split(path.sep).join('/');
      const esc = (t) => t.replace(/[.()]/g, '\\$&');
      const nodeQ = esc(nodeSub === 'nodejs' ? 'nodejs' : 'Program" "Files" ("x86")"');
      const homeQ = homeSub === 'home' ? 'home' : 'my" "home';
      for (const c of mine) {
        assert.ok(!c.startsWith('"'), c);
        assert.match(c, new RegExp(`^${esc(b)}/${nodeQ}/bin/node ${esc(b)}/${homeQ}/\\.claude/swarm/app/[a-z-]+\\.js$`), c);
      }
      // The shell reads it back as two words, the node binary and the script (Git Bash on Windows does the same).
      const reminder = mine.find((c) => c.endsWith('/lead-reminder.js'));
      const r = spawnSync('/bin/sh', ['-c', reminder], { input: '{}', env: { ...process.env, HOME: home, USERPROFILE: home, SWARM_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-h-')) }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '');
    } finally { install.env = {}; }
  });
}

test('install.sh wrapper forwards flags to install.js', { skip: process.platform === 'win32' }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  const r = spawnSync('bash', [path.join(ROOT, 'install.sh'), '--no-board'], { env: { ...process.env, HOME: home, SWARM_SKIP_PLUGIN: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const s = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));
  assert.deepEqual(Object.keys(s.hooks), ['UserPromptSubmit', 'SessionStart', 'PreToolUse']);
  assert.ok(!fs.existsSync(path.join(home, '.claude', 'swarm', 'app', 'hook.js')));
});

test('install.js prints manual /plugin steps when claude is not on PATH', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-inst-'));
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-bin-')); // only node, so no real `claude` can be found
  fs.symlinkSync(process.execPath, path.join(bin, path.basename(process.execPath)));
  const env = { ...process.env, HOME: home, USERPROFILE: home, PATH: bin };
  delete env.SWARM_SKIP_PLUGIN;
  const r = spawnSync(process.execPath, [path.join(ROOT, 'install.js')], { env, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes('/plugin install swarm-board@claude-swarm'), r.stdout);
  assert.ok(!r.stdout.includes('it opens beside the chat'), r.stdout);
});
