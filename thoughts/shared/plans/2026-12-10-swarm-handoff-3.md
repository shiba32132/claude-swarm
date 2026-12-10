# Handoff: claude-swarm (2026-12-10, part 3)

Repo github.com/shiba32132/claude-swarm; main at d5f3d68 (PRs #9, #10, #11 merged; none open). swarm-board 0.1.8.
Checks (.claude/CLAUDE.md): `npm test` (88 pass on main); plugin: `cd plugins/swarm-board && claude plugin test . && claude plugin validate .`.
Worker https://swarm-queue.shiba32132.workers.dev redeployed from d5f3d68 (version 4f399741-a36b-4167-b3ca-c3f191c0a7ff).
User laptop: Windows, no admin, Node at %LOCALAPPDATA%\nodejs\node.exe, repo at %USERPROFILE%\claude-swarm, host VNLT02397-04330a41.

## Done today (part 3)
- Cross-machine queue proven between two cloud VMs (vm-8241372d held coder 03:47:35 UTC; vm-508fc69c `queued` 03:48:11,
  got the slot 1 s after release; FIFO with a third call). Not yet tried laptop vs cloud.
- #9 netcheck.js. #10 one board for all machines: dashboard/sync.js (one per machine, started by hook.js) pulls
  GET /events every 10 s into ~/.claude/swarm/remote-events.jsonl; lib.allEvents()/pane merge it (stale > 90 s → local only).
  Laptop verified: remote-events.jsonl written, plugin 0.1.8 not yet confirmed there (0.1.7 added).
- #11: PermissionDenied hook logs `denied` (classifier-denied Agent calls no longer hold a slot); resumed agents no longer
  take another call's dispatch; Lead model row = pane's own session ($.session.id()), web dashboard shows "—";
  self-update every 15 min (was 6 h).
- Cloud env "Default" setup script now `git pull --ff-only` when /tmp/claude-swarm exists (unproven until a fresh container).
- Deploy recipe: account id from `curl -s https://api.cloudflare.com/client/v4/accounts` (proxy adds token), then in
  queue-server/: `CLOUDFLARE_API_TOKEN=proxy-injected CLOUDFLARE_ACCOUNT_ID=<id> npx -y wrangler@4 deploy`
  (sparrow.cloudflare.com 403 = telemetry, harmless). Cloudflare token expires ~2027-01-09.

## Open (one topic each)
1. Laptop vs cloud slot trial: hold `coder` from one side (user must approve a long foreground wait; a bare `sleep` is
   blocked and run_in_background frees the slot), start a coder on the other; expect `queued`. Evidence: remote GET /events.
2. Reused cloud containers keep an old install until self-update (now 15 min, from 0.1.8 on). Old containers still on
   6 h: `git -C /tmp/claude-swarm pull --ff-only origin main && SWARM_SKIP_PLUGIN=1 node /tmp/claude-swarm/install.js --queue-url <url>`.
3. Known gaps: slot not held while a subagent's background task runs (no owner info in SubagentStop); a denial in the
   user's own permission dialog may not fire PermissionDenied (expires after 60 s).
4. README does not describe #11 behaviours (denied, resume, Lead model per session) nor sync.js limits.
5. Watch `remote_error` ECONNRESET (not seen today); if it repeats, retry once in lib.remoteRequest.
6. DO request budget: sync ~8.6k req/day per active machine + /admit polling; free plan 100k/day.

## Decisions / ruled out
- Pull remote events in node (sync.js) not in the pane: one Windows-safe implementation via lib.remoteRequest.
- Never force-push; branch restarted from main only when its remote holds merged history (plain ff push).
- allowMerge false: the user merges on GitHub; deploy only with the user's go-ahead.
Constraints: reply in Vietnamese; Lead light mode; docs vs code → follow the code, list each inconsistency;
never put tokens in chat, repo or commits.
