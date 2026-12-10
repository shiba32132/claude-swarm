// milwaukee-lab's floor plan and fixed scenery: the rooms around the red central hall, its logo, and the plates.
import { at, disc, grid, grids, rect } from '../../tools/kit/svg.mjs'
import { C } from './palette.mjs'
import { NOOK, ROOM } from './lab.mjs'

// An upside-down U of rooms (scene units; the app's sidebar covers x 0-97, the chat x 177-405):
// top row Drop Test | Manual | Auto Performance | Agent Room, left column Wet over Loud, right column the hall's
// snack nook, Battery & Thermal, Torque & Calibration; the hall (x 165-395, y 105-300) fills the middle.
export const LOGO = { x: 280, y: 202 }

// ---------- floors, walls, glass and doors ----------
export function floors() {
  let s = '<rect class="bg" width="480" height="300"/>'
  s += '<path class="cf" d="M0 16h163v89h-163zM0 106h163v94h-163zM0 201h163v99h-163zM250 16h78v89h-78zM397 151h83v73h-83zM397 226h83v74h-83z"/>'
  s += '<path class="cg" d="M165 16h83v89h-83z"/>' // the manual room's wood-dust floor
  s += `<path class="lf" d="M${ROOM.x} ${ROOM.y}h${ROOM.w}v${ROOM.h}h-${ROOM.w}z"/>`
  s += `<path class="hl" d="M165 105h230v195h-230zM${NOOK.x} ${NOOK.y}h${NOOK.w}v${NOOK.h}h-${NOOK.w}z"/>`
  // the hall's thin yellow edge
  s += `<path stroke="${C.y}" fill="none" d="M166.5 300V106.5H480M480 148.5H393.5V300"/>`
  // puddles in the wet room, oil spots in the loud room
  s += `<path fill="${C.W}" opacity=".45" d="M104 160h14v3h-14zM108 163h18v2h-18zM132 190h16v3h-16zM140 130h10v2h-10zM120 192h8v2h-8z"/>`
  // the loud room's acoustic foam along its walls, a wedge every 2 units
  s += `<path fill="${C.e}" d="M97 201h66v7h-66zM157 208h6v92h-6z"/>` +
    grid(['g.'.repeat(33), '.g'.repeat(33), 'g.'.repeat(33)], {}, 97, 203) + grid(Array.from({ length: 46 }, (_, i) => (i % 2 ? '.g.' : 'g.g')), {}, 159, 209)
  return s
}
// the walls between rooms (dark), and along the hall glass partitions with doors (posts either side)
export function walls() {
  const wl = 'M0 15h480v2h-480zM163 16h2v284h-2zM248 16h2v89h-2zM328 16h2v89h-2zM0 104h395v2h-395zM0 199h165v2h-165z' +
    'M395 149h85v2h-85zM395 224h85v2h-85zM395 150h2v150h-2zM478 16h2v284h-2z'
  // glass segments [x1, y1, x2, y2] along the hall, broken by the doors
  const doors = [[164, 140], [164, 244], [206, 105], [289, 105], [396, 182], [396, 258], [438, 150], [280, 300]]
  let glass = '', posts = ''
  for (const [x, y] of doors) {
    const vertical = x === 164 || x === 396
    posts += vertical ? `M${x - 1} ${y - 7}h2v2h-2zm0 12h2v2h-2z` : `M${x - 7} ${y - 1}h2v2h-2zm12 0h2v2h-2z`
  }
  glass += 'M164 106V133m0 14V237m0 14V300M166 105H199m14 0H282m14 0H330M396 150V175m0 14V251m0 14V300M397 150H431m14 0H478'
  return `<path class="wl" d="${wl}"/><path class="gl" fill="none" d="${glass}"/>` +
    `<path class="dr" d="M163 133h2v14h-2zM163 237h2v14h-2zM199 104h14v2h-14zM282 104h14v2h-14zM395 175h2v14h-2zM395 251h2v14h-2zM431 149h14v2h-14zM268 298h24v2h-24z"/>` +
    `<path fill="${C.G}" d="${posts}"/>` +
    // the glass entrance doors, and a door from the drop test room into the manual room
    `<path fill="${C.W}" d="M269 297h10v3h-10zm12 0h10v3h-10z"/><path class="dr" d="M163 84h2v12h-2z"/>`
}

// ---------- the room plates ----------
const PLATES = [[131, 19, 'DROP TEST ROOM'], [206, 19, 'MANUAL ROOM'], [289, 19, 'AUTO PERFORMANCE ROOM'], [131, 108, 'WET ROOM'],
  [131, 210, 'LOUD ROOM'], [438, 153, 'BATTERY &amp; THERMAL LAB'], [438, 228, 'TORQUE &amp; CALIBRATION LAB'], [280, 288, 'MILWAUKEE CENTRAL HALL']]
const width = t => t.replace('&amp;', '&').length * 2.2 + 4
export const plates = () => `<path fill="#ffffff" stroke="${C.G}" stroke-width=".5" d="${PLATES.map(([x, y, t]) => `M${x - width(t) / 2} ${y}h${width(t)}v6h-${width(t)}z`).join('')}"/>` +
  `<g font-family="monospace" font-size="3.6" font-weight="bold" text-anchor="middle" fill="#2a2a2a">${PLATES.map(([x, y, t]) => `<text x="${x}" y="${y + 4.4}">${t}</text>`).join('')}</g>`

// ---------- the hall's logo: the wordmark and its bolt inside a ring of the company's values ----------
const VALUES = 'USER FOCUSED, SOLUTION DRIVEN • SPEED, AGILITY, &amp; URGENCY • CANDID • EXTREME OWNERSHIP • ' +
  'ONE TEAM MENTALITY • DISRUPTIVE MINDSET • RELENTLESS IMPROVEMENT •'
export function logo() {
  const { x, y } = LOGO
  return `<defs><path id="rg" d="M${x - 56} ${y}a56 56 0 1 1 112 0a56 56 0 1 1-112 0"/></defs>` +
    `<g class="lr" fill="none"><circle cx="${x}" cy="${y}" r="50.5"/><circle cx="${x}" cy="${y}" r="63.5"/></g>` +
    `<g class="lg" font-family="Arial Black,Arial,Helvetica,sans-serif" font-weight="900">` +
    `<text x="${x}" y="${y + 2}" font-size="19" font-style="italic" text-anchor="middle" textLength="90" lengthAdjust="spacingAndGlyphs">MILWAUKEE</text>` +
    `<path d="M${x - 40} ${y + 8}l58-3-9 4 30-1-62 9 11-5z"/>` +
    `<text font-size="6" font-weight="bold"><textPath href="#rg" textLength="348" lengthAdjust="spacingAndGlyphs">${VALUES}</textPath></text></g>`
}

// ---------- fixed things in each room ----------
const CAMERA = ['.kkkkx', '.kkkk.', '..G...', '.G.G..', 'G...G.']
export const CAMERAS = [[106, 98, false], [110, 68, false], [158, 84, true]]
export function props() {
  let s = ''
  // drop test: a scaffold platform with a ladder, the concrete pad in yellow tape, slow-motion cameras on tripods
  s += grids([[['GGGGGGGGGGGGGGGGGGGGGGGG', 'gggggggggggggggggggggggg', 'G.G..................G.G'], {}, 124, 46],
    [Array.from({ length: 26 }, (_, i) => (i % 4 ? 'G...G' : 'GgggG')), {}, 119, 49], [Array.from({ length: 25 }, () => 'G....................G'), {}, 125, 49]])
  s += rect(128, 84, 28, 12, '#a5a29c') + `<path stroke="${C.y}" fill="none" d="M128.5 84.5h27v11h-27z"/>`
  s += CAMERAS.map(([x, y, f]) => at(x, y, grid(CAMERA, {}, -3, -5), f)).join('')
  // wet room: concrete blocks on low stands, a drain
  s += grids([[['xxxxxxxxxxxxxx', 'gggggggggggggg', 'gggggggggggggg', 'G.G........G.G'], {}, 116, 147], [['xxxxxxxxxxxxxx', 'gggggggggggggg', 'gggggggggggggg', 'G.G........G.G'], {}, 132, 180],
    [['GGGGGGGG', 'GkGkGkGG', 'GkGkGkGG', 'GGGGGGGG'], {}, 146, 122]])
  // loud room: the bolt-plate fixture, a plate full of bolts on a stand
  s += rect(129, 230, 18, 34, C.G) + rect(131, 232, 14, 28, '#a3a6aa') +
    grid(Array.from({ length: 7 }, () => 'k..k..k..k..k'), {}, 131.5, 233).replace(/<path/, '<path stroke-dasharray=".9 99"') + rect(127, 262, 22, 3, C.e)
  // manual room: two workbenches with boards on them, stacks of lumber
  s += grids([[['NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'n................................n', 'n................................n'], {}, 172, 58],
    [['NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'n................................n', 'n................................n'], {}, 200, 90],
    [['..zzzzzzzzzzz', '..zzzzzzzzzzz'], { z: '#e8c890' }, 180, 56], [['..zzzzzzzzzzz', '..zzzzzzzzzzz'], { z: '#e8c890' }, 214, 88],
    [Array.from({ length: 12 }, (_, i) => (i % 2 ? 'nnnnnnnnnnnnnnnnnnn' : 'NNNNNNNNNNNNNNNNNNN')), {}, 226, 30], [Array.from({ length: 8 }, (_, i) => (i % 2 ? 'nnnnnnnnnnnn' : 'NNNNNNNNNNNN')), {}, 168, 30]])
  // auto performance room: three test fixtures, each a stand with a red tool clamped in it, and a conveyor
  for (const [x, y] of [[256, 32], [292, 32], [274, 60]]) {
    s += grids([[['GGGGGGGGGGGGGGGGGG', 'GxxxxxxxxxxxxxxxxG', 'GxxxxxxxxxxxxxxxxG', 'GxxxxxxxxxxxxxxxxG', 'GGGGGGGGGGGGGGGGGG', '.G..............G.', '.G..............G.', '.G..............G.'], {}, x, y],
      [['.RRRRRxx', 'RRRRRRxk', '..kk....', '..kk....', '..RR....'], {}, x + 4, y - 3]])
  }
  s += rect(252, 88, 74, 5, C.G) + `<path stroke="${C.g}" stroke-dasharray="1 3" d="M252 90.5h74"/>`
  // battery & thermal lab: shelves of battery packs, the thermal chamber, a monitor with a heat map on a desk
  s += grids([[['GGGGGGGGGGGGGGGGGGGGGGG', 'G.RRk.RRk.RRk.RRk.RRk.G', 'G.kkk.kkk.kkk.kkk.kkk.G', 'GGGGGGGGGGGGGGGGGGGGGGG', 'G.RRk.RRk.RRk.RRk.....G', 'G.kkk.kkk.kkk.kkk.....G', 'GGGGGGGGGGGGGGGGGGGGGGG', 'G.....................G'], {}, 400, 160],
    [['gggggggggggggggggggggggg', 'gGGGGGGGGGGGGGGGGGGGGGGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGGGGGGGGGGGGGGGGGGGGGGg', 'gxxxxxxxxxxxxxxxxxxxyyRg', 'gggggggggggggggggggggggg', 'G.G..................G.G'], {}, 452, 160],
    [['kkkkkkkkkk', 'k........k', 'k........k', 'k........k', 'kkkkkkkkkk', '....kk....', 'gggggggggggggggggggg', 'GGGGGGGGGGGGGGGGGGGG', 'G..................G'], {}, 420, 198]])
  // torque & calibration lab: two torque analysers on stands, a calibration bench with tools, a chart on the wall
  for (const x of [404, 434]) s += grids([[['GGGGGGGGGGGG', 'GkkkkkkkkkkG', 'Gkyyyyykkx.G', 'GkkkkkkkkkkG', 'GGGGGGGGGGGG', '.....GG.....', '.....GG.....', '....GGGG....'], {}, x, 240]])
  s += grids([[['xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'gggggggggggggggggggggggggggggggggggggggggggggggggggggggg', 'G.....................................................G'], {}, 412, 276],
    [['RRRk..RRk...kRRRRx..RRRk'], {}, 420, 275], [['zzzzzzzzzzzz', 'zzzzzzzzzqzz', 'zzzzzzzqzqzz', 'zzqzzqzqzzzz', 'zqzqqzzzzzzz', 'zzzzzzzzzzzz'], {}, 462, 238]])
  // the snack nook (hooks/register.tsx draws it again, with the idle agents) and the agent room's empty desks
  s += `<use x="${NOOK.x}" y="${NOOK.y}" href="#lnk"/>`
  s += '<g style="--u:#8a8d92">'
  for (let i = 0; i < 9; i++) s += `<use x="${ROOM.x + (i % 3) * 50}" y="${ROOM.y + Math.floor(i / 3) * 29}" href="#ldk"/>`
  s += '</g>'
  // café tables in the hall
  for (const [x, y] of [[196, 126], [364, 128], [196, 266], [364, 268]]) s += rect(x - 1, y, 2, 5, C.G) + at(x, y, disc(6, '#f2f2f2', '#f2f2f2', 1, 0.5))
  return s
}
