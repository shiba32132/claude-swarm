# Handoff: swarm-board on the Windows desktop app (2026-12-09)

Goal: confirm the swarm-board pane draws on the user's Windows desktop app, then finish the open items.

State: repo github.com/shiba32132/claude-swarm, branch main (PRs #1-#4 merged). Tests: `npm test` (52 pass); pane: `cd plugins/swarm-board && claude plugin test .` (5 pass).
User laptop: Windows, no admin, Node at %LOCALAPPDATA%\nodejs\node.exe, repo at %USERPROFILE%\claude-swarm, no `claude` on PATH; plugins via Settings -> Plugins. The cloud session cannot reach the laptop (Remote Control folders report not_available).

Done today:
- #1: lead-reminder sweeps `*.lead-reminded` markers older than 7 days; board 0.1.4 shows a Pane draw error in the pane.
- install.js writes `"model": "opus"` with Lead as default agent (the agent file's `model: opus` does not override the session model; the desktop app may still use the chat model picker -> pick Opus there).
- #2: board 0.1.5, `/swarm-board` replies `Swarm pane opened (<version>).` or `Swarm pane not placed (<version>): <reason>`.
- #3: board 0.1.6. Root cause of the empty pane: the user's app refuses a Button holding a Box ("JSX element <Button key=\"agent-Lead\"> holds strings and Text, not <Box>"). Rows are now a Box with a plain Button holding Text.
- #4: install.js no longer quotes hook paths on Windows unless needed: hooks run via `cmd /c`, which strips the first and last quote, so all 10 hooks failed.

Decisions: no merges from the session (the auto-mode classifier blocks merge; user merges on GitHub). One PR per fix, new branch each time (force-push is blocked).

Next step: user pulls main, reruns `node.exe install.js`, waits for their background task, fully quits the app (tray icon too), opens a new session, runs `/swarm-board`.
Verify: reply is `Swarm pane opened (0.1.6).` and the pane shows Agents; check the "coder" ~$40 rows are one row. If the reply has no version, the app still runs the old module (Settings already shows v0.1.6).

Open items:
1. Pane on Windows — as above.
2. Company network endpoint check script: not written yet; offer a single-file Node script (no admin) that tests github.com, api.anthropic.com, registry.npmjs.org and prints per-host results.
3. Done (marker sweep).
4. Oracle free host — later.

Constraints: reply in Vietnamese; Lead light mode; never merge/force-push without the user's go-ahead.
