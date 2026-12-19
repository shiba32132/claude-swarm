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

## Auto move (session long, local or cloud)
Only at a natural break, and only if: no running workers, no pending user question, and no dirty worktree or unpushed commits (unless the user OKed pushing). Otherwise ask the user in one line (push and move / later) and stop.
1. Write the handoff as above (copy in `thoughts/shared/plans/`), append `Lead: <Lead's session id>` (your own, from `get_session`, if you are Lead; else the Lead you report to) and, if you are Lead, the open child sessions (`list_sessions children: true`, unfinished only).
2. `create_session` with the same repo (`source_url`), `source_revision` = the pushed branch, the handoff inline as `prompt` plus "Read carefully and continue". No `create_session` (local without the remote tools): print the exact command to start it, `claude "Read <abs handoff path> carefully and continue"`, run from the repo; the user only pastes it.
3. Tell the user in one line with the new link (or the command). A sub session also `send_message`s its Lead: "<old> moved to <new>".
4. New Lead, on start: `send_message` each child "Lead moved to <new id>; report to it from now on".
5. The old session stops working and is not archived; if it still gets a message, forward it to the new session and reply to the sender with the new id.
A sub reports to the newest Lead id it was told, else the `Lead:` line of its prompt, else `@parent`.
