# Building a scene theme

A theme's scene is the pixel-art backdrop behind the chat (cho-saigon's market). It is generated ahead of time by
a small Node script into a TypeScript module in `hooks/`; the mod only imports the strings. The generator is split
in two:

| Where | What |
|---|---|
| `tools/kit/` | the harness, the same for every theme |
| `themes/<id>/` | one theme's art and stories |
| `tools/build-scene.mjs` | the entry: `node tools/build-scene.mjs [id]` (default `cho-saigon`) |
| `themes/milwaukee-lab/trace-logo.py` | milwaukee-lab only: traces the hall logo from a picture into `logo-paths.mjs` (run by hand; the build only reads the result) |

Nothing in `tools/` or `themes/` ships to the app at run time; only the generated `hooks/<file>.ts` does.

## Concepts

**Scene units.** Every scene is drawn in a 480 × 300 view (`kit/scene.mjs`), scaled to cover the window. The app's
sidebar covers about x 0–97 and the chat column about x 177–405, so keep fixed scenery (stalls, props) at the sides
and only people in the middle. y 0–36 is a good strip for a road or a horizon; the agents' corner (cho-saigon's market top-left, milwaukee-lab's agent room top-right) takes the
corner (see below).

**Character rows and the palette.** Sprites are rows of characters, one character per pixel, `.` or space for empty:

```js
grid(['.kk.', 'kggk', '.kk.'], {}, -2, -1)   // rows, extra colors, x and y offset
```

Each character is looked up in the row's own map first, then in the theme's palette (`usePalette({ k: '#2a1c14', … })`,
`kit/svg.mjs`). `grid` packs every run of one color into a single stroked `<path>`, and `grids([...])` draws several
sprites as one path per color. `rect`, `disc` (a squashed, optionally striped disc: parasols, pots), `at(x, y, svg,
flip)` and `cls(class, svg)` place things without adding needless `<g>`s.

**Parts and outfits.** `people({ palette, adult, kid, usual })` (`kit/body.mjs`) draws every body once in `<defs>`
from parts: heads (front and back rows per head kind: `hair`, `hat`, `bun` in cho-saigon), a torso, shorts or a dress
hem, and two leg frames; a kid has its own smaller set. Parts stack bottom-up (legs, hem, torso, head), centred on
x 0 with the feet on y 0. Limits: the hem (shorts or dress) is one row, every head kind has as many rows as the
first one, and the kid is the only second body size (`h`, the height, is worked out from the rows).
In the rows, `t`, `l` and `a` are the outfit colors (top, legs, hair): they become `var(--t)` etc., so one drawing serves everyone; other `var(--x)` colors in rows get a stroke rule only for `--u` and
`--v` (`.U`, `.V`, set by the drawing's wrapper: cho-saigon's parasols), so name any other one in `css.day`, e.g.
`.W{stroke:var(--w)}`. `who(kind, top, legs, hair, dress)` then gives a person: `kind` is a head kind, or `'kid'`
for a kid; `top`, `legs` and `hair` are hex colors (legs and hair default to `usual`); `dress` is a boolean (adults
only). It returns `fw`/`bw` walking (front/back), `fs`/`bs` standing, `top` (head and torso, for riders), `sit(stool)`, `wrap(svg)`
(sets the colors) and `style`. `still(p, x, y, flip)` and `seated(p, x, y, flip, stool)` place them. Animals and
other characters are plain sprites wrapped in `pp()` so the night rule can dim them; `legs(frames, map, x, y)` gives
any sprite walking legs.

**Contrast with the chat's text.** Text runs over the scene, so every color a character wears stays at least 3:1
from the chat text (`kit/color.mjs`): by day dark colors are lifted toward white (`lift`, baked into the art; draw
characters with `lifted(palette)`), at night light colors are dimmed by generated CSS (`nightRules`). The build
prints the worst ratio; both must read 3.00 or more. Scenery (ground, stalls) is not lifted: it sits behind and
away from the text.

**Movement.** `kit/motion.mjs` turns tracks into shared CSS animations:

- `actor({ track, dur, delay, front, back, shows, once })`: a track is `[percent, x, y, facing]` points, facing
  `'r'`, `'l'` or `'u'` (walking away, drawn from behind). `shows` are `[svg, [[from%, to%], …]]` things that pop up
  over the actor (speech bubbles, a held bill).
- `walker(person, opts)` is an actor with the person's walking poses; `opts.carry` is held, turning with them.
- `blink(svg, windows, dur)` shows something only in some windows of a loop; `bob(svg)` bobs it; `anim(rule, frames)`
  is the raw form (`@` in the rule stands for the keyframes' name).
- `bubbles(icons)` draws white speech bubbles with 5 × 3 icons (rows of palette characters) for `<defs>`;
  `bubble(name, h)` already sits just above the head of someone `h` units tall (default 12, cho-saigon's adult; pass
  `p.h`), so place it at the person's feet: `at(x, y, bubble('ask'))`, or in an actor's `shows`.

**Modes: clearing the middle for the chat.** Each scene is built three times: `normal` (the day goes on), `out`
(whoever is in the middle walks off to the side edges and waits) and `back` (they walk home), `OUT_DUR` (2.5 s)
each. The mod switches mode while text appears. A theme only has to route anyone who crosses the middle through
the kit: `central(make, opts)` does the normal story `make(opts)` in `normal` and the walk aside otherwise.
Shortcuts: `stroll(p, from, to, speed, delay)` walks a straight line forever at `speed` units per second, `delay`
seconds into its loop (negative starts it part-way, so walkers don't bunch up); `hang(p, x, y, facing, svg)` is for
someone who stays put: `svg` is their whole drawing in `normal` (e.g. `still(p, x, y)` plus bubbles), not an overlay,
and in the other modes the kit walks `p` aside from x, y. Instead of walking to the edges, `opts.route` (central) or
hang's last argument takes someone along points `[x, y]` (the last may add a facing): `out` walks it from where the
normal loop starts them, `back` walks it home; milwaukee-lab routes its crew through doors into side rooms. Import `MODE` from `kit/motion.mjs` to drop props that make no sense while the crowd is away (cho-saigon drops the skipping rope).

**The agent market corner.** `hooks/register.tsx` (`marketSvg`) draws a stall per agent over the scene's top-left
corner (99 × 94 units from y 16) using drawings the theme must provide with fixed ids: `mst` (the stall), `mi`
(seller and goods), `mb` (goods under a cloth), `mbuy` and `mlook` (shoppers), plus their CSS (`mq`, `mw`, `mh`,
`m1`–`m4`). List those ids in the theme's `keep` so they survive the id shortening. Keep the corner free of
scenery; the left crowd waits under it in `out`. A theme may draw its agents its own way: milwaukee-lab's `labSvg`
draws an agent room over the top-right corner (150 × 89 units from x 330, y 16, sliced `xMidYMid` like the scene so it
sits on it, in scene units; a narrow pane crops it as it crops the scene) from `ldk` (desk and plate), `lpt` (laptop),
`lw0`–`lw3` (an agent typing), `li0`–`li3`/`lb0`–`lb3` (idle agents chatting in the hall, facing us or from behind) and
`la0`–`la3`/`lv0`–`lv3` (an agent walking, coming or going), with their CSS (`lt`, `lu`, `l1`–`l3`, and `lm`, `lp`,
`lr` for a walk); see `themes/milwaukee-lab/lab.mjs`. It gets the mode: in `out` the idle agents walk through the room's
door to their desks, in `back` back to the hall.

**Floor plans.** The mod cannot tell whether the desktop sidebar is open, so a theme that wants both an even layout and
one that keeps clear of the sidebar ships each as its own theme from one set of art: milwaukee-lab's `layout.mjs` holds
the walls and each room's x offset (`EVEN` for milwaukee-lab, `SIDEBAR` for milwaukee-lab-sidebar), its `index.mjs`
exports `lab(id, layout)`, and `themes/milwaukee-lab-sidebar/index.mjs` is two lines. People routed through
`central`/`hang`/`stroll` get the offset in their coordinates (the kit walks them aside by absolute x); everything else
is moved with `at(dx, 0, …)`.

**Size budget.** The backdrop (a scene plus the agent market, about 2,300 characters) must stay under 46,000
characters, since desktop rewrites a still scene at up to twice its length (`hooks/register.test.tsx`). The build
warns when a scene passes 43,600. A theme may set its own `budget` (the build then warns at the same share of it, and
the test's `BUDGETS` table names it): milwaukee-lab's 70,000 (both floor plans) is an experiment. The 46,000 rule came from desktop
holding a heavy scene still (no animation), so a bigger budget must be checked on the desktop app before it is trusted. To save room: draw each body or thing once in `<defs>` and `<use>` it, prefer
`grids` over many `grid`s, and reuse animations (identical rules share one class).

## Adding a theme

1. **Folder.** Create `themes/<id>/`. cho-saigon's split is a good template: `palette.mjs` (`usePalette`, `lifted`),
   `characters.mjs` (`people(...)`, animals, small things, `bubbles(...)`), `stalls.mjs` (ground and fixed
   scenery), `stories.mjs` (who moves where), `market.mjs` (the agent-market kit), `index.mjs` (the theme object).
   Import `palette.mjs` first: sprites drawn at load time need the palette.
2. **Theme object.** `themes/<id>/index.mjs` exports by default:
   ```js
   { id, file: 'scene-<id>.ts', about: 'what normal shows', draw: () => svg,
     defs: '<g id=…>…</g>…', keep: ['mst', …], css: { day, night, extra }, budget: 46_000 /* optional */ }
   ```
   `draw` returns the scene's body, back to front; `defs` holds the theme's own reusable drawings (people and poses
   are added by the kit); `css.day`/`css.night` style the scenery classes (`.bg` is required: it fills the edges of
   wide windows), `css.extra` is the market kit's CSS.
3. **Build.** `node tools/build-scene.mjs <id>` writes `hooks/<file>` exporting `SCENE_MS`, `SCENE_NORMAL`,
   `SCENE_OUT`, `SCENE_BACK`, and previews in `tools/preview-<id>-<mode>.svg` (ignored by git; open them in a
   browser, in light and dark mode). Commit the generated file; never edit it by hand.
4. **Registry.** In `hooks/register.tsx`, import the new scene module and add an entry to `THEMES`
   (`{ id, label, aliases, look, base, scene }`). `base` and `look` are the theme's own `ThemeSetArgs`, made like
   cho-saigon's `BASE` and `LOOK`: `base` is its colors (from `makeColors` and a palette like `hooks/palette.js`'s
   `DEF`) plus its `backdrop`; `look` is `base` plus `style` (fonts, the message bubble), used when the app takes it. The `label` is what the ▾ picker and `/swarm-board theme` list show;
   `aliases` are short names the command accepts. `scene` is what its Backdrop draws: `modes` (the three scenes),
   `alt` (their alt texts), `agents` (the agents' overlay, a function of the busy slots, like `marketSvg`) and
   `agentsAlt`. The backdrop's scene name (`base.backdrop.scene`) is the theme's id; `backdrop()` draws the session's
   theme and passes any other scene on.
5. **Tests** (`hooks/register.test.tsx`): add the theme to the backdrop budget test's `BUDGETS`, test its agents' overlay, check the picker and
   `/swarm-board theme <id>` list and switch to it, and that its backdrop shows the agent market. Run
   `claude plugin test .` and `claude plugin validate .`, and bump the plugin version (plugin.json, the repo's
   marketplace.json and the version strings).

## A minimal theme

```js
// themes/park/index.mjs
import { at, rect, usePalette } from '../../tools/kit/svg.mjs'
import { lifted } from '../../tools/kit/color.mjs'
import { bubbles, bubble, people, who, still } from '../../tools/kit/body.mjs'
import { blink, stroll } from '../../tools/kit/motion.mjs'

const C = usePalette({ k: '#222222', s: '#e2a676', M: '#a0402a', z: '#ffffff', G: '#5aa84a', u: '#3b6fb5', d: '#3a3550' })
const head = ['...aaaa...', '..aaaaaa..', '..aasssa..', '..assksk..', '..asssss..', '...ssMs...']
const back = ['...aaaa...', '..aaaaaa..', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '...ssss...']
people({
  palette: lifted(C),
  adult: { heads: { hair: [head, back] }, torso: ['..tttttt..', '.stttttts.', '.stttttts.'], shorts: ['..llllll..'],
    dress: ['..tttttt..'], legs: [['..ll..ll..', '..kk..kk..'], ['...llll...', '...kkkk...']] },
  kid: { head: ['..aaaa..', '.aaaaaa.', '.asksks.', '..ssMs..'], back: ['..aaaa..', '.aaaaaa.', '.aaaaaa.', '..ssss..'],
    torso: ['.tttttt.', 'stttttts'], shorts: ['.llllll.'], legs: [['.ll..ll.', '.kk..kk.'], ['..llll..', '..kkkk..']] },
  usual: { l: C.d, a: C.k, stool: C.u },
})
const BUBBLES = bubbles({ note: ['..kk.', '..k..', 'kk...'] })

export default {
  id: 'park', file: 'scene-park.ts', about: 'a day in the park',
  draw: () => '<rect class="bg" width="480" height="300"/>' + rect(20, 200, 60, 20, '#8a6a3a') +  // a bench, left
    still(who('hair', C.G), 50, 200) + blink(at(50, 200, bubble('note')), [[0, 40]], 8) +
    stroll(who('hair', C.u), [-10, 150], [490, 160], 9),                                           // crosses the middle
  defs: BUBBLES, keep: [], // a real theme adds the agent-market kit here
  css: { day: '.bg{fill:#cfe3b0}', night: '.bg{fill:#1f2a22}', extra: '' },
}
```

`node tools/build-scene.mjs park` then writes `hooks/scene-park.ts`; the passer-by steps aside in `out` and walks
back in `back` without any more code.
