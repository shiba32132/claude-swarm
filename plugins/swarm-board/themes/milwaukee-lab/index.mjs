// The milwaukee-lab theme: a Milwaukee Tool test lab seen from above, its rooms in an upside-down U around the red
// central hall, on the even floor plan (a closed sidebar; milwaukee-lab-sidebar is the same lab for an open one).
// Built by `node tools/build-scene.mjs milwaukee-lab` into hooks/scene-milwaukee-lab.ts; see docs/THEME-GUIDE.md.
import { BUBBLE_DEFS } from './characters.mjs'
import { LAB_CSS, LAB_DEFS, LAB_KEEP } from './lab.mjs'
import { EVEN, useLayout } from './layout.mjs'
import { floors, logo, plates, props, walls } from './rooms.mjs'
import { stories } from './stories.mjs'

// the theme on a floor plan from layout.mjs
export const lab = (id, layout) => ({
  id,
  file: `scene-${id}.ts`,
  about: "the lab's day",
  // an experiment: desktop may not hold a scene this heavy still (see docs/THEME-GUIDE.md, Size budget)
  budget: 70_000,
  draw: () => (useLayout(layout), floors() + logo() + props() + walls() + stories() + plates()),
  defs: BUBBLE_DEFS + LAB_DEFS,
  keep: LAB_KEEP,
  css: {
    // by day a white logo on the red floor; at night a darker floor and the logo tone on tone, so white text reads
    day: '.bg{fill:#9a978f}.cf{fill:#c4c1bb}.cg{fill:#cdbfa6}.lf{fill:#d3d7dc}.hl{fill:#db011c}.lg{fill:#ffffff}' +
      '.wl{fill:#4a4d52}.dr{fill:#e9ecef}.gl{stroke:#bfe6f2;stroke-width:2}',
    night: '.bg{fill:#1c1c20}.cf{fill:#2e2e33}.cg{fill:#34302a}.lf{fill:#2c3038}.hl{fill:#4a0710}.lg{fill:#6a0c18}' +
      '.wl{fill:#0e0e10}.dr{fill:#45484d}.gl{stroke:#3c5a66}',
    extra: LAB_CSS,
  },
})

export default lab('milwaukee-lab', EVEN)
