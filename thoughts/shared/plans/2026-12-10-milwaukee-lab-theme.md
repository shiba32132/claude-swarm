# Milwaukee Lab theme (swarm-board 0.4.0)

Goal: a second pixel scene theme, `milwaukee-lab` (label "Milwaukee Lab", aliases `milwaukee`, `mil`), built with
the kit per `plugins/swarm-board/docs/THEME-GUIDE.md`: a Milwaukee Tool test lab seen from above, the rooms placed
like an upside-down U around a big red central hall.

## Reference picture (the user's, described)
Isometric-ish top view. Top row, left to right: Drop Test Room, Manual Room, Auto Performance Room, Agent Room
(9 agents). Left column below Drop Test: Wet Room, then Loud Room at the bottom. Right column below Agent Room:
Battery & Thermal Lab, then Torque & Calibration Lab at the bottom. Centre: "Milwaukee Central Hall", a red
floor (Milwaukee red, about #DB011C) edged with a thin yellow line and glass partitions with doors to each room,
a double glass entrance door at the bottom centre with a small "MILWAUKEE CENTRAL HALL" plate. On the hall floor a
big white logo: the italic MILWAUKEE wordmark with a lightning bolt under it, inside a ring of text:
"USER FOCUSED, SOLUTION DRIVEN • SPEED, AGILITY, & URGENCY • CANDID • EXTREME OWNERSHIP • ONE TEAM MENTALITY •
DISRUPTIVE MINDSET • RELENTLESS IMPROVEMENT". Round café tables with people eating/drinking, people chatting,
someone walking with a tablet. Grey concrete rooms, room names on small white plates.
Everyone wears a Milwaukee red shirt; men and women. All tools are Milwaukee red/black.

## Rooms (scene units, 480 x 300; sidebar x 0-97, chat column x 177-405, top bar y 0-16)
Upside-down U: top row y 16 to about 105 (3 | 4 | 5 | 6), left column (2 over 1), right column (7 over 8);
the hall fills the rest (centre, under the chat). Exact cuts are the coder's call; the right side outside the chat
is only ~75 units, so rooms 6-8 may reach into the chat column.
1. Loud Room (bottom-left): 2-3 people with High Torque Impact Wrenches driving bolts into a bolt-plate fixture
   (grey plate, bolt dots), sparks blinking, acoustic-foam walls, ear muffs.
2. Wet Room (middle-left): 2 people cutting concrete blocks with cut-off saws, blue water spray blinking, drain,
   wet floor, ear muffs.
3. Drop Test Room (top-left): 1 person on a ladder/platform dropping a drill that falls to a concrete pad
   (yellow tape) in a loop, 2-3 slow-motion cameras on tripods with a blinking red REC light.
4. Manual Room (top-middle-left): 3 people at workbenches firing an 18Ga brad nailer into wood, lumber stacks,
   ear muffs.
5. Auto Performance Room (top-middle-right): several automated fixtures/robot arms cycling Milwaukee tools,
   1 inspector with a clipboard walking back and forth, ear muffs.
6. Agent Room (top-right): 9 desks, one per roster slot (Lead, Coder 1-3, Researcher, Reviewer 1-2, Tester, UX,
   `ROSTER` in `hooks/register.tsx`), each with a role plate (`<text>`, like marketSvg's labels). Busy agent: seated
   typing on a laptop. Idle agent: desk empty, the agent stands in the hall at a snack/water table eating, drinking,
   chatting (bubbles). Dynamic like today's market: drawn at run time from `busy`.
7. Battery & Thermal Lab (middle-right): thermal chamber with an orange glow blinking, battery packs on shelves,
   1-2 techs, a monitor with a heat map.
8. Torque & Calibration Lab (bottom-right): torque analyser stands, calibration bench, 1-2 techs, chart on wall.

## Decisions
- Logo readability: the chat's text runs over the hall. Day (light mode, dark text): white logo on red. Night (dark
  mode, light text): darker red floor and a dimmed logo/ring (tone-on-tone) so white chat text stays readable.
  Characters keep the kit's 3:1 rule (build prints the ratio); red shirts on the red floor need a dark outline.
- Ring text and room plates use `<text>` (cheap; marketSvg already uses `<text>`); the ring via `textPath`
  (fallback: arcs of rotated `<text>` if the app drops textPath — check in the preview).
- People in rooms over the chat column (4, 5, and any hall people) must step aside in `out` (`hang`/`central`).
- Heads: at least a short-hair man, a long-hair/bun woman, and both with ear muffs (same row count per kind).
- Multi-theme plumbing (THEME-GUIDE step 4): `Theme` gets its own `scenes`, `alt` and agent overlay (cho-saigon's
  market stays top-left; Milwaukee's agent room is top-right, anchored so it is never cropped, e.g. xMaxYMin).
- New sessions still start on cho-saigon; per-session choice unchanged.
- Size budget: backdrop (scene + agent overlay) < 46,000 chars; the build warns at 43,600. Cut detail before people.
- Version 0.4.0: plugin.json, `.claude-plugin/marketplace.json`, "Swarm pane opened (0.4.0)" strings.

## Open (ask the user before push)
- Milwaukee's name, logo and values text are trademarks; the repo is public.
