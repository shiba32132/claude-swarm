#!/usr/bin/env node
// UserPromptSubmit hook: reminds the main session, on every prompt, that it is the swarm Lead.
// Settings hooks run in every session (new or resumed), so this keeps older sessions,
// whose system prompt predates the swarm, routing work to the worker agents.
// Disable with SWARM_LEAD_REMINDER=0. Never fails the prompt.
'use strict';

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

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    if (process.env.SWARM_LEAD_REMINDER === '0') return process.exit(0);
    const h = JSON.parse(input || '{}');
    if (h.agent_type && h.agent_type !== 'lead') return process.exit(0); // explicit --agent X: not Lead
    if (h.hook_event_name !== 'UserPromptSubmit') return process.exit(0);
    require('fs').writeSync(1, JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: REMINDER },
    }));
  } catch { /* never block the prompt */ }
  process.exit(0);
});
