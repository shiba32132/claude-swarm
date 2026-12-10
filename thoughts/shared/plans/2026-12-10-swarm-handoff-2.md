# Handoff: claude-swarm (2026-12-10, part 2)

Repo github.com/shiba32132/claude-swarm; main at cd630e1 (PRs #7, #8 merged; none open). swarm-board 0.1.6.
Checks (.claude/CLAUDE.md): `npm test` (78 pass on main).
User laptop: Windows, no admin, Node at %LOCALAPPDATA%\nodejs\node.exe, repo at %USERPROFILE%\claude-swarm, no `claude` on PATH.
Network: laptop netcheck 8/8 OK, no proxy, no HTTPS inspection (run again from the office network to be sure).

## Done today
- #7: subagent hand-backs (`<agent-message from=`) no longer logged as lead_start (they faked Lead tasks and
  let a queued Agent call run without a slot); Lead rule: a busy role never changes routing; reviewer cap = 4.
- #8: shared queue for all machines: Cloudflare Worker + SQLite Durable Object (`queue-server/`), client
  remote mode with local fallback (`dashboard/hook.js`, `lib.js`, `queue-core.js`), install `--queue-url`.
  Plan: thoughts/shared/plans/2026-12-10-shared-queue-cloudflare.md (P1, P2 done; P3 = pane shows all machines).
- Deployed: https://swarm-queue.shiba32132.workers.dev (Worker secret SWARM_QUEUE_TOKEN; user keeps the token).
- Cloud env "Default": host allowed; network secret "Swarm queue token" (proxy adds Bearer, no token in files);
  setup script now runs `install.js --queue-url https://swarm-queue.shiba32132.workers.dev`.
- Laptop: user ran `install.js --queue-url ...` with SWARM_QUEUE_TOKEN (remote.json); needs a full app restart.

## Open (one topic each)
1. Final trial: start a NEW cloud session (proves the setup script; check ~/.claude/swarm/remote.json has the url)
   and, at the same time, a laptop session; both delegate a trivial `coder` task ("reply OK, no tools").
   The later one must show `queued` until the first finishes. Evidence: `grep '"ev":"queued"\|remote_error'
   ~/.claude/swarm/events.jsonl`. Don't hold a fake slot from your own session: the hook blocks your turn.
2. Watch `remote_error` ECONNRESET: seen once after ~20 min of /admit polling through the cloud proxy; it fell
   back to the local queue (fail-open), so the call ran without a shared slot. If it repeats: retry once on
   ECONNRESET / fresh connection per request in lib.remoteRequest.
3. Lead model row: pane showed Sonnet while the user picked Opus (row = last Lead turn of ANY session). Ask the
   user to read the model of the newest Lead task of the Opus session in the Tasks tab.
4. Confirm the "coder" ~$40 duplicate rows are merged (fix in 0.1.3).
5. netcheck.js on branch claude/netcheck-1796864854 (ff43af0, tested, 1 test): no PR yet; ask the user.
6. Optional P3: pane reads GET /events to show all machines. Cloud secret "Cloudflare claude-swarm-deploy"
   (api.cloudflare.com, token expires in 30 days) can deploy again: CLOUDFLARE_API_TOKEN=proxy-injected
   CLOUDFLARE_ACCOUNT_ID from the user's dashboard URL, `npx -y wrangler@4 deploy` in queue-server/.

## Decisions / ruled out
- Cloudflare Workers + DO instead of Oracle VM (no VM to be reclaimed when idle, no domain, free plan).
- Hard work waits for `coder`; simple work takes a free `coder-lite` or waits; never another role.
- The session cannot merge or force-push; one PR per fix, the user merges on GitHub.
Constraints: reply in Vietnamese; Lead light mode; docs vs code → follow the code, list each inconsistency;
never put tokens in chat, repo or commits.
