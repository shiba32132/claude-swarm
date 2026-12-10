// The cho-saigon theme: a Saigon market seen from above at a slant (like a pixel RPG), where little stories play out.
// Built by `node tools/build-scene.mjs cho-saigon` into hooks/scene.ts; see docs/THEME-GUIDE.md.
import { BUBBLE_DEFS, THING_DEFS } from './characters.mjs'
import { PARASOL, canopies, ground, lights, stalls } from './stalls.mjs'
import { stories } from './stories.mjs'
import { KEEP, KIT_CSS, KIT_DEFS } from './market.mjs'

export default {
  id: 'cho-saigon',
  file: 'scene.ts',
  about: "the market's day",
  // drawn back to front: parasols go over everyone's heads
  draw: () => ground() + stalls() + stories() + canopies() + lights(),
  defs: THING_DEFS + BUBBLE_DEFS + PARASOL + KIT_DEFS,
  keep: KEEP,
  css: {
    day: '.bg{fill:#e6d7b6}.road{fill:#8c8578}.speck{fill:#cdbd99}',
    night: '.bg{fill:#2a2433}.road{fill:#1f1b26}.speck{fill:#352e40}.glow{opacity:.5}',
    extra: KIT_CSS,
  },
}
