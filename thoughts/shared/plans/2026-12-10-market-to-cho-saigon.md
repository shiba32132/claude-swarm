# Move the agent market into cho-saigon, one Svg backdrop

Why: swarm-board's Backdrop hook runs (`/swarm-board` reports `market: 0 busy; backdrop: plugin=cho-saigon …`) but the
app never shows its layer; and cho-saigon 0.3.x lags because its backdrop is a Box tree with several Svg (0.2.0 returned
one `isInteractive` Svg and was smooth).

## Phase 1 (parallel, disjoint repos)

**cho-saigon** (`hooks/register.tsx`, new `hooks/market.ts`, tests, `plugin.json` + `.claude-plugin/marketplace.json` → 0.4.0, README)
- Read `~/.claude/swarm/events.jsonl` (+ `remote-events.jsonl` if mtime < 90 s old) with `$.fs`, as swarm-board
  `refresh()`/`readLog()`/`mergeEvents()` do (`SWARM_HOME` env override, HOME/USERPROFILE fallback); poll every 2 s,
  skip when size+mtime unchanged.
- Busy slots by swarm-board `build()` rules (ROSTER slots: Lead, Coder 1–3, Researcher, Reviewer 1–2, Tester, UX).
- Keep busy list in an atom; update only when the JSON of the list changes (null = no log file → no market).
- Backdrop returns exactly ONE `<Svg isInteractive>`: scene markup + crowd layer + market nested `<svg x=0 y=0>` top-left,
  spliced into one string (≤ 131072 chars). No Box, no `next(e)` children.
- Port `marketSvg()` from swarm-board.

**claude-swarm / swarm-board** (`plugins/swarm-board/hooks/register.tsx`, its test, README, types, version 0.1.12 in both files)
- Remove Backdrop hook, `market` atom, `marketSvg`, `marketSeen`, `backdropSeen`; `/swarm-board` stops reporting market/backdrop.

## Verify
cho-saigon `claude plugin test . && claude plugin validate .`; claude-swarm `npm test` and swarm-board `claude plugin test . && claude plugin validate .`.
New test: Backdrop renders exactly one Svg containing `>Coder 1</text>` with a log, none without.
