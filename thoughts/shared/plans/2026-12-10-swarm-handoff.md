# Handoff: claude-swarm (2026-12-10)

Goal: finish the open swarm items for the user's Windows laptop.

State: repo github.com/shiba32132/claude-swarm, main at 3e968dd (PRs #1-#6 merged, none open). swarm-board 0.1.6.
Checks (see .claude/CLAUDE.md): `npm test` (52 pass); `cd plugins/swarm-board && claude plugin test . && claude plugin validate .` (5 pass).
User laptop: Windows, no admin, Node at %LOCALAPPDATA%\nodejs\node.exe, repo at %USERPROFILE%\claude-swarm, no `claude` on PATH; plugins via Settings -> Plugins. This cloud session cannot reach the laptop (Remote Control folders: not_available).

Done 2026-12-09:
- Pane draws on Windows (0.1.6: no Box inside a Button; older apps refuse it). Confirmed by the user's screenshot.
- install.js: unquoted hook paths on Windows (cmd /c strips quotes); `"model": "opus"` with Lead as default agent.
- Lead reminder and CLAUDE.md carry the rule: docs vs code -> follow the code, list each inconsistency in the final reply.
- Repo guidelines in .claude/CLAUDE.md; lessons in .claude/swarm/LEARNINGS.md.

Open:
1. Lead model: the pane's Lead row showed Sonnet 5.5 while the user had picked Opus. The row shows the model of the last finished Lead turn of ANY session on the machine (dashboard/hook.js Stop -> lead_stop.model; register.tsx lastModel). Next step: ask the user to open the newest Lead task of the Opus session in the Tasks tab and read its model. Sonnet there -> the desktop app ignores the pick/settings; Opus -> another session is on Sonnet. Optional: show per-session Lead model.
2. Check that the "coder" ~$40 duplicate rows are merged into one (fix in 0.1.3) — not confirmed yet.
3. Company network endpoint check script: not written. Offer a single-file Node script (no admin) testing github.com, api.anthropic.com, registry.npmjs.org, printing per-host results.
4. Oracle free host — later.

Decisions: the session cannot merge (auto-mode classifier blocks it) or force-push; one PR per fix on a new branch, the user merges on GitHub. Plugin updates need a full app quit (the app loads the module once per process) and `install.js` rerun (the app installs from ~/.claude/swarm/marketplace).
Constraints: reply in Vietnamese; Lead light mode; docs vs code rule; never merge/force-push without the user's go-ahead.
