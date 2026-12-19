---
date: 2026-12-19T15:30:00Z
topic: "Audit of claude-swarm (branch claude/modest-ritchie-3h58mz): logic bugs, performance, stability, token cost, doc/code drift"
status: complete
---
# claude-swarm audit

## Question
Find logic bugs, performance and stability problems, and token-cost issues in the dashboard/hook/queue code,
install.js and queue-server, and list every doc vs code inconsistency. Read-only; measurements on synthetic data.

## Summary
1. **perf (high)**: `events.jsonl` is never trimmed, and `buildState()` is **quadratic**. A 10 MB log takes about 0.25 s per statusline render and per `/api/state`. A 100 MB log takes **13 s and 450 MB RSS**. The statusline then never finishes, because Claude Code cancels it on each update, and `server.js` stays pegged.
2. **bug (high, Windows)**: `withLock` can **spin forever** when the stale-lock rename keeps failing. Separately, with `cpid` undefined on win32, a crashed session's agent holds its slot for **6 h**. For `coder` (capacity 1), every later call waits 30 min and is then denied.
3. **bug (medium)**: `read-guard.js` denies Reads of images and PDFs over 256 KB, even with `pages`. Tester/UX screenshots get blocked.
4. **bug (medium, shared queue)**: `GET /events` uses a ts cursor. Late (spooled) events and page splits inside one same-ts batch are never synced to other machines.
5. **token**: the nudge and the transcript parse are cheap. The read guard at 256 KB sits above the Read tool's own ~25K-token cap, so it adds almost nothing. A context-size routing rule is worth adding (wording in T3). 17 doc/code inconsistencies.

## Findings

### P1 [perf, high]: unbounded event log plus quadratic `buildState`
- No trimming anywhere. `lib.append` only appends: `dashboard/lib.js:48`, "fs.appendFileSync(EVENTS, JSON.stringify(e) + '\n');". A grep for `rotat|truncate|trim` in `dashboard/` finds no log rotation. Only the remote copy is capped (`dashboard/sync.js:57-60`).
- Readers of the **whole** log:
  - `allEvents()` → `readEvents()` with `maxBytes = Infinity` (`dashboard/lib.js:55,75`).
  - `buildState(events = allEvents())` (`lib.js:249`) is called by:
    - `statusline.js:11`, once per render;
    - `server.js:16`, once per `/api/state` request. `dashboard/index.html:180` polls this every 2 s per open tab.
  - By contrast, the pane reads only the newest 3 MiB (`plugins/swarm-board/hooks/register.tsx:22,592`), and the hook queue reads the 4 MB tail (`lib.js:137,146`).
- Call frequency of the statusline, from https://code.claude.com/docs/en/statusline:
  - It runs "when a new assistant message arrives", after `/compact`, on permission-mode changes, and so on.
  - "Claude Code debounces updates at 300ms … If a new update triggers while your script is still running, Claude Code cancels the in-flight script."
  - So during an active turn it runs about once per assistant message, at most every 300 ms.
- Growth, measured on the real local log (`~/.claude/swarm/events.jsonl`, 71 lines / 52 KB in 33 min):
  - lead_stop ≈ 1.46 KB, dispatch ≈ 2.8 KB (brief up to 4000 chars, `hook.js:279`), lead_start ≈ 0.2 KB, agent_stop 0.2–1.7 KB.
  - Rough estimate: **~1–3 MB per heavy day**. 10 MB arrives in weeks; 100 MB in months to a year. Nothing ever shrinks it.
- Measured cost. Synthetic log, ~5.5 KB per Lead turn with one worker; generator at `/tmp/claude-0/s/881933984813/scratchpad/gen.js`; Node 22, 4 cores:

  | log | events | statusline wall | RSS | read+parse | buildState |
  |---|---|---|---|---|---|
  | 0 | 0 | 58 ms | 42 MB | – | – |
  | 10 MB | 9.6k | ~250 ms | 111 MB | 49 ms | 102 ms |
  | 100 MB | 96k | **~13 s** | **452 MB** | 397 ms | **13.5 s** |

  The 10× size step costs 55× the time, so the cost is quadratic. A CPU profile (`--cpu-prof`) of `buildState` on the 100 MB log shows where:
  - `buildState` self time 6.6 s. This is the inlined `cancelWaiters` (`lib.js:276-278`), which loops over **all tasks** on every `lead_start`/`lead_stop`.
  - The `runningOn` lambda takes 4.3 s and `slotFor` 1.3 s (`lib.js:267`). `slotHolders` lists grow forever, and each `agent_start` filters them all.
- Consequences at 100 MB:
  - The statusline never renders, because it is always cancelled. Each run still burns up to 13 s of CPU.
  - `server.js` blocks its event loop 13 s per request while polls arrive every 2 s, so it is at 100 % CPU while a tab is open.
  - At 10 MB, about 7 % of one core continuously per open tab, and +250 ms per statusline render.
- Proposed fix (three parts, each independently useful):
  1. **Make `buildState` linear.**
     - Keep a `Map<sid, Set<task>>` of queued tasks, so `cancelWaiters` only touches that sid's waiters, and delete entries on dispatch, timeout or interrupt.
     - In `slotFor`, keep a `Map<slot, count>` of running agents. Update it on agent_start / agent_stop / status change, instead of filtering `slotHolders`.
     - The agents loop `tasks.filter(t => t.agent === name)` (`lib.js:361`) should group once, by agent.
     - Mirror the change in `register.tsx` `build()` if it uses the same pattern (not checked in detail).
  2. **Readers use a tail.** `allEvents(maxBytes = 8 MB)` for the statusline and server, as the pane already does with 3 MiB. Caveat: tasks older than the tail drop off the history.
  3. **Rotate.** At `SessionStart` in `hook.js`, inside `withLock`: if `events.jsonl` is over 32 MB, rename it to `events.1.jsonl`, replacing the previous one. Appenders use `O_APPEND` on a path, so new appends go to the new file. The queue only needs the last ~7 h (STALE_MS + reserve), and the 4 MB tail already limits it.
- Smaller, related:
  - The statusline "$ today" sums `t.cost` of all tasks every render (`statusline.js:14`). After the fixes this is fine.
  - Unpriced models (Sonnet: only Opus is in `DEFAULT_PRICING`, `lib.js:32-34`) count as $0. Documented at README:240.

### P2 [perf, low]: `usageFromTranscript` reads the whole transcript on every Stop / SubagentStop
- `dashboard/lib.js:102`, "text = fs.readFileSync(file, 'utf8');". Called at `hook.js:270` (every Lead turn, filtered by `sinceMs` *after* reading) and at `hook.js:298`.
- Measured:
  - real 1.5 MB Lead transcript: 10 ms;
  - synthetic 20 MB: 52 ms, 81 MB RSS;
  - synthetic 100 MB: 236 ms, 241 MB RSS.
  - All far under the 10 s hook timeout (`install.js:127`).
- Edge case: a transcript over ~512 MB throws ERR_STRING_TOO_LONG. This is caught (`lib.js:102`), so cost/tokens become `null`; the board shows "—" and nothing breaks.
- The work per session is O(turns × transcript): wasteful but cheap.
- Fix (optional):
  - At `UserPromptSubmit`, store the transcript byte size in the state file next to `start` (`hook.js:264`).
  - At `Stop`, read from that offset with `fs.readSync`. This also makes the `sinceMs` filter unnecessary.
  - Stream line-by-line for very large files.

### S1 [bug/stability, high, all OSes but bites on Windows]: `withLock` can busy-spin forever
- `dashboard/hook.js:110-119`: when the lock is judged stale, `stealLock` returns `'raced'` if `fs.renameSync(LOCK, grave)` throws (`hook.js:87`). The loop then `continue`s **without `sleep` and without checking `deadline`**. Only the non-stale branch checks it (`hook.js:120`).
- If the rename fails persistently, the hook spins at 100 % CPU until Claude Code kills it. Causes:
  - Windows EPERM/EBUSY when another process (antivirus, indexer, a reader of `lock/owner`) holds a handle inside the dir;
  - EACCES from a lock dir created by another user or root.
- For `PreToolUse` that kill comes after 1900 s (`install.js:128`): the Lead turn freezes for about 32 min. The file header promises the opposite: "a hook must never freeze the session" (`hook.js:105`).
- Fix: in the stale branch, `if (Date.now() >= deadline) return NO_LOCK;` before `continue`, plus `sleep(20)` after a `'raced'` result. One line each.
- Not reproduced on Windows (no Windows host). The logic path is verified by reading the code.

### S2 [stability, high on Windows]: no Claude-process liveness on win32, so a crashed session's agents hold slots for 6 h
- `hook.js:43`, "if (platform === 'win32') return undefined;". `cpid` is then undefined in lead_start / dispatch / agent_start (`hook.js:265,278,295`).
- `pidAlive(undefined)` returns true (`lib.js:148`, "unknown: assume alive").
- In `queue-core.js:43`, `gone(e)` is therefore only "session_end after it" on Windows. A `running` agent counts busy until `STALE_MS` = 6 h (`queue-core.js:7,68`).
- Scenario: Claude Code is killed, the terminal window closed, or the machine sleeps, while `coder` (capacity 1, `lib.js:23`) runs. No `SubagentStop` and no `SessionEnd` fire (unverified whether SessionEnd fires on window close). Every later `coder` call on that machine then waits `SWARM_QUEUE_MAX_WAIT_S` (1800 s) and is denied, for up to 6 h. The same holds for researcher, tester and ux (capacity 1).
- What does work on Windows:
  - Pending dispatches expire after 60 s (`RESERVE_MS`).
  - Queued waiters use the hook's own `process.pid`, so the check is real (`process.kill(pid, 0)` works on Windows).
  - The lock owner pid is real and the lock has a 10 s age backstop, so the lock is fine.
  - `claude --resume` writes `session_end` (`hook.js:256`) and frees the slots.
- Proposed fixes, in order of effort:
  1. **Resolve cpid on win32.** Hooks run under `cmd /c`, so `process.ppid` is cmd.exe; its parent is Claude Code. Get the grandparent once per hook process, memoised (`hook.js:55`), and only for the three events that record cpid. Options:
     - `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId=<ppid>').ParentProcessId"`, which costs ~0.3–1 s (unverified);
     - `wmic`, which is deprecated.
     - PID reuse on Windows is fast. Store the process creation time as well, if feasible.
  2. **Cheaper alternative.** On hosts without cpid, use a shorter stale limit for a running agent whose sid has written no event for N minutes (e.g. 45 min). Turn this on through `opts.staleMs` (already a function, `queue-core.js:38-40`), as the Worker already does for remote hosts (`worker.js:127`).
  3. Document the limitation and the manual escape (see the I-list): `claude --resume` of the dead session, or deleting the stuck agent's lines.

### S3 [stability, low]: queue reads a 4 MB tail but trusts 6 h staleness
- `lib.js:137` (`QUEUE_TAIL_BYTES`) and `queue-core.js:68`. If more than 4 MB of events land while an agent runs, its `agent_start` falls out of the tail and the slot is silently freed (over-admission).
- At ~1–3 MB per heavy day this needs many parallel sessions, so it is unlikely. With P1 rotation it stays bounded.
- Fix: none needed now. If rotation is added, keep the tail ≥ 4 MB.

### S4 [latency, medium when a shared queue is configured]: every hook call awaits a remote flush
- `hook.js:316`: after **every** hook event (UserPromptSubmit, Stop, Subagent*), `flush(remote)` runs. That is up to `MAX_CHUNKS` (3) POSTs plus `reap`, each with a 2 s timeout (max 3 s, `lib.js:192`). Requests run in sequence and only fail-stop on the first error.
- Typical cost is one round trip per hook. If the server is black-holed (no RST), each prompt and each Stop waits 2 s, or 3 s at the configured max.
- Observed locally: `remote_error … connect ECONNREFUSED 127.0.0.1:<port>` twice in 33 min. That fails fast, so it is cheap.
- Fix (optional): skip the flush on non-queue events after a recent `remote_error`, using a backoff stamp file. Events stay in the spool.

### S5 [bug, medium, shared queue]: `GET /events` cursor by `ts` loses events
- `worker.js:71` returns `since(ts+1).slice(0, 5000)`. `sync.js:39` advances `since = max(ts)`.
- Bug 1. `ingest` stamps a whole batch with the same `now` (`worker.js:92`).
  - If a 5000-event page ends inside such a same-ts group, the rest of the group is skipped forever (`since+1`).
  - This is likely on the 24 h `fresh` pull (`sync.js:15,50`) of a busy queue.
- Bug 2. **Late events keep their old machine time** (`worker.js:92`, `late && t > 0 ? Math.min(t, now)`).
  - Other machines' sync cursors have already passed that ts, so they never pull these spooled events. The dispatches, agent_start and agent_stop of an offline period are missing on every other machine's board.
  - An agent whose `agent_stop` arrived late shows "running" there until 6 h "lost".
- Fix: page by insertion order. Use `SELECT id, body … WHERE id > ? ORDER BY id LIMIT 5000`, return `{events, next: lastId}`, and have `sync.js` keep `cursor` instead of `since`. Keep `ts` only for the 24 h initial window.

### S6 [perf, medium, shared queue]: Worker re-reads and parses a 7 h window on every request
- `worker.js:109` (`admit`) and `worker.js:99` (`ingest`, for `openPids`) both run `this.store.since(now - WINDOW_MS)`. That is a SQL scan plus `JSON.parse` of every event from all machines in the last 7 h, on every `/admit` poll (every 5 s per waiter) and on every hook's `POST /events`.
- Dispatch bodies carry the brief (≤4000 chars).
- With several busy machines this is thousands of events and MBs parsed per request. The exact Durable Object CPU limits and costs were not verified.
- Fix: a Durable Object is single-threaded and long-lived, so keep an in-memory array of the window. Append in `add`, trim by ts, reload from SQL on construct. Optionally strip `brief` before storing (the board pulls it via sync; it could stay in SQL only).

### B1 [bug, medium]: read-guard blocks images and PDFs, and ignores `pages`
- `dashboard/read-guard.js:13`, "if (ti.offset != null || ti.limit != null || !ti.file_path) return;". It checks only offset/limit and byte size.
- The guard denies:
  - a PNG/JPG screenshot over 256 KB (common: tester and ux save screenshots, `agents/tester.md:16`);
  - any PDF over 256 KB, even when `pages` is given.
- The deny reason ("Use Grep … then Read with offset/limit") is wrong for both. Image token cost depends on resolution, not bytes.
- Fix: return early when `ti.pages != null`, or when the extension is an image (`png|jpe?g|gif|webp|bmp`). For `.pdf` without `pages`, say "use `pages`". Optionally also honour `allow_large`.

### B2 [bug, low]: `hook.js` comment and statusline example drift (see I-list); no functional effect.

### T1 [token, low]: lead-reminder nudge
- Measured sizes: `REMINDER` 1347 chars ≈ 340 tokens; `NUDGE` 154 chars ≈ **39 tokens** (`lead-reminder.js:15-26`).
- The nudge is injected as `additionalContext` on every prompt (`lead-reminder.js:73-75`) and then stays in the cached prefix. After 40 prompts that is ~1.6K tokens. Re-read as cache read at $0.20/M, that is about $0.0003 per API call. Negligible.
- The rules appear three times in the Lead context: lead.md (6.3 KB), CLAUDE.md (2.1 KB, also loaded into **every worker**) and REMINDER. CLAUDE.md lines 5-10 ("If you are the main session…") are ~250 tokens per worker spawn that workers skip by instruction.
- Recommendation: keep the nudge; it is cheap, and its value against drift in resumed sessions is the point. Optionally send it every 3rd prompt.

### T2 [token, medium]: read-guard threshold is ineffective at 256 KB
- 256 KB is ≈ 64K tokens of prose / ≈ 70–85K tokens of code (≈3–4 chars per token). Lead's "≈45K" is on the low side.
- The current Read tool already returns "up to 25,000 tokens a call … a longer file comes as its first page, or as an error". This is from the Read tool description in this session; it is a Claude Code behaviour and may change by version.
- So whole-file Reads of files between about 100 KB and 256 KB are already capped by Claude Code. The expensive zone the guard lets through is **~40–100 KB (10–25K tokens per Read)**.
- Fix: default `SWARM_READ_MAX_KB` to **64** (≈16K tokens). Update README:100-102 and `read-guard.js:3`.

### T3 [token, proposal]: add a context-size trigger to routing
- Current routing is by task size only: `agents/lead.md:26-34`, CLAUDE.md lines 6-7, REMINDER. The only context-based rule is the session-length handoff (`lead-reminder.js:61-69`, transcript ≥ 600 KB or ≥ 40 prompts). That rule ends the session; it does not route work.
- Why routing by context pays off:
  - Every token Lead reads stays in its context for the rest of the session. It is billed as cache read on **every later API call**, and it speeds up compaction and handoff.
  - A worker's context is thrown away; Lead gets back a ≤150-word report.
  - Example: 30K tokens read by Lead early in a long session costs ≈ $0.15 cache write, plus 30K × $0.20/M ≈ $0.006 per later call. Over 100–200 calls that is about $0.75–1.35, plus earlier compaction.
  - A cold worker costs its system prompt (~10–15K tokens) plus the same reading, on Sonnet when simple. Sonnet 5.5 prices are not in `pricing.json`, so the exact break-even is unverified.
  - Break-even is roughly "Lead would carry more than ~30K tokens for more than ~30 further calls", which is typical of Lead sessions.
- Proposed wording for `agents/lead.md`, Routing, after line 26:
  > **Context budget**: even for a small change, delegate the *reading* when doing it yourself would pull more than ~30K tokens (~120 KB: many files, long logs, big diffs) into your context, or when the session is already long (the reminder says so): send a `researcher` (`model: "sonnet"` if simple) to locate and summarise with file:line, then make the small edit yourself. Your context is re-read on every later turn; a worker's is thrown away.
- Short form for the REMINDER/NUDGE (`lead-reminder.js:16-17`) and CLAUDE.md line 6:
  > "...small code changes (…), unless doing it yourself would read > ~30K tokens: then delegate the reading."
- Optional code support: in `lead-reminder.js:61-69`, when `kb ≥ SWARM_HANDOFF_KB/2` (default 300), append one line: "Context is large: delegate reading-heavy work." Use transcript size as the proxy; the hook has no real context-token count.

## Inconsistencies (doc vs code / doc vs doc): 17

| # | Where | Says | Code / other doc |
|---|---|---|---|
| I1 | `dashboard/hook.js:254` | "self-update, at most once per 6 h" | `update.js:2,16` `EVERY_MS = 15 * 60e3`; README:158 and `install.js:7` say 15 min |
| I2 | README:241 | change roster: edit `ROSTER` in `dashboard/lib.js` | `lib.js:20-21,39`: the constant is `DEFAULT_ROSTER`, overridden by `~/.claude/swarm/roster.json`; the installed copy is overwritten on self-update (`install.js:70-71`) |
| I3 | `lib.js:20` "Edit roster.json" | roster.json changes names/capacity | the pane ignores roster.json (hard-coded `ROSTER`, `register.tsx:41-50`), so queue and pane disagree after editing it |
| I4 | README:107 "Lead không bị hàng đợi giới hạn" | Lead is never queued | `lib.js:22` gives `lead` capacity 3, so `capacityOf('lead') = 3` and an `Agent(subagent_type:"lead")` call would queue; the board shows "x / 3" |
| I5 | `statusline.js:3` example "○ Reviewer 0/2  ○ Tester" | per-role counts and idle roles | code prints only busy slot names, or "○ swarm idle" (`statusline.js:12-17`) |
| I6 | README:220 (Cấu trúc) | dashboard file list | omits `lead-reminder.js` and `read-guard.js` |
| I7 | README:40,196 "localhost:7777" | fixed port | `SWARM_DASH_PORT` (`server.js:9`, `statusline.js:17`) undocumented |
| I8 | README | – | env vars used in code but undocumented: `SWARM_DASH_AUTOSTART` (`hook.js:253`), `SWARM_HOME` (`lib.js:12`), `SWARM_LOCK_WAIT_MS` (`hook.js:62`) |
| I9 | README:114 `SWARM_QUEUE_POLL_MS` | no limit stated | capped at 10 s (`hook.js:140`) |
| I10 | README:100-102, `read-guard.js:2-3` | guard stops "big file" floods | does not exempt images/PDF `pages` (B1); at 256 KB it sits above the Read tool's own ~25K-token cap (T2) |
| I11 | README:82 "600 KB, khoảng 100K token ngữ cảnh" | transcript KB ≈ context tokens | JSONL transcripts hold metadata and tool results twice (message + toolUseResult); the ratio is **unverified** and likely overstated |
| I12 | `agents/lead.md:16` coder-lite "≤ ~100 lines" | – | `lead.md:29`, CLAUDE.md, README:51: "> ~50 lines, well-specified → coder-lite"; the route for well-specified work over ~100 lines is unspecified |
| I13 | CLAUDE.md "Full rules: `~/.claude/agents/lead.md`" | user-level path | `--project` installs put lead.md in `<repo>/.claude/agents` (`install.js:45,58-62`) |
| I14 | README:178 "Bảng swarm … ở mọi phiên cloud" | board in cloud sessions | README:199 "Pane Swarm không hiện trên web"; the two contradict for web cloud sessions (which is true: unverified) |
| I15 | README:117 "Phiên được resume … agent của tiến trình cũ được tính là đã dừng" | holds generally | on Windows, a *crashed* (not resumed) session's agents hold slots 6 h (S2); README:201-202 (Windows limits) does not mention it |
| I16 | `register.tsx:626-627` (pane) | max wait = `SWARM_QUEUE_MAX_WAIT_S` | lib caps it at 1850 s (`lib.js:139-142`); pane and dashboard disagree for values > 1850 (code vs code) |
| I17 | README:139-141 "trả lời chậm quá 2 giây … không bao giờ treo phiên" | – | true for admission, but every hook call also awaits a flush of up to 3 chunks plus reap (S4): worst case ≈ 8 s per hook, under the 10 s timeout |

## Open questions / not verified
- No Windows host available. S1 (rename failure modes) and S2 (whether SessionEnd fires on window close, PowerShell cost) were derived from the code and not reproduced.
- Durable Object CPU and cost impact of S6 not measured.
- The transcript-KB to context-token ratio (I11) was not measured.
- `register.tsx` `build()` was not profiled. It reads only 3 MiB, so the quadratic issue there is bounded.
- The token estimates use ≈4 chars per token (no tokenizer run).
- I could not inspect the proxy environment (blocked); the source of the local `remote_error` ECONNREFUSED lines is unknown.

## Recommended order of fixes
1. **S1**: add a deadline and sleep in the `withLock` stale branch. Two lines, and it removes a 32-min freeze.
2. **P1 (a)**: make `buildState` linear (cancelWaiters by sid; running count per slot). Add a regression test with ~50k synthetic events under 1 s.
3. **P1 (b, c)**: tail-read in `allEvents` (8 MB), and rotation at SessionStart under the lock.
4. **B1 + T2**: read-guard exempts images and `pages`, PDF-specific message, default 64 KB.
5. **S2**: Windows cpid via the grandparent (or the shorter-stale fallback); document the limitation.
6. **S5**: id cursor for `GET /events` / `sync.js`.
7. **T3**: add the context-budget routing rule to lead.md, REMINDER and CLAUDE.md. Keep it in sync with README "Cách Lead tự phân việc".
8. **S6, S4, P2**: Worker in-memory window; flush backoff; incremental transcript read.
9. Docs: fix I1–I17. Bump the swarm-board version only if `register.tsx` changes (I3/I16), per `.claude/CLAUDE.md`.
