#!/usr/bin/env node
// UserPromptSubmit hook: reminds the main session that it is the swarm Lead.
// Settings hooks run in every session (new or resumed), so this keeps older sessions,
// whose system prompt predates the swarm, following the Lead rules.
// The full reminder goes out on the first prompt after the session (re)starts or compacts; later prompts
// get a one-line nudge. A per-session marker file tracks this; the SessionStart hook deletes it.
// The marker holds JSON {n, lastSuggest}: n counts prompts. A handoff is suggested (at most once per 15 prompts) when the
// context of the last main-chain reply is >= SWARM_HANDOFF_TOKENS (default 75% of the context window; from its usage in the transcript),
// or, only when no usage is found, the transcript is >= SWARM_HANDOFF_KB (default 600), or n >= SWARM_HANDOFF_PROMPTS (default 40).
// Window: SWARM_CONTEXT_WINDOW, else 1000000 when the model (last reply or ANTHROPIC_MODEL) names [1m], else 400000.
// Tokens, not KB, because cloud transcripts swell with connector tool lists that never reach the context.
// Disable with SWARM_LEAD_REMINDER=0 (all) or SWARM_HANDOFF=0 (only the handoff suggestion). Never fails the prompt.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const REMINDER = [
  'Swarm mode: you are Lead. Do small work yourself like a normal session, no subagents:',
  'questions, explanations, lookups, and small code changes (one or two files, clear what to change, under ~50 lines, no risky area); run cheap existing tests yourself.',
  'Delegate with the Agent tool only when it pays off: large changes (several files/subsystems or over ~50 lines) -> "coder-lite" (Sonnet) for well-specified bulk work or "coder" (Opus) for hard/risky work (concurrency, security, data migration, unclear root cause);',
  'independent parts -> parallel workers; deep codebase/web research -> "researcher"; independent review the user asks for or large/risky diffs -> "reviewer";',
  'end-to-end verification you cannot cheaply do yourself -> "tester"; UI/accessibility review -> "ux". Simple delegated research/review/test -> model "sonnet".',
  'If the Tester fails the same bug 3 times on coder-lite work, or coder-lite reports it is blocked, re-dispatch to coder with the full history.',
  'Fix loops go back to the same worker via SendMessage. If an Agent call waits, all agents of that role are busy (swarm queue): let it wait.',
  'Do not narrate which agent is working; the UI shows it. Verify worker results, then report outcomes. Ask before irreversible actions.',
  'When docs and existing code disagree, follow the code and list each inconsistency in your final reply.',
].join(' ');
const NUDGE = 'Swarm: you are Lead — small work yourself, delegate large/parallel/risky work per the swarm rules; docs vs code: follow the code, list each inconsistency.';
// Same dir as lib.STATE_DIR; not required from lib.js because --no-board installs this file alone.
const STATE_DIR = path.join(process.env.SWARM_HOME || path.join(os.homedir(), '.claude', 'swarm'), 'state');
// Context tokens (tok) and model of the last main-chain assistant reply, read from the transcript's tail; tok null when none is found.
function contextTokens(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size, len = Math.min(size, 1 << 20);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    const lines = buf.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"usage"')) continue;
      let e; try { e = JSON.parse(lines[i]); } catch { continue; } // the cut first line, or not JSON
      const u = e && e.type === 'assistant' && !e.isSidechain && e.message && e.message.usage;
      if (u) return { tok: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0), model: e.message.model || '' };
    }
  } catch { /* no transcript */ } finally { if (fd !== undefined) fs.closeSync(fd); }
  return { tok: null, model: '' };
}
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
      try { // sweep markers of sessions untouched for 7 days
        const old = Date.now() - 7 * 864e5;
        for (const f of fs.readdirSync(STATE_DIR)) {
          if (!f.endsWith('.lead-reminded')) continue;
          const p = path.join(STATE_DIR, f);
          if (fs.statSync(p).mtimeMs < old) fs.rmSync(p, { force: true });
        }
      } catch { /* no state dir yet */ }
      return process.exit(0);
    }
    if (h.hook_event_name !== 'UserPromptSubmit') return process.exit(0);
    let text = REMINDER;
    if (h.session_id) {
      const m = marker(h.session_id);
      let st = null;
      try { st = JSON.parse(fs.readFileSync(m, 'utf8')); } catch { /* missing or old empty marker */ }
      if (fs.existsSync(m)) {
        text = NUDGE;
        if (!st || typeof st !== 'object') st = { n: 0 };
      } else st = { n: 0 };
      st.n = (Number(st.n) || 0) + 1;
      if (process.env.SWARM_HANDOFF !== '0') {
        const { tok, model } = contextTokens(h.transcript_path);
        let kb = 0;
        if (tok === null) try { kb = Math.round(fs.statSync(h.transcript_path).size / 1024); } catch { /* not long */ }
        const win = Number(process.env.SWARM_CONTEXT_WINDOW) || (/\[1m\]/i.test(`${model} ${process.env.ANTHROPIC_MODEL || ''}`) ? 1e6 : 400000);
        const maxTok = Number(process.env.SWARM_HANDOFF_TOKENS) || Math.round(win * 0.75);
        const maxKb = Number(process.env.SWARM_HANDOFF_KB) || 600;
        const maxN = Number(process.env.SWARM_HANDOFF_PROMPTS) || 40;
        const big = tok === null ? kb >= maxKb : tok >= maxTok;
        if ((big || st.n >= maxN) && !(st.lastSuggest && st.n - st.lastSuggest < 15)) {
          const size = tok === null ? `~${kb} KB transcript` : `~${Math.round(tok / 1000)}k context tokens`;
          const long = `This session is long (${size}, ${st.n} prompts). At a natural break (after finishing the current request, never mid-task), `;
          text += ` ${long}hand off and start the new session yourself, following skill \`handoff\` (section Auto move); if its safety conditions fail, ask the user in one line instead.`;
          st.lastSuggest = st.n;
        }
      }
      try { fs.mkdirSync(STATE_DIR, { recursive: true }); fs.writeFileSync(m, JSON.stringify(st)); } catch { /* full reminder again next time */ }
    }
    fs.writeSync(1, JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text },
    }));
  } catch { /* never block the prompt */ }
  process.exit(0);
});
