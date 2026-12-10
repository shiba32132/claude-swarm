# Swarm learnings (claude-swarm)

- When writing hook commands for Windows, do not wrap both the exe and the script in quotes: hooks run via `cmd /c`, which strips the first and last quote of a line holding more than two. Evidence: 2026-12-09, all 10 swarm hooks failed on a Windows laptop until the quotes were removed (PR #4, `install.js` `q()`).
- When drawing a swarm-board Pane, never put a `Box` inside a `Button`: older desktop apps refuse it ("holds strings and Text, not <Box>") and the pane stays empty, while `claude plugin test` on a newer build passes. Evidence: 2026-12-09, PR #3.
- When a plugin update does not show up in the desktop app, check `~/.claude/swarm/marketplace`: the app installs from that local copy, which only changes when `install.js` reruns (or the auto-update, every 15 min since 0.1.8). Evidence: 2026-12-09, Settings showed v0.1.6 while the app ran 0.1.5 code.
