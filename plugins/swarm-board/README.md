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

With the [cho-saigon](https://github.com/shiba32132/cho-saigon) theme on the desktop or mobile app, the board also
draws an **agent market** in the top-left corner of the backdrop: one stall per slot, labelled with its name. A
busy agent's stall stands empty with its goods under a cloth; an idle agent's seller is back behind the counter.
With no swarm log, or another theme's backdrop, nothing extra is drawn. cho-saigon draws its scene without
passing it on, so the market only shows when swarm-board's hook runs above it; the order of two plugins of the
same tier is not documented. If the corner does not appear, list `swarm-board` under `prependPlugins` in
`~/.claude/settings.json`, which puts it in the outer `prepend` tier (personal plans only; a Team or Enterprise
plan, or a hosted session, sets that list aside).
