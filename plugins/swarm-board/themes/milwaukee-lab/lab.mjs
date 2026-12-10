// milwaukee-lab's agent room kit, drawn over the scene's top-right corner by hooks/register.tsx (labSvg).
import { bubble } from '../../tools/kit/body.mjs'
import { grid, grids, rect } from '../../tools/kit/svg.mjs'
import { CUP, SANDWICH, staff } from './characters.mjs'
import { C, CC } from './palette.mjs'

// hooks/register.tsx draws the room from these drawings and classes, which keep their names. The room is 150 by 89
// units from x 330, y 16: a 3 x 3 grid of 50 x 29 desks, each with a role plate (its stripe in the slot's color, --u).
// A busy agent sits at the desk typing on a laptop (lw0-lw3); an idle one stands in the nook below the room
// (x 395-480, y 105-150) by the snack table (lnk), eating, drinking and chatting (li0-li3 facing us, lb0-lb3 from behind).
export const ROOM = { x: 330, y: 16, w: 150, h: 89 }
export const NOOK = { x: 395, y: 105, w: 85, h: 45 }

const AGENTS = [staff('hair', C.a), staff('long', C.h), staff('hair', C.H), staff('long', C.a)]
// the hands on the keyboard, one beat apart
const HANDS = `<g class="lt">${grid(['s'], CC, 20, 17)}</g><g class="lt lu">${grid(['s'], CC, 29, 17)}</g>`
// desk: role plate, chair, desk top and front, the laptop's lid (seen from behind, a red bolt on it)
export const DESK = `<g id="ldk">${rect(9, 0, 32, 7, C.G)}${rect(10, 1, 30, 5, '#ffffff')}<path style="fill:var(--u)" d="M10 1h3v5h-3z"/>` +
  grids([[['.GGGGG.', 'GeeeeeG', 'GeeeeeG', 'GeeeeeG', 'GeeeeeG'], {}, 22, 10],
    [['N'.repeat(30), 'N'.repeat(30), 'n'.repeat(30), 'n'.repeat(30), 'n' + '.'.repeat(28) + 'n'], { N: '#d8b27a', n: '#a07444' }, 10, 18]]) +
  `</g><g id="lpt">${grid(['.xxRxx.', 'xxRxxxx', 'kkkkkkk'], {}, 22, 15)}</g>`
// a snack and water table with a water cooler
export const NOOK_DEFS = `<g id="lnk">${grids([[['nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN', 'n............................................n'], {}, 18, 18],
  [['zz..z.NN..zz..oo..z..zz.NN..z.', 'zz..z.qq..zz..oo..z..zz.qq..z.'], {}, 26, 16], [['.WWW.', '.WWW.', 'xxxxx', 'xgggx', 'xgggx', 'xxxxx', 'x...x'], {}, 4, 8]])}</g>`
const busyPose = (p, i) => `<g id="lw${i}">${p.wrap(`<use x="25" y="21" href="#${p.top.match(/#(\w+)/)[1]}"/>`)}${HANDS}<use href="#lpt"/></g>`
// idle: holding a cup or a sandwich that goes to the mouth now and then, a bubble or two over the head
const idlePose = (p, i) => `<g id="li${i}">${p.wrap(p.fs)}<g class="l3">${i % 2 ? CUP : SANDWICH}</g>` +
  `<g class="l1">${bubble(['coffee', 'food', 'dots', 'heart'][i])}</g><g class="l2">${bubble(['dots', 'ok', 'bolt', 'chart'][i])}</g></g>` +
  `<g id="lb${i}">${p.wrap(p.bs)}<g class="l2">${bubble(['ask', 'dots', 'ok', 'bang'][i])}</g></g>`
export const LAB_DEFS = DESK + NOOK_DEFS + AGENTS.map(busyPose).join('') + AGENTS.map(idlePose).join('')
export const LAB_KEEP = ['ldk', 'lpt', 'lnk', ...[0, 1, 2, 3].flatMap(i => [`lw${i}`, `li${i}`, `lb${i}`])]
// typing hands; bubbles and snacks on a 16 s loop started at each agent's own --d
export const LAB_CSS = '.lt{animation:lt .4s step-end infinite}.lu{animation-delay:-.2s}@keyframes lt{50%{translate:0 -1px}}' +
  '.l1,.l2{scale:0}.l1,.l2,.l3{animation:16s step-end infinite;animation-delay:var(--d)}.l1{animation-name:l1}.l2{animation-name:l2}.l3{animation-name:l3}' +
  '@keyframes l1{8%{scale:1}24%{scale:0}}@keyframes l2{52%{scale:1}66%{scale:0}}@keyframes l3{30%,40%,70%,76%{translate:0 -2px}35%,45%,73%,80%{translate:0}}'
