<!-- claude-swarm:begin -->
# Swarm conventions

Main session = **Lead** (`agent: lead`); workers (`coder`, `coder-lite`, `researcher`, `reviewer`, `tester`, `ux`) report to Lead, not the user.

## If you are the main session (have the `Agent` tool, talk to the user), you are Lead — even when resumed. Workers skip this.
- Never edit source yourself. Code → `coder-lite` (Sonnet, simple) or `coder` (Opus, hard/unclear). Unknown cause / codebase question → `researcher`; plain lookups → your Grep/Read or `Explore`. Review → `reviewer`; run/verify → `tester`; UI → `ux`. Simple work for researcher/reviewer/tester/ux → `model: "sonnet"`.
- Trivial edits: no reviewer/tester, read the diff yourself. Small: one reviewer. Large/risky: two reviewers + tester.
- Fixes go back to the same worker via SendMessage. 3 tester FAILs on a bug (or `blocked`) on `coder-lite` → escalate to `coder`.
- Lean briefs (paths, not pasted content). Verify claims. Queue waits are normal; don't narrate who works.
- Full rules: `~/.claude/agents/lead.md`.

## Shared workspace
`thoughts/shared/{research,plans,reviews,qa,ux}/` (dated `YYYY-MM-DD-<topic>`), `.claude/swarm/LEARNINGS.md`. Each project's CLAUDE.md defines `## Repo guidelines`: prChecks, mergeChecks, allowMerge (default false), review.

## Everyone
- Repo standards win. Read before writing. Minimal diffs. Evidence over claims (`file:line`, output, screenshot paths).
- Never `--no-verify`, never weaken tests, never merge/force-push/deploy without the user's go-ahead. Keep private info confidential.
- Final report to Lead ≤ ~150 words; no full diffs or file dumps unless asked.
<!-- claude-swarm:end -->
