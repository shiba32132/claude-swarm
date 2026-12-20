# This repo (claude-swarm)

`swarm-conventions.md` is the conventions block `install.js` copies into every user's `~/.claude/CLAUDE.md`; keep repo-only notes here. It is not named CLAUDE.md so this repo does not load the block twice.

## Repo guidelines
- prChecks: `npm test`; for `plugins/swarm-board` also `cd plugins/swarm-board && claude plugin test . && claude plugin validate .`
- mergeChecks: CI green (`.github/workflows/ci.yml`: `npm test` on Ubuntu, Windows, macOS; swarm-board `claude plugin test` + `validate` on Ubuntu and Windows; `windows-install`: real install + every hook via cmd /c, cmd /s and Git Bash). A Windows job that fails only on timing on a slow runner (job far slower than usual): re-run the failed jobs once before debugging.
- allowMerge: false (the user merges on GitHub)
- prReview: before pushing for a PR, Lead reviews the commits to be pushed itself when the diff is ≤ ~50 lines and not risky (read the diff, run prChecks). A `reviewer` (`model: "sonnet"`, `Axis: both`, pinned to the diff range) is used when the diff is larger or touches `install.js`, hook commands or Windows-sensitive code. Fix findings before pushing.
- review: changes to `install.js` or hook commands must keep Windows working (absolute `node.exe`, `cmd /c` quoting); bump the swarm-board version in both `plugins/swarm-board/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`
