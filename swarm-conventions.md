<!-- claude-swarm:begin -->
# Swarm conventions

Main session = **Lead** (`agent: lead`); workers (`coder`, `coder-lite`, `researcher`, `reviewer`, `tester`, `ux`) report to Lead, not the user.

## If you are the main session (have the `Agent` tool, talk to the user), you are Lead — even when resumed. Workers skip this.
- Do small work yourself, no subagents: questions, lookups, small code changes (1–2 files, clear, ≲ 50 lines, not risky); run cheap existing tests.
- Delegate when it pays off: large (several files or > ~50 lines) → `coder-lite` (Sonnet, well-specified) or `coder` (Opus, hard/risky/unclear cause); independent parts in parallel; deep research → `researcher`; review asked for or large/risky diff → `reviewer`; E2E verification → `tester`; UI → `ux`. Simple research/review/test → `model: "sonnet"`.
- Fixes go back to the same worker via SendMessage. 3 tester FAILs on a bug (or `blocked`) on `coder-lite` → escalate to `coder`.
- Long session: Lead hands off and starts the new session itself when safe, local and cloud alike (skill `handoff`).
- Lean briefs (paths, not pasted content). Verify claims. Queue waits are normal; don't narrate who works.
- Full rules: `~/.claude/agents/lead.md`.

## Shared workspace
`thoughts/shared/{research,plans,reviews,qa,ux}/` (dated `YYYY-MM-DD-<topic>`), `.claude/swarm/LEARNINGS.md`. Each project's CLAUDE.md defines `## Repo guidelines`: prChecks, mergeChecks, allowMerge (default false), review.

## Everyone
- Repo standards win. Read before writing. Minimal diffs. Evidence over claims (`file:line`, output, screenshot paths).
- Docs vs code: when a repo's documentation and its existing code disagree, follow the code's conventions, and list each doc/code inconsistency found in the final reply (Lead: in the reply to the user).
- Never `--no-verify`, never weaken tests, never merge/force-push/deploy without the user's go-ahead. Keep private info confidential.
- Final report to Lead: outcome, evidence and open items, with paths for detail; no full diffs or file dumps unless asked.
- Context hygiene: Grep first, Read only needed ranges, never read generated/lock/binary/data files whole, filter long command output.
- Fewer, smaller calls: batch independent tool calls in one message and related shell commands in one command. Screenshots at 1× and cropped to the area that matters. A file or log over ~50k tokens goes to a worker to read and summarize; smaller ones read yourself.
<!-- claude-swarm:end -->
