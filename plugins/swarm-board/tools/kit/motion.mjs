// Movement: CSS animations shared by everyone who moves alike, actors on tracks, and the crowd that
// clears the middle for the chat.
import { MOVES_ONLY, at, attr, add, cls, lone, num, oneG, resetMoves } from './svg.mjs'

// 'normal': the scene goes about its day. 'out': whoever is in the middle walks off to the sides
// and waits there. 'back': they walk back to where the normal loop starts them.
export let MODE = 'normal'
export const OUT_DUR = 2.5
export let css = ''
let uid = 0
let anims = new Map()
let sideSlot = 0
// start a scene in a mode: every animation, class name and side slot starts over
export function setMode(mode) {
  MODE = mode
  css = ''
  uid = 0
  anims = new Map()
  resetMoves()
  sideSlot = 0
}

const pct = p => `${+p.toFixed(2)}%`
// an animation's delay, left out when there is none
export const wait = d => (d ? ` ${num(d)}s` : '')
const len = n => (n ? `${n}px` : '0')
// One class per distinct animation, shared by everyone who moves alike: `rule` is the class's CSS,
// with @ standing for the name of its keyframes. A looping stepped or linear animation also gets the
// family class s or m, which sets its timing and looping (FAMILIES), so its own rule names only its time.
export const FAMILIES = '.b,.s{animation-timing-function:step-end;animation-iteration-count:infinite}.m{animation-timing-function:linear;animation-iteration-count:infinite}'
export function anim(rule, frames) {
  const key = rule + frames
  if (!anims.has(key)) {
    const n = `k${(uid++).toString(36)}`
    const fam = rule.match(/^(.*animation:@ \S+)( step-end| linear)( -?[\d.]+s)? infinite$/)
    const name = fam ? `${fam[2] === ' linear' ? 'm' : 's'} ${n}` : n
    anims.set(key, name)
    // (a blink's scale is 0 or 1, so it may sit with a transform too; a flip's -1 may not)
    if (!/rotate|scale:-/.test(rule + frames)) MOVES_ONLY.add(n)
    css += `.${n}{${(fam ? fam[1] + (fam[3] ?? '') : rule).replaceAll('@', n)}}@keyframes ${n}{${frames}}`
  }
  return anims.get(key)
}
// keyframes for a stepped value: the base value is shown until the first change, so only changes are kept
function steps(points, base) {
  let k = '', last = base
  for (const [p, v] of points) if (v !== last && p < 100) { k += `${pct(p)}{${v}}`; last = v }
  return k
}
// An actor follows a track of [percent, x, y, facing] where facing is 'r', 'l' or 'u' (seen from behind)
// for the leg of the trip that starts there. Bubbles and held things in `shows` ride along unflipped.
// Someone who turns around is drawn from behind, with `face` (their front, which covers it) shown over it.
export function actor({ track, dur, delay = 0, front, back = '', face = front, shows = [], once = false, style = '' }) {
  const [, x0, y0, f0] = track[0]
  const runs = once ? '1 forwards' : 'infinite'
  const lin = `animation:@ ${dur}s linear${wait(delay)} ${runs}`
  const step = `animation:@ ${dur}s step-end${wait(delay)} ${runs}`
  // a point held in place between two equal neighbours adds nothing to a linear move
  const moves = track.map(([p, x, y]) => [p, x - x0 || y - y0 ? `translate:${len(x - x0)}${y === y0 ? '' : ` ${len(y - y0)}`}` : 'translate:0'])
    .filter(([p, v], i, all) => p > 0 && !(i < all.length - 1 && v === all[i - 1][1] && v === all[i + 1][1]))
  // the end is where it started (the base) when it comes home
  if (moves.at(-1)?.[1] === 'translate:0' && moves.at(-1)[0] === 100) moves.pop()
  const flip = f => (f === 'l' ? 'scale:-1 1' : 'scale:1')
  const base = f => (f === 'l' ? `${flip(f)};` : '')
  const flips = new Set(track.map(([, , , f]) => f === 'l')).size > 1
  const hasBack = track.some(([, , , f]) => f === 'u')
  const turnsAround = new Set(track.map(([, , , f]) => f === 'u')).size > 1
  let inner = front
  if (back && hasBack && !turnsAround) inner = back
  else if (back && turnsAround) {
    const view = f => (f === 'u' ? 'opacity:0' : 'opacity:1')
    inner = back + cls(anim(`${view(f0)};${step}`, steps(track.map(([p, , , f]) => [p, view(f)]), view(f0))), face)
  }
  if (flips) inner = cls(anim(`${base(f0)}${step}`, steps(track.map(([p, , , f]) => [p, flip(f)]), flip(f0))), inner)
  else if (f0 === 'l') inner = `<g transform="scale(-1,1)">${inner}</g>`
  const over = shows.map(([svg, windows]) => blink(svg, windows, dur, delay)).join('')
  const body = inner + over
  let node = moves.length ? cls(anim(lin, moves.map(([p, v]) => `${pct(p)}{${v}}`).join('')), body) : body
  if (style) node = (lone(node) || oneG(node)) && !attr(node, 'style') ? add(node, style) : `<g ${style}>${node}</g>`
  return at(x0, y0, node)
}
// a person (from who()) as an actor; `carry` is held, turning with them
export const walker = (p, opts) => actor({ ...opts, style: p.style, front: p.fw + (opts.carry ?? ''), back: p.bw + (opts.carry ?? ''), face: p.f })

// ---------- making room for the chat ----------
// The app's sidebar covers about the first 97 of 480 units, the chat column about 177 to 405.
const CHAT_MID = 290
const inView = ([x, y]) => x >= 0 && x <= 480 && y >= 36 && y <= 300
// the point at percent p along a track
function along(track, p) {
  for (let j = 1; j < track.length; j++) {
    const [p1, x1, y1] = track[j - 1], [p2, x2, y2] = track[j]
    if (p <= p2) { const k = p2 === p1 ? 0 : (p - p1) / (p2 - p1); return [x1 + (x2 - x1) * k, y1 + (y2 - y1) * k] }
  }
  return track[track.length - 1].slice(1, 3)
}
// the way to face on the leg from a to b: sideways by x, 'u' going up, and going down as before (or 'r')
export const facing = ([x1, y1], [x2, y2], was = 'r') =>
  Math.abs(x2 - x1) >= Math.abs(y2 - y1) ? (x2 < x1 ? 'l' : x2 > x1 ? 'r' : was) : y2 < y1 ? 'u' : was === 'u' ? 'r' : was
// a track through points at a steady pace, from percent p0 to p1, each point facing along the leg that starts there
export function legs(points, p0 = 0, p1 = 100) {
  const d = points.map((p, i) => (i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0))
  const total = d.reduce((a, b) => a + b, 0) || 1
  let run = 0, f = 'r'
  return points.map((p, i) => {
    run += d[i]
    if (i < points.length - 1) f = facing(p, points[i + 1], f)
    return [p0 + ((p1 - p0) * run) / total, p[0], p[1], f]
  })
}
// Someone who walks through the middle: in 'normal' they do `opts`; otherwise they make room. With `opts.route`
// (points [x, y] or [x, y, facing at the end], say through a door into a side room) 'out' walks it from where the
// normal loop starts them and 'back' walks it home again; without it they walk aside to the edges.
export function central(make, opts) {
  if (MODE === 'normal') return make(opts)
  if (opts.route) {
    const pts = [along(opts.track, 0), ...opts.route.map(p => p.slice(0, 2))]
    const way = MODE === 'out' ? pts : pts.toReversed()
    const track = legs(way, 0, 92)
    const end = MODE === 'out' ? opts.route.at(-1)?.[2] ?? track.at(-1)[3] : opts.track[0][3]
    return make({ ...opts, shows: [], once: true, delay: 0, dur: OUT_DUR, track: [...track, [100, ...way.at(-1), end === 'u' ? 'r' : end]] })
  }
  const start = inView(along(opts.track, 0)) ? along(opts.track, 0) : along(opts.track, 50)
  const left = start[0] < CHAT_MID
  const slot = sideSlot++
  // the left side waits between the sidebar and the chat column, above the clothes rail (cho-saigon's stalls fill the corner under the agent market)
  const edge = left ? [106 + (slot % 5) * 14, Math.max(40, Math.min(210, start[1]))] : [418 + (slot % 3) * 8, Math.max(70, Math.min(290, start[1]))]
  const out = left ? 'l' : 'r', inward = left ? 'r' : 'l'
  if (MODE === 'out') {
    return make({ ...opts, shows: [], once: true, delay: 0, dur: OUT_DUR,
      track: [[0, ...start, out], [92, ...edge, out], [100, ...edge, inward]] })
  }
  const home = along(opts.track, 0)
  const target = inView(home) ? home : [left ? -20 : 500, edge[1]]
  const face = target[0] < edge[0] ? 'l' : 'r'
  return make({ ...opts, shows: [], once: true, delay: 0, dur: OUT_DUR, track: [[0, ...edge, face], [100, ...target, opts.track[0][3]]] })
}
// shown only inside the given windows of a loop
export const blink = (svg, windows, dur, delay = 0) => cls('b' + anim(`animation:@ ${num(dur)}s step-end${wait(delay)} infinite`,
  windows.map(([a, b]) => `${pct(a)}{scale:1}` + (b < 100 ? `${pct(b)}{scale:0}` : '')).join('')).slice(1), svg)
export const bob = (svg, dy = 1, dur = 1.2, delay = 0) => cls(anim(`animation:@ ${num(dur)}s step-end${wait(delay)} infinite`, `50%{translate:0 ${dy}px}`), svg)
// walk a straight line forever
export function stroll(p, from, to, speed, delay = 0) {
  const f = Math.abs(to[0] - from[0]) < Math.abs(to[1] - from[1]) ? (to[1] < from[1] ? 'u' : 'r') : (to[0] < from[0] ? 'l' : 'r')
  const dur = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / speed)
  return central(o => walker(p, o), { track: [[0, ...from, f], [100, ...to, f]], dur, delay })
}
// someone who stays put in 'normal' (drawn as `normalSvg`) and walks aside otherwise (or along `route`, as central's)
export const hang = (p, x, y, f, normalSvg, route) =>
  central(o => (MODE === 'normal' ? normalSvg : walker(p, o)), { track: [[0, x, y, f], [100, x, y, f]], dur: 10, route })
