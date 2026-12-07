# swarm-board

A pane beside the Claude Code chat that shows the agent swarm: an **Agents** tab (Lead, Coder 1–3,
Researcher, Reviewer 1–2, Tester, UX with status, capacity, model, tasks, cost, last update and current task)
and a **Tasks** tab (description, status, cost, model, agent, requested by, elapsed, with a detail view of the
Lead's brief and the result). It reads `~/.claude/swarm/events.jsonl`, written by the claude-swarm hook, and
refreshes every two seconds. Open it with `/swarm-board`; press `a` / `t` for the tabs and `[` / `]` to page.
