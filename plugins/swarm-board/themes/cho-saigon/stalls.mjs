// cho-saigon's ground, stalls with their vendors, parasols and string lights: the parts that do not move.
import { seated, still, who } from '../../tools/kit/body.mjs'
import { at, disc, grid, grids, rect } from '../../tools/kit/svg.mjs'
import { BOWL_ROWS, FISH_ROWS, FISH_MAP, WHEEL, basket } from './characters.mjs'
import { C } from './palette.mjs'

// The app's sidebar covers about the first 97 of 480 units: the left-hand stalls are drawn from x 0 and moved this far right.
export const LEFT_SHIFT = 80
// The fruit mat, candy stand and fish boxes (and their stories) are drawn there too, and moved by these [dx, dy] into the
// free corner under the agent market: the fish boxes beside the fruit parasol, the mat below them, the candy stand at the bottom.
export const FRUIT_AT = [-24, 130], CANDY_AT = [-20, 136], FISH_AT = [24, -35]
export const moved = ([dx, dy], svg) => `<g transform="translate(${dx},${dy})">${svg}</g>`

// ---------- the ground ----------
export function ground() {
  let s = '<rect class="bg" width="480" height="300"/>'
  s += '<rect class="road" width="480" height="30"/>'
  s += `<path stroke="#e8d9a8" opacity=".7" stroke-dasharray="10" d="M0 17.5h480"/>`
  s += rect(0, 30, 480, 3, '#b8ab94') + rect(0, 33, 480, 1, '#9a8f7a')
  s += '<path class="speck" d="' + [[60, 44], [150, 70], [222, 52], [300, 90], [140, 160], [250, 140], [330, 200], [190, 230], [96, 286], [410, 292], [280, 270], [210, 180], [360, 120], [120, 110]]
    .map(([x, y]) => `M${x} ${y}h3v1h-2v1h-1z`).join('') + '"/>'
  s += grid(['..WWWW..', '.WWWWWWW', 'WWWWWWW.', '.WWWW...'], {}, 92, 214).replace(/<path/g, '<path opacity=".55"')
  return s
}

// ---------- stalls with their vendors ----------
const VENDOR = {
  fruit: who('hat', C.p), candy: who('bun', C.y, C.d), fish: who('hair', C.w, C.u), cook: who('hat', C.w, C.d),
  veg: who('hat', C.v), coffee: who('hair', C.k, C.d, '#4a3a2a'),
}
export function stalls() {
  let s = ''
  // 1 fruit mat
  s += moved(FRUIT_AT, still(VENDOR.fruit, 46, 52) + rect(28, 50, 62, 36, '#3b6fb5') + rect(29, 51, 60, 34, '#4c82c4') +
    grids([[38, 62, C.m, C.q], [50, 62, C.D, C.G], [62, 62, C.y, C.G], [76, 62, C.R, C.D], [44, 78, C.G, C.L], [58, 78, C.m, C.y], [72, 78, C.D, C.R]]
      .map(b => basket(...b))))
  // 2 candy stand
  s += moved(CANDY_AT, still(VENDOR.candy, 42, 104) + rect(24, 104, 38, 4, '#a07040') + rect(24, 108, 38, 12, C.t) + rect(24, 108, 38, 1, '#f0c878') +
    grids([[29, C.D], [36, C.y], [43, C.G], [50, C.c], [57, C.i]].map(([x, f]) => [['.zz.', 'z11z', 'z11z', 'zzzz'], { 1: f }, x - 2, 100])))
  // 3 fish boxes
  s += moved(FISH_AT, still(VENDOR.fish, 44, 184) + rect(20, 184, 22, 12, C.z) + rect(21, 185, 20, 10, '#e3f1f6') + rect(46, 184, 22, 12, C.z) + rect(47, 185, 20, 10, '#e3f1f6') +
    grids([[27, 188], [34, 192], [53, 188]].map(([x, y]) => [FISH_ROWS, FISH_MAP, x - 3, y - 1])))
  // 4 phở: cook behind a pot, a low table, diners
  s += still(VENDOR.cook, 432, 60, true)
  s += at(422, 64, disc(7, '#5a5a5a', '#5a5a5a', 1, 0.6)) + at(422, 63, disc(6, '#c98a3a', '#c98a3a', 1, 0.5)) + rect(414, 64, 16, 6, '#4a4a4a')
  s += seated(who('hair', C.g), 396, 84) + seated(who('hat', C.q), 410, 84, true) // facing us, behind the table
  s += rect(390, 84, 28, 3, '#b07a44') + rect(390, 87, 28, 6, '#9a6234') + rect(391, 93, 2, 4, C.o) + rect(415, 93, 2, 4, C.o)
  s += grids([[BOWL_ROWS, {}, 396, 84], [BOWL_ROWS, {}, 408, 84]])
  // 5 vegetables and a scale
  s += still(VENDOR.veg, 466, 156, true) + rect(400, 150, 56, 30, '#6a8f3a') + rect(401, 151, 54, 28, '#7aa046')
  s += grids([0, 1, 2, 3, 4].flatMap(i => [[['.G.', 'GLG', 'GLG', '.w.'], {}, 407 + i * 10, 157], [['qq.', 'qqq', 'L..'], {}, 407 + i * 10, 171]]))
  s += rect(441, 186, 9, 7, '#8a8f94') + at(445, 186, disc(4, '#c9d6dc', '#c9d6dc', 1, 0.9)) + at(445, 186, disc(3, '#f2efe6', '#f2efe6', 1, 0.9))
  // 6 coffee cart
  s += still(VENDOR.coffee, 425, 224) + rect(408, 224, 34, 4, '#2a5fa0') + rect(408, 228, 34, 12, C.c) + rect(410, 230, 30, 5, '#cfe6ef')
  s += grids([0, 1, 2, 3].map(i => [['xx', i % 2 ? 'Nx' : 'qx'], {}, 414 + i * 7, 231]).concat([[WHEEL, {}, 410, 241], [WHEEL, {}, 436, 241]]))
  // 7 hammock posts
  s += rect(398, 258, 3, 16, C.T) + rect(470, 258, 3, 16, C.T)
  s += '<path d="M401 262 Q436 276 470 262" stroke="#5a3a22" stroke-width="1" fill="none"/>'
  // 9 flower buckets, right
  s += still(who('bun', C.D, C.d), 428, 118) + rect(394, 120, 64, 3, '#a07040')
  s += grids([[398, C.r], [407, C.y], [416, C.z], [425, C.D], [434, C.q], [443, C.p], [452, C.r]].map(([x, f]) =>
    [['1.1.1', '.111.', '1L1L1', '.LLL.', '.ggg.', '.ggg.'], { 1: f }, x - 2, 126]))
  const m10 = s.length // the left-hand stalls sit clear of the app's sidebar
  // 10 clothes rail, left
  s += still(who('hair', C.e, C.d), 114, 238, true)
  s += rect(62, 218, 1, 20, C.T) + rect(106, 218, 1, 20, C.T) + rect(62, 218, 45, 1, C.T)
  s += grids([C.r, C.u, C.y, C.e, C.D, C.w, C.p, C.q].map((f, i) => [['.11.', '1111', '1111', '1111', '1111', '.11.'], { 1: f }, 66 + i * 5, 219]))
  // 8 chicken coop
  s += at(30, 268, disc(12, '#b0884a', '#8a6a3a', 12, 0.6)) + rect(19, 258, 22, 10, 'none', ' stroke="#8a6a3a" stroke-width="1"')
  for (let x = 21; x < 41; x += 4) s += rect(x, 258, 1, 10, '#8a6a3a')
  s += rect(18, 256, 24, 3, '#a07a3a')
  s = s.slice(0, m10) + `<g transform="translate(${LEFT_SHIFT},0)">` + s.slice(m10) + '</g>'
  return s
}

// parasols go over everyone's heads
// the two big parasols share one drawing, colored by --u and --v (never dimmed at night)
export const PARASOL = `<g id="pa">${disc(18, 'var(--u)', 'var(--v)', 8, 0.5)}</g>`
export function canopies() {
  return moved(FRUIT_AT, rect(44, 24, 1, 28, C.g) + `<use x="44" y="24" style="--u:#d2452f;--v:#f2efe6" href="#pa"/>`) +
    moved(CANDY_AT, rect(62, 94, 1, 10, C.g) + at(62, 94, disc(11, '#e8c23a', '#d93a7c', 6, 0.5))) +
    rect(446, 30, 1, 30, C.g) + `<use x="446" y="30" style="--u:#2f8f86;--v:#f2efe6" href="#pa"/>`
}

// string lights over the market
export function lights() {
  // bulbs every 24 along a sagging wire, each third one yellow, with a glow that shows at night
  const wire = 'd="M0 41.5Q240 59.5 480 41.5"'
  return `<path ${wire.replace('41.5Q240 59.5', '40Q240 50').replace('480 41.5', '480 40')} stroke="#5a3a22" stroke-width=".6" fill="none" opacity=".7"/>` +
    `<path class="glow" ${wire} stroke="#ffb347" stroke-width="7" stroke-dasharray="7 17" stroke-dashoffset="-9" fill="none" opacity="0"/>` +
    `<path ${wire} stroke="#e8c23a" stroke-width="3" stroke-dasharray="3 69" stroke-dashoffset="-10.5" fill="none"/>` +
    `<path ${wire} stroke="#d2452f" stroke-width="3" stroke-dasharray="3 21 3 45" stroke-dashoffset="-34.5" fill="none"/>`
}
