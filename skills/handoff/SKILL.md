---
name: handoff
description: Write one self-contained prompt per open topic so a fresh Claude Code session can continue the work with no questions. Use when the user asks for a handoff/continuation prompt, or when a session is getting long.
argument-hint: "[split] [notes]"
---

# Handoff

Write the prompts and stop; the work continues in new sessions.

1. **Topics** — list this session's goals, one line each; one prompt per topic (`split` → include done/parked topics too).
2. **State from commands, not memory**: `git rev-parse --show-toplevel`, `git branch --show-current`, `gh pr view --json url,state`, plan path + first unchecked phase. Unknown → write `unknown`.
3. **Prompt** (≤25 lines, own fenced `text` block):
   ```text
   Goal: <one sentence>
   State: repo <abs path>, branch <name>, PR <url>, plan <abs path>, next phase <N>
   Decisions: <decision — reason>
   Ruled out: <option — reason>
   Next step: <one concrete action>
   Verify: <command proving the next step worked>
   Constraints: <user rules for this work>
   ```
   If a plan exists, start with `/swarm <plan path>`. If state exceeds 25 lines, write `thoughts/shared/handoffs/YYYY-MM-DD-<slug>.md` and start the prompt with "Read <abs path> first."
4. Absolute paths only; no references to this chat ("as discussed").
