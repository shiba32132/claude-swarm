#!/usr/bin/env node
// Claude Code hook: records swarm activity to ~/.claude/swarm/events.jsonl for the dashboard.
// Never blocks or fails the session: every error is swallowed and the hook exits 0.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const lib = require('./lib');

const clip = (s, n) => (typeof s === 'string' ? s.slice(0, n) : s);
const user = () => { try { return os.userInfo().username; } catch { return 'you'; } };

function stateFile(sid) { return path.join(lib.STATE_DIR, `${sid}.json`); }

function startServer() {
  if (process.env.SWARM_DASH_AUTOSTART === '0') return;
  try {
    const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref(); // exits by itself if the port is already taken
  } catch { /* ignore */ }
}

function handle(h) {
  const sid = h.session_id;
  const base = { sid, cwd: h.cwd };
  switch (h.hook_event_name) {
    case 'SessionStart':
      startServer();
      break;
    case 'UserPromptSubmit': {
      const ts = Date.now();
      fs.mkdirSync(lib.STATE_DIR, { recursive: true });
      fs.writeFileSync(stateFile(sid), JSON.stringify({ start: ts }));
      lib.append({ ev: 'lead_start', ...base, type: h.agent_type || 'main', prompt: clip(h.prompt, 2000), user: user() });
      break;
    }
    case 'Stop': {
      const st = lib.readJson(stateFile(sid), null);
      const u = lib.usageFromTranscript(h.transcript_path, st ? st.start : 0);
      lib.append({ ev: 'lead_stop', ...base, last: clip(h.last_assistant_message, 1500),
        cost: u && u.priced ? u.cost : null, tokens: u, model: u && u.model });
      break;
    }
    case 'PreToolUse': {
      const i = h.tool_input || {};
      if (h.tool_name !== 'Agent' && h.tool_name !== 'Task') break;
      lib.append({ ev: 'dispatch', ...base, tuid: h.tool_use_id, type: i.subagent_type || 'general-purpose',
        desc: clip(i.description, 300), brief: clip(i.prompt, 4000), bg: !!i.run_in_background });
      break;
    }
    case 'SubagentStart':
      lib.append({ ev: 'agent_start', ...base, aid: h.agent_id, type: h.agent_type });
      break;
    case 'SubagentStop': {
      const u = lib.usageFromTranscript(h.agent_transcript_path);
      lib.append({ ev: 'agent_stop', ...base, aid: h.agent_id, type: h.agent_type, last: clip(h.last_assistant_message, 1500),
        cost: u && u.priced ? u.cost : null, tokens: u, model: u && u.model });
      break;
    }
    case 'SessionEnd':
      lib.append({ ev: 'session_end', ...base });
      try { fs.unlinkSync(stateFile(sid)); } catch { /* ignore */ }
      break;
  }
}

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try { handle(JSON.parse(input)); } catch { /* never break the session */ }
  process.exit(0);
});
