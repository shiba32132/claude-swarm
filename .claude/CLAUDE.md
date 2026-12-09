# This repo (claude-swarm)

The root `CLAUDE.md` is the conventions block `install.js` copies into every user's `~/.claude/CLAUDE.md`; keep repo-only notes here.

## Repo guidelines
- prChecks: `npm test`; for `plugins/swarm-board` also `cd plugins/swarm-board && claude plugin test . && claude plugin validate .`
- mergeChecks: prChecks green (the repo has no CI)
- allowMerge: false (the user merges on GitHub)
- review: changes to `install.js` or hook commands must keep Windows working (absolute `node.exe`, `cmd /c` quoting); bump the swarm-board version in both `plugins/swarm-board/.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`
