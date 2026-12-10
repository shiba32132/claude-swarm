# Fold the cho-saigon theme into swarm-board; drop pick-up

User decision (2026-12-10): drop the pick-up/put-down cast; move cho-saigon into the claude-swarm repo as part of
the swarm-board plugin, so one plugin owns theme + backdrop + market + pane. Goal: market shows top-left, no lag.

## Scope (one plugin: plugins/swarm-board, version 0.2.0 in plugin.json + root marketplace.json)
- Port from /home/user/cho-saigon (origin/main a8367b8, 0.4.0): look (colors via make-colors.js + palette.js,
  calico-cat UserMessage style, BASE fallback), scene (hooks/scene.ts + generator tools/build-scene.mjs), mode
  out/back/normal + shoo button, Backdrop = ONE `<Svg isInteractive>`.
- Drop: crowd.ts, ui.pointer hook, CAST/CAST_CSS (generator too), cast tests, cho-saigon's own log reader
  (market.ts): busy slots come from swarm-board's own build()/snapshot.
- Market: restore marketSvg (git show c01f92d:plugins/swarm-board/hooks/register.tsx), `market` atom updated only
  when the busy list changes; spliced into the scene string before its closing `</svg>`.
- One AbovePrompt render: existing running-agents band + shoo button.
- /swarm-board reports version, market (busy / no log), last backdrop drawn (surface, scene, chars), message styles on/off.
- Cloud install: .claude/settings.json + root README setup script install swarm-board@claude-swarm from
  shiba32132/claude-swarm instead of cho-saigon. install.js untouched.

## Verify
`npm test`; `cd plugins/swarm-board && claude plugin test . && claude plugin validate .`.
Tests: Backdrop is exactly one Svg; contains `>Coder 1</text>` with a log, not without; ≤131072 chars worst case;
theme.set called on session.start; shoo clears and returns.
