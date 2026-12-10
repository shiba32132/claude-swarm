# This repo (claude-swarm)

The root `CLAUDE.md` is the conventions block `install.js` copies into every user's `~/.claude/CLAUDE.md`; keep repo-only notes here.

## Repo guidelines
- prChecks: `npm test`; for `plugins/swarm-board` also `cd plugins/swarm-board && claude plugin test . && claude plugin validate .`
- mergeChecks: prChecks green (the repo has no CI)
- allowMerge: false (the user merges on GitHub)
- prReview: before pushing for a PR, even for small tasks Lead did itself, a `reviewer` (`model: "sonnet"`, `Axis: both`) quick-checks the commits to be pushed; fix its findings first
- review: changes to `install.js` or hook commands must keep Windows working (absolute `node.exe`, `cmd /c` quoting); bump the swarm-board version in both `plugins/swarm-board/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`
