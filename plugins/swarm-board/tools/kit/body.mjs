// People put together from parts, animals, and speech bubbles.
import { lift } from './color.mjs'
import { add, at, grid, lone } from './svg.mjs'

// colors set on a person's wrapper (`--t` and friends), dimmed at night by nightRules (scene.mjs)
export const WORN = new Set()
// a character's drawing, marked so the night rules can dim its light colors
export const DRAWN = []
export const pp = svg => (DRAWN.push(svg), `<g class="p">${svg}</g>`)
// two leg frames, shown in turn while walking
export const legs = (frames, map, ox, oy) => `<g class="fa">${grid(frames[0], map, ox, oy)}</g><g class="fb">${grid(frames[1], map, ox, oy)}</g>`

const use = (id, cls = '') => `<use${cls ? ` class="${cls}"` : ''} href="#${id}"/>`
// a whole pose (a body with its legs) drawn once in <defs>, so each person is one <use>
export const POSE_DEFS = new Map()
const pose = (id, parts) => (POSE_DEFS.set(id, `<g id="${id}">${parts}</g>`), use(id))

// Set by people(): the drawings of every body part, and the usual legs and hair (set once on the whole scene).
export let PEOPLE_DEFS = ''
export let USUAL = {}
let VAR = {}, usual = {}, H = {}

// Every body is drawn once in <defs>, colored by --t (top), --l (legs), --a (hair), and reused with <use>.
// Bodies are put together from parts: a head (front H, back K), the shared torso, and shorts or a dress hem;
// a kid has its own smaller parts. `palette` is the theme's lifted palette; feet stand on 0,0, facing right.
// adult: { heads: { kind: [front rows, back rows] }, torso, shorts, dress, legs: [frame A, frame B] }
// kid: { head, back, torso, shorts, legs }   usual: { l, a, stool } the legs, hair and stool most people have
export function people({ palette, adult, kid, usual: u0 }) {
  VAR = { ...palette, t: 'var(--t)', l: 'var(--l)', a: 'var(--a)' }
  usual = u0
  USUAL = { l: lift(u0.l), a: lift(u0.a) }
  const g = (id, svg) => `<g id="${id}">${svg}</g>`
  const u = (...ids) => ids.map(id => `<use href="#${id}"/>`).join('')
  // each part is stacked on the ones below it: legs, then shorts, torso and head
  // (the hem, shorts or dress, is one row; every head kind has as many rows as the first)
  const place = (p, head) => {
    const x = -p.torso[0].length / 2, l = p.legs[0].length, t = l + 1 + p.torso.length
    return { x, legs: -l, hem: -l - 1, torso: -t, head: -t - head, h: t + head }
  }
  const A = place(adult, Object.values(adult.heads)[0][0].length), K = place(kid, kid.head.length)
  H = { adult: A.h, kid: K.h }
  let d = g('to', grid(adult.torso, VAR, A.x, A.torso)) + g('sh', grid(adult.shorts, VAR, A.x, A.hem)) + g('dr', grid(adult.dress, VAR, A.x, A.hem))
  for (const [kind, [front, back]] of Object.entries(adult.heads)) {
    d += g(kind + 'H', grid(front, VAR, A.x, A.head)) + g(kind + 'K', grid(back, VAR, A.x, A.head))
    d += g(kind + 'T', u(kind + 'H', 'to')) + g(kind + 'F', u(kind + 'T', 'sh')) + g(kind + 'B', u(kind + 'K', 'to', 'sh'))
    d += g(kind + 'DF', u(kind + 'T', 'dr')) + g(kind + 'DB', u(kind + 'K', 'to', 'dr'))
  }
  d += g('kidH', grid(kid.head, VAR, K.x, K.head)) + g('kidK', grid(kid.back, VAR, K.x, K.head))
  d += g('kto', grid(kid.torso, VAR, K.x, K.torso)) + g('ksh', grid(kid.shorts, VAR, K.x, K.hem))
  d += g('kidT', u('kidH', 'kto')) + g('kidF', u('kidT', 'ksh')) + g('kidB', u('kidK', 'kto', 'ksh'))
  d += g('LA', grid(adult.legs[0], VAR, A.x, A.legs)) + g('LB', grid(adult.legs[1], VAR, A.x, A.legs))
  d += g('KA', grid(kid.legs[0], VAR, K.x, K.legs)) + g('KB', grid(kid.legs[1], VAR, K.x, K.legs))
  // marked on each drawing, since a <use> copies the drawing and not what holds it
  DRAWN.push(d)
  PEOPLE_DEFS = d.replaceAll('<g id="', '<g class="p" id="')
}

// who: a person of a head kind (or 'kid') in a top t, legs l and hair a (a dress for an adult with `dress`).
// It returns { f: front, b: back, fw/bw: walking, fs/bs: standing, top: head and torso only, sit(stool): seated,
// wrap: sets the colors, style, h: height }. A person's wrapper sets only the colors that differ from USUAL.
export function who(kind, t, l = usual.l, a = usual.a, dress = false) {
  const worn = Object.entries({ t, l, a }).map(([k, v]) => [k, lift(v)]).filter(([k, v]) => USUAL[k] !== v)
  worn.forEach(([k, v]) => WORN.add(`${k}:${v}`))
  const paint = list => `style="${list.map(([k, v]) => `--${k}:${v}`).join(';')}"`
  const style = paint(worn)
  const wrap = s => (lone(s) ? add(s, style) : `<g ${style}>${s}</g>`)
  // seated on a stool, which is painted in the legs' color since a seated person shows none
  const sit = stool => {
    const l = lift(stool)
    WORN.add(`l:${l}`)
    const top = kind === 'kid' ? 'kidT' : kind + 'T'
    return add(pose(top + 'P', grid(['llll', 'l..l'], VAR, -2, -2) + add(use(top), 'y="-2"')), paint([...worn.filter(([k]) => k !== 'l'), ['l', l]]))
  }
  const kid = kind === 'kid'
  const k = kid ? 'kid' : kind + (dress ? 'D' : '')
  const [A, B] = kid ? ['KA', 'KB'] : ['LA', 'LB']
  const walk = use(A, 'fa') + use(B, 'fb')
  return { f: use(k + 'F'), b: use(k + 'B'), fw: pose(k + 'W', use(k + 'F') + walk), bw: pose(k + 'V', use(k + 'B') + walk),
    fs: pose(k + 'S', use(k + 'F') + use(A)), bs: pose(k + 'R', use(k + 'B') + use(A)), top: use(kid ? 'kidT' : kind + 'T'), sit, wrap, style, h: kid ? H.kid : H.adult }
}
export const still = (p, x, y, flip = false) => at(x, y, p.wrap(p.fs), flip)
export const seated = (p, x, y, flip = false, stool = usual.stool) => at(x, y, p.sit(stool), flip)

// Speech bubbles, white, each with a 5x3 icon in palette characters: bubbles(icons) draws them for <defs>,
// bubble(name, h) shows one just above the head of someone h units tall (drawn for 12, moved for any other h).
export const bubbles = icons => `<g id="bu">${grid(['.zzzzzzz.', 'zzzzzzzzz', 'zzzzzzzzz', 'zzzzzzzzz', '.zzzzzzz.', '...zz....', '...z.....'], { z: '#ffffff' }, -4, -21)}</g>` +
  Object.entries(icons).map(([k, rows]) => `<g id="i${k}"><use href="#bu"/>${grid(rows, {}, -2, -20)}</g>`).join('')
export const bubble = (icon, h = 12) => `<use${h === 12 ? '' : ` y="${12 - h}"`} href="#i${icon}"/>`
