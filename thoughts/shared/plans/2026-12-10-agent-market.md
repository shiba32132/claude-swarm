# Agent market corner on the cho-saigon backdrop

## Goal (user, Vietnamese, paraphrased)
A small "agent market" in the TOP-LEFT corner of the cho-saigon backdrop: one stall per swarm slot
(Lead, Coder 1, Coder 2, Coder 3, Researcher, Reviewer 1, Reviewer 2, Tester, UX), each labelled with the
slot name. Busy slot: its seller is away (empty stall). Idle slot: the seller is back at the stall.

## Decisions (user-approved)
- Code lives in `plugins/swarm-board` (this repo). The public cho-saigon repo stays unchanged.
- No swarm data (no snapshot / no agents) or no cho-saigon backdrop -> draw nothing extra.
- Top-left corner, one stall per slot (same rows as the Swarm pane, `ROSTER` in hooks/register.tsx).

## Approach
- swarm-board adds `on('ui.render', { component: 'Backdrop' }, ...)`: only when `e.plugin === 'cho-saigon'`
  and `e.surface` is desktop/mobile; `const base = await next(e)` then return a Box stacking `base` with a
  small absolutely-positioned top-left `Svg` built from the snapshot atom (read($, snapshot)) so it redraws
  when the snapshot updates. Otherwise `return next(e)`.
- Small pure-vector SVG (well under ~20k chars), pixel style matching cho-saigon (see its scene builder,
  github.com/shiba32132/cho-saigon tools/build-scene.mjs, palette C), text labels via SVG <text> or Text.
- Busy/idle per slot: derive from snapshot agents (status, active/capacity, current) the same way the pane does.

## Risks
- Hook order between two user-tier plugins is not documented: if cho-saigon's Backdrop hook runs ABOVE
  swarm-board's, ours is never reached (cho-saigon answers without next). Find out from the API types/docs
  (plugin-authoring skill: types/claude-code.d.ts, reference.md) and report; do not change cho-saigon.
- Backdrop answers allow only Box, Text, Svg, one Shader; SVG restrictions in the Backdrop doc comment.
