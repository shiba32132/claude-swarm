#!/usr/bin/env bash
# Install the Claude Code swarm:
#  - agents (Lead + workers) and skills
#  - Lead as the default agent of the main session (auto-routing)
#  - activity hook -> ~/.claude/swarm/events.jsonl
#  - "swarm-board" pane beside the chat (Agents / Tasks), plus a web dashboard on localhost:7777
#
#   ./install.sh                     user level (~/.claude): every project
#   ./install.sh --project <repo>    one repo (<repo>/.claude); the log and the pane stay user level
#   ./install.sh --no-default-lead   don't make Lead the default agent
#   ./install.sh --no-board          don't install the hook, pane and dashboard
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
DEFAULT_LEAD=1; BOARD=1; ROOT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --project) ROOT="${2:?project path}"; shift 2;;
    --no-default-lead) DEFAULT_LEAD=0; shift;;
    --no-board) BOARD=0; shift;;
    *) echo "unknown option: $1" >&2; exit 1;;
  esac
done
command -v node >/dev/null || { echo "Node.js is required (node not found)" >&2; exit 1; }
USER_CLAUDE="$HOME/.claude"
if [ -n "$ROOT" ]; then DEST="$ROOT/.claude"; MD="$ROOT/CLAUDE.md"; else DEST="$USER_CLAUDE"; MD="$DEST/CLAUDE.md"; fi
SWARM="$USER_CLAUDE/swarm"

mkdir -p "$DEST/agents" "$DEST/skills"
cp "$SRC"/agents/*.md "$DEST/agents/"
cp -R "$SRC"/skills/. "$DEST/skills/"

if [ "$BOARD" = 1 ]; then
  mkdir -p "$SWARM/app" "$SWARM/marketplace"
  cp "$SRC"/dashboard/*.js "$SRC"/dashboard/index.html "$SWARM/app/"
  rm -rf "$SWARM/marketplace/plugins" "$SWARM/marketplace/.claude-plugin"
  cp -R "$SRC/plugins" "$SRC/.claude-plugin" "$SWARM/marketplace/"
fi

touch "$MD"
node - "$MD" "$SRC/CLAUDE.md" "$DEST/settings.json" "$DEFAULT_LEAD" "$BOARD" "$SWARM" <<'JS'
const fs = require('fs');
const [md, blockPath, settingsPath, defaultLead, board, swarm] = process.argv.slice(2);
// 1) Shared conventions block in CLAUDE.md (only the marked block is replaced).
const block = fs.readFileSync(blockPath, 'utf8').trim();
let text = fs.readFileSync(md, 'utf8');
const re = /<!-- claude-swarm:begin -->[\s\S]*?<!-- claude-swarm:end -->/;
text = re.test(text) ? text.replace(re, () => block) : (text.trimEnd() + '\n\n' + block + '\n').trimStart();
fs.writeFileSync(md, text);
// 2) settings.json
let s = {};
try { const raw = fs.readFileSync(settingsPath, 'utf8'); if (raw.trim()) s = JSON.parse(raw); } catch (e) { if (e.code !== 'ENOENT') throw e; }
if (defaultLead === '1') s.agent = 'lead';
if (board === '1') {
  const cmd = `node "${swarm}/app/hook.js"`;
  s.hooks = s.hooks || {};
  const add = (event, matcher) => {
    const list = (s.hooks[event] = s.hooks[event] || []);
    // drop an earlier copy of our hook, keep everything else
    for (const g of list) g.hooks = (g.hooks || []).filter((h) => !String(h.command || '').includes('/swarm/app/hook.js'));
    s.hooks[event] = list.filter((g) => g.hooks.length);
    s.hooks[event].push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: cmd, timeout: 10 }] });
  };
  ['SessionStart', 'UserPromptSubmit', 'Stop', 'SubagentStart', 'SubagentStop', 'SessionEnd'].forEach((e) => add(e));
  add('PreToolUse', 'Agent|Task');
}
fs.mkdirSync(require('path').dirname(settingsPath), { recursive: true });
fs.writeFileSync(settingsPath, JSON.stringify(s, null, 2) + '\n');
JS

echo "Installed agents -> $DEST/agents, skills -> $DEST/skills, conventions -> $MD"
[ "$DEFAULT_LEAD" = 1 ] && echo "Lead is the default agent ($DEST/settings.json)"
if [ "$BOARD" = 1 ]; then
  if command -v claude >/dev/null; then
    claude plugin marketplace add "$SWARM/marketplace" >/dev/null 2>&1 || claude plugin marketplace update claude-swarm >/dev/null 2>&1 || true
    if claude plugin install swarm-board@claude-swarm --scope user >/dev/null 2>&1 || claude plugin update swarm-board@claude-swarm >/dev/null 2>&1; then
      echo "Pane plugin installed: swarm-board@claude-swarm"
    else
      echo "Pane plugin: run  /plugin marketplace add $SWARM/marketplace  then  /plugin install swarm-board@claude-swarm"
    fi
  fi
  echo "Activity log -> $SWARM/events.jsonl"
  echo "Pane: restart Claude Code; it opens beside the chat (or type /swarm-board)"
  echo "Web dashboard: http://localhost:7777  (starts with each session; or: node \"$SWARM/app/server.js\")"
fi
