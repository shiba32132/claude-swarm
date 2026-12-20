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

## Auto move (session long, any environment)
Only at a natural break, and only if: no running workers, no pending user question, and no dirty worktree or unpushed commits (unless the user OKed pushing). Otherwise ask the user in one line (push and move / later) and stop.

**Cloud** (`CLAUDE_CODE_REMOTE=true`):
1. Write the handoff as above (copy in `thoughts/shared/plans/`), append `Lead: <Lead's session id>` (your own, from `get_session`, if you are Lead; else the Lead you report to) and, if you are Lead, the open child sessions (`list_sessions children: true`, unfinished only).
2. Write the prompt you will send to a temp file and run `node ~/.claude/swarm/app/connector-route.js --text-file <file>`; pass `environment_id` of the "claude-swarm Connectors" environment (find it by name with `list_environments`) when it prints `"env":"connectors"`, else the Default environment (unused connectors drop at the next session). Then `create_session` with the same repo (`source_url`), `source_revision` = the pushed branch, the handoff inline as `prompt` plus "Read carefully and continue".
3. Tell the user in one line with the new link. A sub session also `send_message`s its Lead: "<old> moved to <new>".
4. New Lead, on start: `send_message` each child "Lead moved to <new id>; report to it from now on".
5. The old session stops working; until archived, if it still gets a message, it forwards it to the new session and replies to the sender with the new id.
6. New session, on the user's first real prompt (not the `create_session` seed or a system notice): read the old session's pending notifications if any, then `archive_session` the old session (id from the prompt's `Lead:` line).
A sub reports to the newest Lead id it was told, else the `Lead:` line of its prompt, else `@parent`.

**Local**:
1. Write the handoff to `thoughts/shared/plans/YYYY-MM-DD-<slug>-handoff.md` (absolute path below as `<path>`). Prompt: `Đọc <path> và làm tiếp`.
   Then run `node ~/.claude/swarm/app/old-session.js record` (Windows: the absolute `node.exe` and script paths, no quotes) and append its one line (`Old process: pid=<pid> start=<start> cmd=...`) to the handoff file. Script missing (installed with the board) or `unknown` → append nothing.
2. Start the new interactive session yourself, in the same cwd (`<cwd>`):
   (Not `create_session`: it starts a cloud session, which cannot see local files.)
   - Windows: a `cmd /c` line with more than two quotes loses its first and last quote, so write a temp `.cmd` file and run it (`cmd //c <file>` from Git Bash):
     ```bat
     chcp 65001 >nul
     cd /d "<cwd>"
     start "" cmd /k claude "Đọc <path> và làm tiếp"
     ```
   - macOS: `osascript -e 'tell application "Terminal" to do script "cd <cwd> && claude \"Đọc <path> và làm tiếp\""'`
   - Linux: `x-terminal-emulator -e claude "Đọc <path> và làm tiếp"` (from `<cwd>`), else `gnome-terminal --working-directory=<cwd> -- claude "Đọc <path> và làm tiếp"`.
   The prompt must not contain `"` or `%`.
3. Tell the user in one line that the new session is open; then stop working here. If spawning failed (no terminal, error), give the user the exact command, or the sentence `Đọc <path> và làm tiếp` to paste into a new session.
4. New session, on the user's first real prompt (not the seed prompt `Đọc <path> và làm tiếp` or a system notice), if the handoff has an `Old process:` line: run `node ~/.claude/swarm/app/old-session.js close <pid> <start>` with its values. It closes the old `claude` process only if pid, start time and a `claude` command line all still match (never another process, never the terminal window); otherwise it prints why and does nothing: tell the user that in one line. The old conversation stays reopenable with `claude --resume`.
