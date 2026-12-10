# Handoff: claude-swarm (2026-12-10, part 4)

Repo github.com/shiba32132/claude-swarm; main at e401c24 (PR #12 merged; e401c24 = user's own commit enabling the
cho-saigon theme in `.claude/settings.json`). swarm-board 0.1.8 (unchanged). `npm test`: 89 pass.
Checks (.claude/CLAUDE.md): `npm test`; plugin: `cd plugins/swarm-board && claude plugin test . && claude plugin validate .`.
Worker https://swarm-queue.shiba32132.workers.dev unchanged (deployed from d5f3d68; #12 needs no redeploy).

## Done (part 4, PR #12)
- dashboard/sync.js: idle backoff — wait doubles 10 → 20 → 40 → 60 s while no new remote events and local log
  untouched; any change → back to SWARM_SYNC_MS. Idle machine ~1.5k req/day (was ~8.6k). Unit test only (nextWait);
  not yet checked live against the deployed queue.
- README: denied/resume (#11), self-update 15 min (was "6 h"), cloud setup script pulls on reused containers,
  sync request budget, known gaps (background task of a finished subagent holds no slot; user-dialog denial may
  only free the slot after 60 s RESERVE_MS). LEARNINGS 6-hour → 15 min.
- This container's /tmp/claude-swarm updated to main by hand.

## Open
1. Live check of the backoff: on a machine with remote.json, watch `~/.claude/swarm/remote-events.jsonl` mtime gaps
   grow to ~60 s when idle and drop to ~10 s after a hook event.
2. Laptop vs cloud slot trial — user chose to SKIP for now (only proven cloud↔cloud). Recipe in handoff-3.
3. ECONNRESET retry in lib.remoteRequest: only if `remote_error` ECONNRESET shows up (none seen; a POST retry
   could double-ingest events).
4. A peer session asked to install plugin cho-saigon in this cloud session; user never answered (not installed).
   The user has since committed e401c24 enabling it via project settings.

## Decisions
- Multi-user: each user's install is local to their ~/.claude; the shared queue needs the owner's token (401
  otherwise), so other users never share agents/queue. They do pull code updates from this repo (fork or
  SWARM_AUTO_UPDATE=0 to opt out).
- Long-poll for /events ruled out: DO duration billing + Worker redeploy.
Constraints: reply in Vietnamese; Lead light mode; docs vs code → follow code, list inconsistencies; never put
tokens in chat/repo/commits; allowMerge false; deploy only with the user's go-ahead.

## Update (same day)
- Open #1 DONE: live check in a cloud container against the deployed queue — pull gaps 11, 20, (10 reset on a remote
  event), 20, 41, 60 s; after a local hook event at t=150 the next pull reset to 10 s, then 20 s. No remote errors.
  Note: sync exits at start if the local log is older than IDLE_MS (touch events.jsonl to test). README now says the
  first event after an idle stretch can take up to 60 s to show on other machines.
