// milwaukee-lab's floor plan and fixed scenery: the rooms around the red central hall, its logo, and the plates.
import { at, disc, grid, grids, rect } from '../../tools/kit/svg.mjs'
import { C } from './palette.mjs'
import { NOOK, ROOM } from './lab.mjs'
import { L } from './layout.mjs'
import { MARK, RING } from './logo-paths.mjs'

// An upside-down U of rooms (layout.mjs gives the walls): top row Drop Test | Manual | Auto Performance | Agent Room,
// left column Wet over Loud, right column the hall's nook, Battery & Thermal, Torque & Calibration; the hall fills
// the middle. Each room's contents are drawn at SIDEBAR's places and moved by the layout's dx.
export const logoAt = () => ({ x: 280 + L.dx.hall, y: 202 })
const move = (dx, svg) => at(dx, 0, svg)

// ---------- floors, walls, glass and doors ----------
export function floors() {
  const { left: C2, drop: D, ma: MA, hr: HR, dx } = L
  let s = '<rect class="bg" width="480" height="300"/>'
  s += `<path class="cf" d="M0 16h${D - 2}v89h-${D - 2}zM0 106h${C2 - 2}v94h-${C2 - 2}zM0 201h${C2 - 2}v99h-${C2 - 2}zM${MA} 16h${328 - MA}v89h-${328 - MA}z` +
    `M${HR + 2} 151h${478 - HR}v73h-${478 - HR}zM${HR + 2} 226h${478 - HR}v74h-${478 - HR}z"/>`
  s += `<path class="cg" d="M${D} 16h${MA - 2 - D}v89h-${MA - 2 - D}z"/>` // the manual room's wood-dust floor
  s += `<path class="lf" d="M${ROOM.x} ${ROOM.y}h${ROOM.w}v${ROOM.h}h-${ROOM.w}z"/>`
  s += `<path class="hl" d="M${C2} 105h${HR - C2}v195h-${HR - C2}zM${NOOK.x - 25} ${NOOK.y}h${NOOK.w + 25}v${NOOK.h}h-${NOOK.w + 25}z"/>`
  // the hall's thin yellow edge
  s += `<path stroke="${C.y}" fill="none" d="M${C2 + 1.5} 300V106.5H480M480 148.5H${HR - 1.5}V300"/>`
  // puddles in the wet room
  s += move(dx.left, `<path fill="${C.W}" opacity=".45" d="M104 160h14v3h-14zM108 163h18v2h-18zM132 190h16v3h-16zM140 130h10v2h-10zM120 192h8v2h-8z"/>`)
  // the loud room's acoustic foam along its walls, a wedge every 2 units
  const f0 = 97 + dx.left, fw = C2 - 2 - f0
  s += `<path fill="${C.e}" d="M${f0} 201h${fw}v7h-${fw}zM${C2 - 8} 208h6v92h-6z"/>` +
    grid(['g.'.repeat(fw / 2), '.g'.repeat(fw / 2), 'g.'.repeat(fw / 2)], {}, f0, 203) + grid(Array.from({ length: 46 }, (_, i) => (i % 2 ? '.g.' : 'g.g')), {}, C2 - 6, 209)
  return s
}
// the doors' middles: on the hall's glass, the drop test | manual side door, and the agent room's (hooks/register.tsx)
export function doors() {
  const { left: C2, drop: D, hr: HR, dx } = L
  const lx = C2 - 1, rx = HR + 1
  return { wet: [lx, 140], loud: [lx, 244], manual: [206 + dx.manual, 105], auto: [289 + dx.auto, 105], battery: [rx, 182], torque: [rx, 258],
    nook: [438 + dx.right, 150], entrance: [logoAt().x, 300], drop: [D - 1, 90], agents: [436, 104] }
}
// the walls between rooms (dark), and along the hall glass partitions with doors (posts either side)
export function walls() {
  const { left: C2, drop: D, ma: MA, hr: HR } = L
  const d = doors(), lx = d.wet[0], rx = d.battery[0], md = d.manual[0], ad = d.auto[0], bd = d.nook[0], ex = d.entrance[0]
  const wl = `M0 15h480v2h-480zM${D - 2} 16h2v89h-2zM${C2 - 2} 105h2v195h-2zM${MA - 2} 16h2v89h-2zM328 16h2v89h-2zM0 104h${HR}v2h-${HR}zM0 199h${C2}v2h-${C2}z` +
    `M${HR} 149h${480 - HR}v2h-${480 - HR}zM${HR} 224h${480 - HR}v2h-${480 - HR}zM${HR} 150h2v150h-2zM478 16h2v284h-2z`
  // the doors: [x, y] at their middle, on the hall's glass
  const glassDoors = [d.wet, d.loud, d.manual, d.auto, d.battery, d.torque, d.nook, d.entrance]
  const posts = glassDoors.map(([x, y]) => (x === lx || x === rx ? `M${x - 1} ${y - 7}h2v2h-2zm0 12h2v2h-2z` : `M${x - 7} ${y - 1}h2v2h-2zm12 0h2v2h-2z`)).join('')
  const glass = `M${lx} 106V133m0 14V237m0 14V300M${C2 + 1} 105H${md - 7}m14 0H${ad - 7}m14 0H330M${rx} 150V175m0 14V251m0 14V300M${HR + 2} 150H${bd - 7}m14 0H478`
  return `<path class="wl" d="${wl}"/><path class="gl" fill="none" d="${glass}"/>` +
    `<path class="dr" d="M${lx - 1} 133h2v14h-2zM${lx - 1} 237h2v14h-2zM${md - 7} 104h14v2h-14zM${ad - 7} 104h14v2h-14zM${rx - 1} 175h2v14h-2zM${rx - 1} 251h2v14h-2zM${bd - 7} 149h14v2h-14zM${ex - 12} 298h24v2h-24z"/>` +
    `<path fill="${C.G}" d="${posts}"/>` +
    // the glass entrance doors, and a door from the drop test room into the manual room
    `<path fill="${C.W}" d="M${ex - 11} 297h10v3h-10zm12 0h10v3h-10z"/><path class="dr" d="M${D - 2} 84h2v12h-2z"/>`
}

// ---------- the room plates ----------
const PLATES = [['drop', 131, 19, 'DROP TEST ROOM'], ['manual', 206, 19, 'MANUAL ROOM'], ['auto', 289, 19, 'AUTO PERFORMANCE ROOM'], ['left', 131, 108, 'WET ROOM'],
  ['left', 131, 210, 'LOUD ROOM'], ['right', 438, 153, 'BATTERY &amp; THERMAL LAB'], ['right', 438, 228, 'TORQUE &amp; CALIBRATION LAB'], ['hall', 280, 288, 'MILWAUKEE CENTRAL HALL']]
const width = t => t.replace('&amp;', '&').length * 2.2 + 4
export function plates() {
  const all = PLATES.map(([room, x, y, t]) => [x + L.dx[room], y, t])
  return `<path fill="#ffffff" stroke="${C.G}" stroke-width=".5" d="${all.map(([x, y, t]) => `M${x - width(t) / 2} ${y}h${width(t)}v6h-${width(t)}z`).join('')}"/>` +
    `<g font-family="monospace" font-size="3.6" font-weight="bold" text-anchor="middle" fill="#2a2a2a">${all.map(([x, y, t]) => `<text x="${x}" y="${y + 4.4}">${t}</text>`).join('')}</g>`
}

// ---------- the hall's logo: the wordmark and its bolt inside a ring of the company's values ----------
// traced from a picture of the real logo (logo-paths.mjs, made by trace-logo.py), so every word is as written there
export const logo = () => `<path class="lg" transform="translate(${logoAt().x},${logoAt().y}) scale(.2)" d="${MARK}${RING}"/>`

// ---------- fixed things in each room ----------
const CAMERA = ['.kkkkx', '.kkkk.', '..G...', '.G.G..', 'G...G.']
export const CAMERAS = [[106, 98, false], [110, 68, false], [158, 84, true]]
export function props() {
  const { dx } = L
  let s = ''
  // drop test: a scaffold platform with a ladder, the concrete pad in yellow tape, slow-motion cameras on tripods
  s += grids([[['GGGGGGGGGGGGGGGGGGGGGGGG', 'gggggggggggggggggggggggg', 'G.G..................G.G'], {}, 124, 46],
    [Array.from({ length: 26 }, (_, i) => (i % 4 ? 'G...G' : 'GgggG')), {}, 119, 49], [Array.from({ length: 25 }, () => 'G....................G'), {}, 125, 49]])
  s += rect(128, 84, 28, 12, '#a5a29c') + `<path stroke="${C.y}" fill="none" d="M128.5 84.5h27v11h-27z"/>`
  s += CAMERAS.map(([x, y, f]) => at(x, y, grid(CAMERA, {}, -3, -5), f)).join('')
  s = move(dx.drop, s)
  let r = ''
  // wet room: concrete blocks on low stands, a drain
  r += grids([[['xxxxxxxxxxxxxx', 'gggggggggggggg', 'gggggggggggggg', 'G.G........G.G'], {}, 116, 147], [['xxxxxxxxxxxxxx', 'gggggggggggggg', 'gggggggggggggg', 'G.G........G.G'], {}, 132, 180],
    [['GGGGGGGG', 'GkGkGkGG', 'GkGkGkGG', 'GGGGGGGG'], {}, 146, 122]])
  // loud room: the bolt-plate fixture, a plate full of bolts on a stand
  r += rect(129, 230, 18, 34, C.G) + rect(131, 232, 14, 28, '#a3a6aa') +
    grid(Array.from({ length: 7 }, () => 'k..k..k..k..k'), {}, 131.5, 233).replace(/<path/, '<path stroke-dasharray=".9 99"') + rect(127, 262, 22, 3, C.e)
  s += move(dx.left, r)
  // manual room: two workbenches with boards on them, stacks of lumber
  s += move(dx.manual, grids([[['NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'n................................n', 'n................................n'], {}, 172, 58],
    [['NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNN', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'n................................n', 'n................................n'], {}, 200, 90],
    [['..zzzzzzzzzzz', '..zzzzzzzzzzz'], { z: '#e8c890' }, 180, 56], [['..zzzzzzzzzzz', '..zzzzzzzzzzz'], { z: '#e8c890' }, 214, 88],
    [Array.from({ length: 12 }, (_, i) => (i % 2 ? 'nnnnnnnnnnnnnnnnnnn' : 'NNNNNNNNNNNNNNNNNNN')), {}, 226, 30], [Array.from({ length: 8 }, (_, i) => (i % 2 ? 'nnnnnnnnnnnn' : 'NNNNNNNNNNNN')), {}, 168, 30]]))
  r = ''
  // auto performance room: three test fixtures, each a stand with a red tool clamped in it, and a conveyor
  for (const [x, y] of [[256, 32], [292, 32], [274, 60]]) {
    r += grids([[['GGGGGGGGGGGGGGGGGG', 'GxxxxxxxxxxxxxxxxG', 'GxxxxxxxxxxxxxxxxG', 'GxxxxxxxxxxxxxxxxG', 'GGGGGGGGGGGGGGGGGG', '.G..............G.', '.G..............G.', '.G..............G.'], {}, x, y],
      [['.RRRRRxx', 'RRRRRRxk', '..kk....', '..kk....', '..RR....'], {}, x + 4, y - 3]])
  }
  s += move(dx.auto, r + rect(252, 88, 74, 5, C.G) + `<path stroke="${C.g}" stroke-dasharray="1 3" d="M252 90.5h74"/>`)
  // battery & thermal lab: shelves of battery packs, the thermal chamber, a monitor with a heat map on a desk
  r = grids([[['GGGGGGGGGGGGGGGGGGGGGGG', 'G.RRk.RRk.RRk.RRk.RRk.G', 'G.kkk.kkk.kkk.kkk.kkk.G', 'GGGGGGGGGGGGGGGGGGGGGGG', 'G.RRk.RRk.RRk.RRk.....G', 'G.kkk.kkk.kkk.kkk.....G', 'GGGGGGGGGGGGGGGGGGGGGGG', 'G.....................G'], {}, 400, 160],
    [['gggggggggggggggggggggggg', 'gGGGGGGGGGGGGGGGGGGGGGGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGkkkkkkkkkkkkkkkkkkkkGg', 'gGGGGGGGGGGGGGGGGGGGGGGg', 'gxxxxxxxxxxxxxxxxxxxyyRg', 'gggggggggggggggggggggggg', 'G.G..................G.G'], {}, 452, 160],
    [['kkkkkkkkkk', 'k........k', 'k........k', 'k........k', 'kkkkkkkkkk', '....kk....', 'gggggggggggggggggggg', 'GGGGGGGGGGGGGGGGGGGG', 'G..................G'], {}, 420, 198]])
  // torque & calibration lab: two torque analysers on stands, a calibration bench with tools, a chart on the wall
  for (const x of [404, 434]) r += grids([[['GGGGGGGGGGGG', 'GkkkkkkkkkkG', 'Gkyyyyykkx.G', 'GkkkkkkkkkkG', 'GGGGGGGGGGGG', '.....GG.....', '.....GG.....', '....GGGG....'], {}, x, 240]])
  s += move(dx.right, r + grids([[['xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', 'gggggggggggggggggggggggggggggggggggggggggggggggggggggggg', 'G.....................................................G'], {}, 412, 276],
    [['RRRk..RRk...kRRRRx..RRRk'], {}, 420, 275], [['zzzzzzzzzzzz', 'zzzzzzzzzqzz', 'zzzzzzzqzqzz', 'zzqzzqzqzzzz', 'zqzqqzzzzzzz', 'zzzzzzzzzzzz'], {}, 462, 238]]))
  // the agent room's empty desks (hooks/register.tsx draws the room again, with its agents)
  s += '<g style="--u:#8a8d92">'
  for (let i = 0; i < 9; i++) s += `<use x="${ROOM.x + (i % 3) * 50}" y="${ROOM.y + Math.floor(i / 3) * 29}" href="#ldk"/>`
  s += '</g>'
  // café tables in the hall
  for (const [x, y] of [[196, 126], [364, 128], [196, 266], [364, 268]]) s += rect(x - 1 + dx.hall, y, 2, 5, C.G) + at(x + dx.hall, y, disc(6, '#f2f2f2', '#f2f2f2', 1, 0.5))
  return s
}
