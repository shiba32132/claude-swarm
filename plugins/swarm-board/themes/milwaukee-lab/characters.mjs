// milwaukee-lab's people (all in Milwaukee red shirts), their tools and speech-bubble icons.
import { bubbles, people, who } from '../../tools/kit/body.mjs'
import { grid } from '../../tools/kit/svg.mjs'
import { C, CC } from './palette.mjs'

// ---------- people: standing, facing right, feet on 0,0 ----------
// Heads: hair (short-haired man), long (long-haired woman), muff and muffl (the same in red-and-black ear muffs).
// The shirt has a dark edge (k) so a red shirt still reads on the red hall floor.
people({
  palette: CC,
  adult: {
    heads: {
      hair: [['...aaaa...', '..aaaaaa..', '..aasssa..', '..assksk..', '..asssss..', '...ssMs...'],
        ['...aaaa...', '..aaaaaa..', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '...ssss...']],
      long: [['...aaaa...', '..aaaaaa..', '.aaasssa..', '.aassksk..', '.aasssss..', '.aa.ssMs..'],
        ['...aaaa...', '..aaaaaa..', '.aaaaaaa..', '.aaaaaaa..', '.aaaaaaa..', '.aa.sss...']],
      muff: [['...kkkk...', '..kaaaak..', '.RRasssaR.', '.RRsskskR.', '.RRsssssR.', '...ssMs...'],
        ['...kkkk...', '..kaaaak..', '.RaaaaaaR.', '.RaaaaaaR.', '...aaaa...', '...ssss...']],
      muffl: [['...kkkk...', '..kaaaak..', '.RRasssaR.', '.RRsskskR.', '.RRsssssR.', '.aa.ssMs..'],
        ['...kkkk...', '..kaaaak..', '.RaaaaaaR.', '.RaaaaaaR.', '.aaaaaaa..', '.aa.sss...']],
    },
    torso: ['.kttttttk.', 'ksttttttsk', 'ksttttttsk'],
    shorts: ['..llllll..'],
    dress: ['..llllll..'],
    legs: [['..ll..ll..', '..kk..kk..'], ['...llll...', '...kkkk...']],
  },
  // no kids in the lab: the kit wants one, it is never drawn
  kid: { head: ['.aa.'], back: ['.aa.'], torso: ['.tt.'], shorts: ['.ll.'], legs: [['.ll.'], ['.ll.']] },
  usual: { l: C.d, a: C.a, stool: C.G },
})
// a staff member: everyone wears the red shirt
export const staff = (kind, hair = C.a, legs = C.d) => who(kind, C.R, legs, hair)

// ---------- tools, held at the hands of someone facing right (feet on 0,0) ----------
export const WRENCH = grid(['.RRRk', 'xRRR.', '..kk.'], CC, 4, -8) // high-torque impact wrench, socket forward
export const NAILER = grid(['RRRRx', '.kk..', '.k...'], CC, 4, -8)
export const SAW = grid(['..xxx', 'RRxgx', 'k.xxx'], CC, 4, -9) // cut-off saw with its blade
export const DRILL = grid(['RRRx', '.k..', '.k..'], CC, -2, -3)
export const TABLET = grid(['kkk', 'kbk'], CC, 4, -8)
export const CLIPBOARD = grid(['nzz', 'nzz'], CC, 4, -8)
export const CUP = grid(['z', 'z'], CC, 5, -7)
export const SANDWICH = grid(['NN', 'qq'], CC, 5, -7)

// speech-bubble icons, 5x3 each (bubble(name) shows one)
export const BUBBLE_DEFS = bubbles({
  dots: ['.....', 'k.k.k', '.....'], bang: ['..R..', '..R..', '..k..'], ok: ['....q', 'q..q.', '.qq..'],
  heart: ['.R.R.', '.RRR.', '..R..'], bolt: ['..yy.', '.yyy.', '.yy..'], coffee: ['xxx..', 'xnxx.', 'xxx..'],
  chart: ['....q', '..q.q', 'q.q.q'], ask: ['.kk..', '...k.', '..k..'], food: ['.NNN.', 'qqqqq', '.NNN.'],
})
