<!-- claude-swarm:begin -->
# Swarm conventions (shared by Lead and all workers)

This setup runs Claude Code as a swarm: the main session is **Lead** (`agent: lead`), which routes every request to worker subagents — `coder`, `researcher`, `reviewer`, `tester`, `ux`. Workers report back to Lead, not to the user.

## Shared workspace (per project)
```
thoughts/shared/research/YYYY-MM-DD-<topic>.md   # researcher
thoughts/shared/plans/YYYY-MM-DD-<topic>.md      # Lead plans (phases, slices, verification)
thoughts/shared/reviews/YYYY-MM-DD-<topic>.md    # reviewer (when asked to save)
thoughts/shared/qa/YYYY-MM-DD-<topic>/           # tester evidence
thoughts/shared/ux/principles.md                 # ux living document
.claude/swarm/LEARNINGS.md                       # Lead's durable learnings
```

## Repo guidelines (each project's CLAUDE.md should define)
```markdown
## Repo guidelines
- prChecks: `npm run lint && npm test`      # run before every push/PR
- mergeChecks: CI green; 1 human approval
- allowMerge: false
- review: focus on <areas>; tests required for code changes
```

## Everyone
- Repo standards override generic ones. Read before writing. Minimal diffs.
- Evidence over claims: `file:line`, command output, screenshot paths.
- Never `--no-verify`, never weaken tests to get green, never merge/force-push/deploy without the user's go-ahead.
- Keep private information confidential.
<!-- claude-swarm:end -->
