# Plan: one swarm queue for every session (laptop + cloud) on Cloudflare

Goal (user, 2026-12-10): all agents are shared by every session on every machine. If session A uses an
agent, session B takes another free slot of the same role or waits in the queue. Never route work to a
different role because one is busy (hard -> wait for `coder`; simple -> free `coder-lite` or wait).
Today the queue is per machine: `dashboard/hook.js` admit() + `dashboard/lib.js` queueState() over
`~/.claude/swarm/events.jsonl` with a mkdir lock. Each cloud session is its own container, so cloud
sessions share nothing with each other or with the laptop.

Decision: Cloudflare Workers + one Durable Object (SQLite), free plan, `https://<name>.<sub>.workers.dev`.
No VM, no domain. (User has a Cloudflare account; Oracle dropped.)

## Design
1. `queue-server/` — Worker + Durable Object `SwarmQueue` (single instance, idFromName('global')).
   - Auth: `Authorization: Bearer <SWARM_QUEUE_TOKEN>` (wrangler secret); constant-time compare; 401 otherwise.
   - `POST /events` — append a batch of hook events (same JSON as events.jsonl, plus `host`). Keep ~7 days.
   - `POST /admit` {ev} — the admit step done atomically in the DO (DOs run one request at a time:
     replaces the mkdir lock): returns `{go:true}` (writes `dispatch`) | `{wait:true, busy, cap, ahead}`
     (writes `queued` once) | `{deny:msg}` after max wait. Client polls every 5 s (SWARM_REMOTE_POLL_MS).
   - `GET /events?since=<ts>` — for the pane (phase 2).
   - Roster/caps come from the client's `ev.cap` (the roster file stays the source of truth on each machine).
2. Share the queue logic: move the pure parts of `lib.js` (queueState, sidMarks, takeDispatch, capacity
   math) into `dashboard/queue-core.js` (no fs/process), taking `alive(e)` as a parameter. lib.js and the
   Worker both import it, so local and remote queues behave identically. Existing tests must still pass.
3. Liveness across machines: a server cannot test pids of another host.
   - Every event carries `host` (stable id from `~/.claude/swarm/host-id`).
   - On each hook call the client checks the pids (cpid/pid) of ITS OWN host's open entries (from the
     admit/events reply) and posts `proc_gone` for dead ones; server treats those as gone.
   - Other hosts' entries: SessionEnd/agent_stop as today; otherwise a remote stale limit
     (SWARM_REMOTE_STALE_MS, default 2 h) instead of 6 h. Windows has no cpid -> relies on SessionEnd + stale.
4. Client (`dashboard/hook.js` + `lib.js`): remote mode when `~/.claude/swarm/remote.json`
   `{url, token}` exists or env `SWARM_QUEUE_URL` is set. Mirror every event to `/events` and use
   `/admit` instead of the local lock. Any network error or > 2 s reply -> fall back to the LOCAL queue for
   that call (never freeze, never fail the session) and log `remote_error` locally. Local events.jsonl is
   still written, so the local pane keeps working.
   - Cloud sessions: no token in files — the agent proxy injects it (network secret on host
     `<name>.<sub>.workers.dev`, Authorization: Bearer). `remote.json` holds only the url there.
5. install.js: `--queue-url <url>` and `--queue-token <t>` write remote.json (token file mode 0600 where
   supported). Windows rules from .claude/CLAUDE.md apply (absolute node.exe, unquoted cmd /c paths).
6. Deploy: `queue-server/wrangler.toml` + README steps (`npx wrangler deploy`, `wrangler secret put
   SWARM_QUEUE_TOKEN`). Lead deploys from the cloud session with a Cloudflare API token via
   request_credential (never in chat or the repo).

## Phases
- P1 (coder): queue-core extraction + Worker/DO + client remote mode with fallback + install flags + tests
  (Worker logic unit-tested in node against queue-core; client tested against a local http stub:
  admit go/wait/deny, timeout -> local fallback, proc_gone reaping). No pane changes.
- P2 (Lead): deploy, set secret, add host + network secret to the cloud environment, rerun install on
  laptop; trial: laptop session + cloud session each call `coder` at once -> one queues.
- P3 (later, optional): pane reads `/events` to show all machines.

## Risks
- Free plan: 100k DO requests/day; polling 5 s ~ 360 req per 30 min wait. Fine for one user.
- Slot leaks from crashed remote sessions until stale (2 h). Acceptable; pane will show them.
- Token leak = anyone can fill the queue (no code execution). Rotate with `wrangler secret put`.
