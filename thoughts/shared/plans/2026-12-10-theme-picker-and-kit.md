# swarm-board 0.3.0: theme picker + theme-building kit

## Phase 1 — theme picker (per session)
- Themes: `cho-saigon` (current look) and `none` (no theme: `$.theme.clear()`). Choice is per session:
  kept in `$.state` (session), NOT `$.store`; every new session starts on `cho-saigon`.
- Never call `$.theme.clear()` at `session.start` or on reload (API doc: it wipes other plugins' theme).
  On reload (session.start runs again) re-apply the session's current choice: cho-saigon → set LOOK; none → do nothing.
- Local desktop: in the BesidePrompt Client (`hooks/shoo.tsx`) a small ▾ picker drawn ABOVE the shoo icon
  (Client elements include Box/Text/Button/Select + onPointer/setState; `surface.post` → `ui.message`).
  Options "Chợ Sài Gòn" / "Không theme". With `none`, the shoo icon hides but the picker stays.
  Hook answers `{ props }` so the Client knows the current theme.
- Cloud (and anywhere): `/swarm-board theme` lists themes + current; `/swarm-board theme <id>` switches
  (`saigon`/`cho-saigon`, `none`; case-insensitive); unknown id → error text listing ids. `/swarm-board shoo` with
  theme none → says there is no market to clear.
- Backdrop hook already passes on another scene; with none nothing is drawn.
- Themes come from ONE registry (id, label, look, scenes...) so Phase 2 can add themes by adding entries.
- Version 0.3.0 in plugin.json, marketplace.json and the "Swarm pane opened (x.y.z)" strings; README updated.

## Phase 2 — theme kit (after Phase 1 lands)
- Split `tools/build-scene.mjs` into `tools/kit/` (generic: grid/sprite drawing, body assembly from parts,
  text-contrast lift/night rules, movement/animation normal/out/back, svg packing, size budget)
  and `themes/cho-saigon/` (palette, characters, outfits, stalls, paths, stories).
- `docs/THEME-GUIDE.md`: how to build a new theme (environment, outfits, actions, registry entry, budget, tests).
- Acceptance: regenerated `hooks/scene.ts` byte-identical to before; all tests pass.
- No sample third theme (user decision).
