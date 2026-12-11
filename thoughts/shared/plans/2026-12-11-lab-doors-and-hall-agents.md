# Milwaukee Lab: people use doors, idle agents in the hall (2026-12-11)

User report (on the desktop app, milwaukee-lab):
1. When chat text appears (mode `out`), people now walk to the two edges straight through walls and pile up on
   the Wet/Loud rooms and the Torque lab (render: SCENE_OUT of hooks/scene-milwaukee-lab.ts). They must instead walk
   through a door into a room, any room except the agent room, and stay visible inside it. `back` reverses that.
2. In `normal` mode too, staff should walk into rooms through doors, and the room should then show the extra person.
   Today the door-to-door walkers (stories.mjs, end of stories()) just vanish when they reach a door.
3. The idle-agent cluster at the snack nook covers a room. Cause: labSvg (hooks/register.tsx ~250-280) draws with
   preserveAspectRatio="xMaxYMin slice" while the scene is "xMidYMid slice", so on the user's pane the overlay
   is offset from the scene and the nook's agents sit on the Battery lab. User wants idle agents to hang out in the
   red hall instead. User decision: in `out`, idle agents walk through the agent room's door (gap in its bottom wall,
   scene x 430-442, y ~104) back into the agent room and stand beside their own desk (busy ones sit typing, as now);
   `back` reverses it.

## Design
- Staff refuges: Wet, Loud, Drop Test (manual-room people can use the drop|manual side door, rooms.mjs walls()),
  Battery & Thermal, Torque & Calibration. Not the agent room, not the hall, not the entrance. Doors: rooms.mjs
  walls() `doors` list. Routes are hand-authored per person in stories.mjs (waypoints: start -> in front of a door ->
  through it -> a free spot in the room), spread so no room is crowded and nobody stands on furniture or another
  person; both floor plans (EVEN and SIDEBAR, layout.mjs) must work.
- Kit: give central()/hang()/stroll() (tools/kit/motion.mjs) an optional route option used in out/back; without it
  behaviour and output stay exactly as now, so cho-saigon's generated scene stays byte-identical.
- Normal-mode walkers loop: hall -> door -> visibly inside a room for a while -> back out -> ... ending where they
  started (no teleport, no vanishing at a door).
- Agents overlay: align with the scene (same viewBox/aspect anchoring as the scene, coordinates = scene units).
  labSvg gets the mode: normal = idle agents in small groups in the hall (not on tables, logo text, walkers' paths,
  or the café people), out = walk via the agent-room door to beside their desk, back = reverse (SCENE_MS 2500).
  The nook snack table may stay as scenery or go; nobody idle should stand over a room.
- Budget 70,000 chars per lab variant per mode (build-scene.mjs enforces); cho-saigon untouched.
