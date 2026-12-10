# swarm-board

A pane beside the Claude Code chat that shows the agent swarm: an **Agents** tab (Lead, Coder 1 (Opus), Coder 2–3 (Sonnet),
Researcher, Reviewer 1–2, Tester, UX with status, capacity, model, tasks, cost, last update and current task)
and a **Tasks** tab (description, status, cost, model, agent, requested by, elapsed, with a detail view of the
Lead's brief and the result). It reads `~/.claude/swarm/events.jsonl`, written by the claude-swarm hook, and,
with the shared queue, `remote-events.jsonl` (the other machines' events, copied by its `sync.js`, ignored once
older than 90 s), so every machine shows the same board. It refreshes every two seconds. Open it with `/swarm-board`; press `a` / `t` for the tabs and `[` / `]` to page.

When every agent of a role is busy, a delegated task waits in a queue. Queued tasks show as `◌ QUEUED`
(agent `—`, elapsed = time waiting) in the Tasks tab, as `+N waiting` next to that role's capacity in the
Agents tab, as a `◌ Waiting for a <Type>` line in the band above the prompt, and as
`◌ Queued · waiting for a <Type>` on the Agent tool row. Once a slot frees up the task runs as usual and its
detail view notes how long it waited; a task that gives up waiting is marked `FAILED`.

The **agent market** on the [cho-saigon](https://github.com/shiba32132/cho-saigon) backdrop (one stall per slot in the
top-left corner) is drawn by cho-saigon 0.4.0+ itself, from the same `~/.claude/swarm/events.jsonl`; swarm-board no
longer hooks the backdrop.
