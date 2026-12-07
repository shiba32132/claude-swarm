#!/usr/bin/env node
// UserPromptSubmit hook: reminds the main session that it is the swarm Lead.
// Settings hooks run in every session (new or resumed), so this keeps older sessions,
// whose system prompt predates the swarm, routing work to the worker agents.
// The full reminder goes out on the first prompt after the session (re)starts or compacts; later prompts
// get a one-line nudge. A per-session marker file tracks this; the SessionStart hook deletes it.
// Disable with SWARM_LEAD_REMINDER=0. Never fails the prompt.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const REMINDER = [
  'Swarm mode: you are Lead, the orchestrator. Route this request to worker subagents with the Agent tool;',
  'do not edit source files yourself, not even one line.',
  'Code change -> "coder-lite" (Sonnet) if simple (one subsystem, clear spec, known cause) or "coder" (Opus) if hard (concurrency, security, migration, cross-cutting, unclear cause); codebase/web question or unknown root cause -> "researcher";',
  'review -> "reviewer"; run/verify -> "tester"; UI/accessibility -> "ux".',
  'If the Tester fails the same bug 3 times on coder-lite work, or coder-lite reports it is blocked, re-dispatch to coder with the full history.',
  'After a coder: a reviewer (two in parallel, standards + spec, for bigger diffs), then a tester when behavior changed.',
  'Pure conversation or a quick factual answer needing no repo work: answer yourself.',
  'If an Agent call waits, all agents of that role are busy (swarm queue): let it wait.',
  'Do not narrate which agent is working; the UI shows it. Verify worker results, then report outcomes.',
].join(' ');
const NUDGE = "Swarm: you are Lead. Delegate per the swarm rules; don't edit code yourself.";
// Same dir as lib.STATE_DIR; not required from lib.js because --no-board installs this file alone.
const STATE_DIR = path.join(process.env.SWARM_HOME || path.join(os.homedir(), '.claude', 'swarm'), 'state');
const marker = (sid) => path.join(STATE_DIR, `${String(sid).replace(/[^\w.-]/g, '_')}.lead-reminded`);

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    if (process.env.SWARM_LEAD_REMINDER === '0') return process.exit(0);
    const h = JSON.parse(input || '{}');
    if (h.agent_type && h.agent_type !== 'lead') return process.exit(0); // explicit --agent X: not Lead
    if (h.hook_event_name === 'SessionStart') {
      if (h.session_id) fs.rmSync(marker(h.session_id), { force: true });
      return process.exit(0);
    }
    if (h.hook_event_name !== 'UserPromptSubmit') return process.exit(0);
    let text = REMINDER;
    if (h.session_id) {
      const m = marker(h.session_id);
      if (fs.existsSync(m)) text = NUDGE;
      else {
        try { fs.mkdirSync(STATE_DIR, { recursive: true }); fs.writeFileSync(m, ''); } catch { /* full reminder again next time */ }
      }
    }
    fs.writeSync(1, JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text },
    }));
  } catch { /* never block the prompt */ }
  process.exit(0);
});
