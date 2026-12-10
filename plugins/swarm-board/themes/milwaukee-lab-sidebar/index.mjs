// milwaukee-lab for an open sidebar: the same lab on the SIDEBAR floor plan, the left rooms' contents clear of the
// sidebar (x 0-97). Built by `node tools/build-scene.mjs milwaukee-lab-sidebar` into hooks/scene-milwaukee-lab-sidebar.ts.
import { lab } from '../milwaukee-lab/index.mjs'
import { SIDEBAR } from '../milwaukee-lab/layout.mjs'

export default lab('milwaukee-lab-sidebar', SIDEBAR)
