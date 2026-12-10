// Builds hooks/scene.ts: a Saigon market seen from above at a slant (like a pixel RPG),
// where little stories play out. Run: node tools/build-scene.mjs  (the mod never runs this file)
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { DEF } from '../hooks/palette.js'

// ---------- palette ----------
const C = {
  k: '#2a1c14', s: '#e2a676', M: '#a0402a', h: '#ead48e', H: '#b8994d', a: '#2a1c14', A: '#d9d4cc',
  o: '#7a4a24', B: '#b07a3c', b: '#8a5a2a', m: '#f2a33a', D: '#d93a7c', G: '#5aa84a', L: '#2f7a32',
  R: '#c8322c', w: '#f2efe6', z: '#ffffff', y: '#e8c23a', c: '#3b7fd0', g: '#9aa3a8', x: '#c9d6dc',
  r: '#d2452f', e: '#2f8f86', p: '#7a4fa0', u: '#3b6fb5', n: '#8a5a32', N: '#6a4024', d: '#3a3550',
  q: '#e07a2a', t: '#d8a24a', T: '#8a6a3a', i: '#f4b6c8', v: '#58b0a0', W: '#7fb6d8',
}

// ---------- characters stay clear of the chat's words ----------
// Every color a person or animal wears keeps at least TEXT_GAP:1 contrast from the chat's text in the
// mode it shows, so a passer-by behind a line of text never reads as part of it. By day the words are
// near-black, so dark hair, legs and eyes are lifted (`lift`, baked into the art); at night the words are
// near-white, so light shirts, skin and fur are dimmed by CSS (`nightRules`).
const TEXT_GAP = 3
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = hex => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const mix = (a, b, t) => '#' + rgb(a).map((c, i) => Math.round((c + (rgb(b)[i] - c) * t) * 255).toString(16).padStart(2, '0')).join('')
// the least mix of `hex` toward `to` that stands TEXT_GAP:1 from `text`
function clear(hex, text, to) {
  if (ratio(hex, text) >= TEXT_GAP) return hex
  let lo = 0, hi = 1
  for (let i = 0; i < 20; i++) { const t = (lo + hi) / 2; ratio(mix(hex, to, t), text) >= TEXT_GAP ? (hi = t) : (lo = t) }
  return mix(hex, to, hi)
}
const DAY_TEXT = DEF.light.gray.anchors['text-primary'], NIGHT_TEXT = DEF.dark.gray.anchors['text-primary']
const NIGHT = DEF.dark.gray.anchors['surface-0']
const lift = hex => clear(hex, DAY_TEXT, '#ffffff')
const dim = hex => clear(hex, NIGHT_TEXT, NIGHT)
// the palette characters are drawn in
const CC = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, lift(v)]))
// colors set on a person's wrapper (`--t` and friends), dimmed at night by `nightRules`
const WORN = new Set()

// One stroked <path> per color from rows of characters; '.' is empty. Each run of a color is a
// 1-unit line through the middle of its row, moved to relative to the end of the last one.
const num = n => String(n).replace(/^(-?)0\./, '$1.')
// a worn color (var(--t) and friends) is painted by a class: T, L or A
// and every other stroke color by a short class (cN), written into the CSS once
const STROKES = new Map()
const strokeClass = color => STROKES.get(color) ?? (STROKES.set(color, `c${STROKES.size.toString(36)}`), STROKES.get(color))
const paint = color => `class="${color.startsWith('var(') ? color[6].toUpperCase() : strokeClass(color)}"`
function grid(rows, map = {}, ox = 0, oy = 0) {
  return grids([[rows, map, ox, oy]])
}
// several drawings [rows, map, ox, oy] at once, still one path per color
function grids(list) {
  const byColor = new Map()
  for (const [rows, map = {}, ox = 0, oy = 0] of list) rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.' || ch === ' ') { x++; continue }
      let end = x
      while (end < row.length && row[end] === ch) end++
      const color = map[ch] ?? C[ch]
      if (!color) throw new Error(`no color for ${ch}`)
      byColor.set(color, [...(byColor.get(color) ?? []), [ox + x, oy + y + 0.5, end - x]])
      x = end
    }
  })
  return [...byColor].map(([color, runs]) => {
    let d = '', cx, cy
    for (const [x, y, w] of runs) {
      d += cx === undefined ? `M${num(x)} ${num(y)}` : `m${x - cx}${y < cy ? '' : ' '}${y - cy}`
      d += `h${w}`
      ;[cx, cy] = [x + w, y]
    }
    return `<path ${paint(color)} d="${d}"/>`
  }).join('')
}
const rect = (x, y, w, h, fill, extra = '') => extra
  ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`
  : `<path fill="${fill}" d="M${x} ${y}h${w}v${h}h${-w}z"/>`
// A lone <use> or <g> takes a place or a class itself; anything else is wrapped in a <g>. This keeps the
// same picture: CSS translate, rotate and scale apply outside the transform attribute, as an outer <g> would.
// classes that only move or fade, so a transform can sit on the same <g> (see anim())
const FADES = ['b', 'p', 'fa', 'fb']
FADES.push('m') // (class names differ by more than case: some pages match them case-blind)
let MOVES_ONLY = new Set(FADES)
const lone = svg => /^<use [^>]*\/>$/.test(svg)
function oneG(svg) {
  if (!svg.startsWith('<g ')) return false
  let depth = 0
  for (const m of svg.matchAll(/<g[ >]|<\/g>/g)) {
    depth += m[0] === '</g>' ? -1 : 1
    if (depth === 0) return m.index + 4 === svg.length
  }
  return false
}
const attr = (svg, a) => svg.slice(0, svg.indexOf('>')).includes(` ${a}=`)
const add = (svg, a) => svg.replace(/^<(use|g) /, `<$1 ${a} `)
const cls = (c, svg) => (lone(svg) || oneG(svg)) && !attr(svg, 'class') ? add(svg, `class="${c}"`) : `<g class="${c}">${svg}</g>`
function at(x, y, svg, flip = false) {
  if (!x && !y && !flip) return svg
  if (!flip && lone(svg) && !attr(svg, 'x')) {
    const y0 = +(svg.match(/ y="([^"]+)"/)?.[1] ?? 0)
    return add(svg.replace(/ y="[^"]+"/, ''), `x="${x}" y="${y + y0}"`)
  }
  const move = `transform="${[x || y ? `translate(${x},${y})` : '', flip ? 'scale(-1,1)' : ''].filter(Boolean).join(' ')}"`
  const classes = svg.slice(0, svg.indexOf('>')).match(/ class="([^"]+)"/)?.[1].split(' ') ?? []
  return oneG(svg) && !attr(svg, 'transform') && classes.every(c => MOVES_ONLY.has(c)) ? add(svg, move) : `<g ${move}>${svg}</g>`
}

// a pixel disc, squashed for a slanted view, optionally striped in wedges (parasols)
function disc(r, c1, c2 = c1, wedges = 8, squash = 1) {
  const rows = []
  const ry = Math.max(1, Math.round(r * squash))
  for (let y = -ry; y < ry; y++) {
    let row = ''
    for (let x = -r; x < r; x++) {
      const yy = (y + 0.5) / squash
      const inside = (x + 0.5) ** 2 + yy ** 2 <= r * r
      const w = Math.floor(((Math.atan2(yy, x + 0.5) + Math.PI) / (2 * Math.PI)) * wedges)
      row += inside ? (w % 2 ? '2' : '1') : '.'
    }
    rows.push(row)
  }
  return grid(rows, { 1: c1, 2: c2 }, -r, -ry)
}

// ---------- people: standing, facing right, feet on 0,0 ----------
const HEAD = {
  hair: ['...aaaa...', '..aaaaaa..', '..aasssa..', '..assksk..', '..asssss..', '...ssMs...'],
  hat: ['....hh....', '...hhhh...', '..hhHhhh..', 'HHHHHHHHHH', '...sksks..', '...ssMs...'],
  bun: ['....aa....', '...aaaa...', '..aasssa..', '..assksk..', '..asssss..', '...ssMs...'],
}
const BACK = {
  hair: ['...aaaa...', '..aaaaaa..', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '...ssss...'],
  hat: ['....hh....', '...hhhh...', '..hhhhhh..', 'HHHHHHHHHH', '...aaaa...', '...ssss...'],
  bun: ['....aa....', '...aaaa...', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '...ssss...'],
}
const TORSO = ['..tttttt..', '.stttttts.', '.stttttts.', '..llllll..']
const LEGS = [['..ll..ll..', '..kk..kk..'], ['...llll...', '...kkkk...']]
const KID = ['..aaaa..', '.aaaaaa.', '.asksks.', '..ssMs..', '.tttttt.', 'stttttts', '.llllll.']
const KID_BACK = ['..aaaa..', '.aaaaaa.', '.aaaaaa.', '..ssss..', '.tttttt.', 'stttttts', '.llllll.']
const KID_LEGS = [['.ll..ll.', '.kk..kk.'], ['..llll..', '..kkkk..']]

const legs = (frames, map, ox, oy) => `<g class="fa">${grid(frames[0], map, ox, oy)}</g><g class="fb">${grid(frames[1], map, ox, oy)}</g>`
// Every body is drawn once in <defs>, colored by --t (top), --l (legs), --a (hair), and reused with <use>.
const VAR = { ...CC, t: 'var(--t)', l: 'var(--l)', a: 'var(--a)' }
// a character's drawing, marked so the night rules can dim its light colors
const DRAWN = []
const pp = svg => (DRAWN.push(svg), `<g class="p">${svg}</g>`)
// Bodies are put together from parts: a head (front H, back K), the shared torso, and shorts or a dress hem.
const PEOPLE_DEFS = (() => {
  const g = (id, svg) => `<g id="${id}">${svg}</g>`
  const u = (...ids) => ids.map(id => `<use href="#${id}"/>`).join('')
  let d = g('to', grid(TORSO.slice(0, 3), VAR, -5, -6)) + g('sh', grid(TORSO.slice(3), VAR, -5, -3)) + g('dr', grid(['..tttttt..'], VAR, -5, -3))
  for (const kind of ['hair', 'hat', 'bun']) {
    d += g(kind + 'H', grid(HEAD[kind], VAR, -5, -12)) + g(kind + 'K', grid(BACK[kind], VAR, -5, -12))
    d += g(kind + 'T', u(kind + 'H', 'to')) + g(kind + 'F', u(kind + 'T', 'sh')) + g(kind + 'B', u(kind + 'K', 'to', 'sh'))
    d += g(kind + 'DF', u(kind + 'T', 'dr')) + g(kind + 'DB', u(kind + 'K', 'to', 'dr'))
  }
  d += g('kidH', grid(KID.slice(0, 4), VAR, -4, -9)) + g('kidK', grid(KID_BACK.slice(0, 4), VAR, -4, -9))
  d += g('kto', grid(KID.slice(4, 6), VAR, -4, -5)) + g('ksh', grid(KID.slice(6), VAR, -4, -3))
  d += g('kidT', u('kidH', 'kto')) + g('kidF', u('kidT', 'ksh')) + g('kidB', u('kidK', 'kto', 'ksh'))
  d += g('LA', grid(LEGS[0], VAR, -5, -2)) + g('LB', grid(LEGS[1], VAR, -5, -2))
  d += g('KA', grid(KID_LEGS[0], VAR, -4, -2)) + g('KB', grid(KID_LEGS[1], VAR, -4, -2))
  // marked on each drawing, since a <use> copies the drawing and not what holds it
  DRAWN.push(d)
  return d.replaceAll('<g id="', '<g class="p" id="')
})()
const use = (id, cls = '') => `<use${cls ? ` class="${cls}"` : ''} href="#${id}"/>`
// a whole pose (a body with its legs) drawn once in <defs>, so each person is one <use>
const POSE_DEFS = new Map()
const pose = (id, parts) => (POSE_DEFS.set(id, `<g id="${id}">${parts}</g>`), use(id))
// who: { f: front, b: back, walk: walking legs, stand: still legs, top: head+torso only (seated), wrap: sets the colors }
// the usual legs and hair, set once on the whole scene; a person's wrapper sets only what differs
const USUAL = { l: lift(C.d), a: lift(C.a) }
function who(kind, t, l = C.d, a = C.a, dress = false) {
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
  // f: front, b: back, fw/bw: walking, fs: standing, top: head and torso only (seated), wrap: sets the colors
  return { f: use(k + 'F'), b: use(k + 'B'), fw: pose(k + 'W', use(k + 'F') + walk), bw: pose(k + 'V', use(k + 'B') + walk),
    fs: pose(k + 'S', use(k + 'F') + use(A)), bs: pose(k + 'R', use(k + 'B') + use(A)), top: use(kid ? 'kidT' : kind + 'T'), sit, wrap, style, h: kid ? 9 : 12 }
}
const still = (p, x, y, flip = false) => at(x, y, p.wrap(p.fs), flip)
const seated = (p, x, y, flip = false, stool = C.c) => at(x, y, p.sit(stool), flip)

// ---------- animals and things, facing right, feet on 0,0 ----------
const DOG = (n = C.n) => pp(grid(['.......NN.', 'n......nkn', '.nnnnnnnnk', '.nnnnnnn..'], { ...CC, n: lift(n) }, -5, -6) +
  legs([['.n.n..n.n.', '.n.n..n.n.'], ['..nn...nn.', '..nn...nn.']], { ...CC, n: lift(n) }, -5, -2))
const DOG_SLEEP = pp(grid(['.NN.......', 'nnnnnnnnn.', 'nknnnnnnnn', '.nnnnnnnn.'], CC, -5, -4))
const CAT = pp(grid(['q....q.q', 'q....qqq', '.qqqqqkq', '.qqqqqq.'], CC, -4, -5) + legs([['.q.q.q.q'], ['..q.q.q.']], CC, -4, -1))
const CHICK = pp(grid(['....r.', '...zkq', 'z..zzz', 'zzzzzz', '.zzzz.'], CC, -3, -6) + legs([['..q.q.'], ['...qq.']], CC, -3, -1))
const FISH_ROWS = ['xxxx.x', 'xkxxxx'], FISH_MAP = { x: '#7f949e' }
// small things drawn once in <defs> and reused
const THING_DEFS = `<g id="pg">${pp(grid(['..gk', 'gggq', '.q..'], CC, -2, -3))}</g><g id="fs">${grid(FISH_ROWS, FISH_MAP, -3, -1)}</g>`
const FISH = '<use href="#fs"/>'
const PIGEON = '<use href="#pg"/>'
const BAG = grid(['.r.', 'rrr', 'rrr'], {}, -1, -1)
const BILL = grid(['GGG', 'GyG'], {}, -1, -1)
const CANDY = grid(['y.D.y', '.DDD.'], {}, -2, -1)
// a basket of two fruits, as an entry for grids()
const basket = (x, y, f1, f2) => [['.1212.', '212121', 'BBBBBB', 'BbBbBb', '.BBBB.'], { 1: f1, 2: f2 }, x - 3, y - 4]
const BOWL_ROWS = ['zttz', '.zz.']
const WHEEL = ['.kk.', 'kggk', '.kk.']
const STOOL = c => grid(['cccc', 'c..c'], { c }, -2, -2)
const TEAR = grid(['W....W', 'W....W'], {}, -3, -6)

// speech bubble above a head of height h, with a 5x3 icon
const ICON = {
  ask: ['.kk..', '...k.', '..k..'], dots: ['.....', 'k.k.k', '.....'], money: ['GGGGG', 'GyGyG', 'GGGGG'],
  bang: ['..r..', '..r..', '..k..'], heart: ['.D.D.', '.DDD.', '..D..'], candy: ['y.D.y', '.DDD.', 'y.D.y'],
  cry: ['u...u', 'u...u', '.kkk.'], angry: ['r.r.r', '.rrr.', 'r.r.r'], zzz: ['kkk..', '.k...', 'kkk..'],
  honk: ['r.r.r', '.....', 'r.r.r'], bone: ['z...z', 'zzzzz', 'z...z'], ouch: ['r...r', '.r.r.', 'r...r'],
  fish: ['xxx.x', 'xkxxx', 'xxx.x'], note: ['..kk.', '..k..', 'kk...'],
}
const BUBBLE_DEFS = `<g id="bu">${grid(['.zzzzzzz.', 'zzzzzzzzz', 'zzzzzzzzz', 'zzzzzzzzz', '.zzzzzzz.', '...zz....', '...z.....'], {}, -4, -21)}</g>` +
  Object.entries(ICON).map(([k, rows]) => `<g id="i${k}"><use href="#bu"/>${grid(rows, {}, -2, -20)}</g>`).join('')
const bubble = (icon, h = 12) => `<use${h === 12 ? '' : ` y="${12 - h}"`} href="#i${icon}"/>`

// ---------- animation helpers ----------
let css = ''
let uid = 0
const pct = p => `${+p.toFixed(2)}%`
// an animation's delay, left out when there is none
const wait = d => (d ? ` ${num(d)}s` : '')
const len = n => (n ? `${n}px` : '0')
// One class per distinct animation, shared by everyone who moves alike: `rule` is the class's CSS,
// with @ standing for the name of its keyframes. A looping stepped or linear animation also gets the
// family class s or m, which sets its timing and looping (FAMILIES), so its own rule names only its time.
let anims = new Map()
const FAMILIES = '.b,.s{animation-timing-function:step-end;animation-iteration-count:infinite}.m{animation-timing-function:linear;animation-iteration-count:infinite}'
function anim(rule, frames) {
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
function actor({ track, dur, delay = 0, front, back = '', face = front, shows = [], once = false, style = '' }) {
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
// a person as an actor
const walker = (p, opts) => actor({ ...opts, style: p.style, front: p.fw + (opts.carry ?? ''), back: p.bw + (opts.carry ?? ''), face: p.f })

// ---------- making room for the chat ----------
// 'normal': the market goes about its day. 'out': whoever is in the middle walks off to the sides
// and waits there. 'back': they walk back to where the normal loop starts them.
let MODE = 'normal'
const OUT_DUR = 2.5
// The app's sidebar covers about the first 97 of 480 units, the chat column about 177 to 405.
const LEFT_SHIFT = 80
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
let sideSlot = 0
// Someone who walks through the middle: in 'normal' they do `opts`; otherwise they make room.
function central(make, opts) {
  if (MODE === 'normal') return make(opts)
  const start = inView(along(opts.track, 0)) ? along(opts.track, 0) : along(opts.track, 50)
  const left = start[0] < CHAT_MID
  const slot = sideSlot++
  const edge = [left ? 146 + (slot % 4) * 7 : 418 + (slot % 3) * 8, Math.max(70, Math.min(290, start[1]))]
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
const blink = (svg, windows, dur, delay = 0) => cls('b' + anim(`animation:@ ${num(dur)}s step-end${wait(delay)} infinite`,
  windows.map(([a, b]) => `${pct(a)}{scale:1}` + (b < 100 ? `${pct(b)}{scale:0}` : '')).join('')).slice(1), svg)
const bob = (svg, dy = 1, dur = 1.2, delay = 0) => cls(anim(`animation:@ ${num(dur)}s step-end${wait(delay)} infinite`, `50%{translate:0 ${dy}px}`), svg)
// walk a straight line forever
function stroll(p, from, to, speed, delay = 0) {
  const f = Math.abs(to[0] - from[0]) < Math.abs(to[1] - from[1]) ? (to[1] < from[1] ? 'u' : 'r') : (to[0] < from[0] ? 'l' : 'r')
  const dur = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / speed)
  return central(o => walker(p, o), { track: [[0, ...from, f], [100, ...to, f]], dur, delay })
}

// ---------- the ground ----------
function ground() {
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
function stalls() {
  let s = ''
  const m1 = s.length // the left-hand stalls sit clear of the app's sidebar
  // 1 fruit mat
  s += still(VENDOR.fruit, 46, 52) + rect(28, 50, 62, 36, '#3b6fb5') + rect(29, 51, 60, 34, '#4c82c4')
  s += grids([[38, 62, C.m, C.q], [50, 62, C.D, C.G], [62, 62, C.y, C.G], [76, 62, C.R, C.D], [44, 78, C.G, C.L], [58, 78, C.m, C.y], [72, 78, C.D, C.R]]
    .map(b => basket(...b)))
  // 2 candy stand
  s += still(VENDOR.candy, 42, 104) + rect(24, 104, 38, 4, '#a07040') + rect(24, 108, 38, 12, C.t) + rect(24, 108, 38, 1, '#f0c878')
  s += grids([[29, C.D], [36, C.y], [43, C.G], [50, C.c], [57, C.i]].map(([x, f]) => [['.zz.', 'z11z', 'z11z', 'zzzz'], { 1: f }, x - 2, 100]))
  // 3 fish boxes
  s += still(VENDOR.fish, 44, 184) + rect(20, 184, 22, 12, C.z) + rect(21, 185, 20, 10, '#e3f1f6') + rect(46, 184, 22, 12, C.z) + rect(47, 185, 20, 10, '#e3f1f6')
  s += grids([[27, 188], [34, 192], [53, 188]].map(([x, y]) => [FISH_ROWS, FISH_MAP, x - 3, y - 1]))
  s = s.slice(0, m1) + `<g transform="translate(${LEFT_SHIFT},0)">` + s.slice(m1) + '</g>'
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
const PARASOL = `<g id="pa">${disc(18, 'var(--u)', 'var(--v)', 8, 0.5)}</g>`
function canopies() {
  return `<g transform="translate(${LEFT_SHIFT},0)">` + rect(44, 24, 1, 28, C.g) + `<use x="44" y="24" style="--u:#d2452f;--v:#f2efe6" href="#pa"/>` +
    rect(62, 94, 1, 10, C.g) + at(62, 94, disc(11, '#e8c23a', '#d93a7c', 6, 0.5)) + '</g>' +
    rect(446, 30, 1, 30, C.g) + `<use x="446" y="30" style="--u:#2f8f86;--v:#f2efe6" href="#pa"/>`
}

// string lights over the market
function lights() {
  // bulbs every 24 along a sagging wire, each third one yellow, with a glow that shows at night
  const wire = 'd="M0 41.5Q240 59.5 480 41.5"'
  return `<path ${wire.replace('41.5Q240 59.5', '40Q240 50').replace('480 41.5', '480 40')} stroke="#5a3a22" stroke-width=".6" fill="none" opacity=".7"/>` +
    `<path class="glow" ${wire} stroke="#ffb347" stroke-width="7" stroke-dasharray="7 17" stroke-dashoffset="-9" fill="none" opacity="0"/>` +
    `<path ${wire} stroke="#e8c23a" stroke-width="3" stroke-dasharray="3 69" stroke-dashoffset="-10.5" fill="none"/>` +
    `<path ${wire} stroke="#d2452f" stroke-width="3" stroke-dasharray="3 21 3 45" stroke-dashoffset="-34.5" fill="none"/>`
}

// ---------- the stories ----------
function stories() {
  let s = ''

  const mABC = s.length // the left-hand stalls sit clear of the app's sidebar
  // A. haggling over fruit, then paying (12s)
  {
    const D = 12
    s += blink(at(46, 52, bubble('money')), [[22, 40]], D) + blink(at(46, 52, bubble('heart')), [[86, 99]], D)
    const buyer = who('bun', C.i, C.d)
    s += actor({ track: [[0, 102, 80, 'l'], [100, 102, 80, 'l']], dur: D, front: bob(buyer.wrap(buyer.fs)),
      shows: [[bubble('ask'), [[2, 20]]], [bubble('angry'), [[42, 58]]], [bubble('dots'), [[60, 70]]]] })
    s += actor({ track: [[0, 96, 72, 'r'], [70, 96, 72, 'r'], [80, 52, 44, 'r'], [100, 52, 44, 'r']], dur: D, front: '', shows: [[BILL, [[70, 80]]]] })
    s += actor({ track: [[0, 52, 44, 'r'], [80, 52, 44, 'r'], [90, 96, 72, 'r'], [100, 96, 72, 'r']], dur: D, front: '', shows: [[BAG, [[80, 99]]]] })
  }

  // B. a kid begs mum for candy, bawls, and gets it (14s)
  {
    const D = 14
    s += blink(at(42, 104, bubble('money')), [[64, 72]], D)
    const mum = who('hat', C.e, C.w, C.a, true)
    s += walker(mum, { track: [[0, 86, 126, 'r'], [16, 86, 126, 'r'], [20, 98, 126, 'l'], [26, 86, 126, 'l'], [100, 86, 126, 'l']], dur: D,
      shows: [[bubble('dots'), [[26, 42]]], [bubble('angry'), [[44, 54]]]] })
    const kid = who('kid', C.r)
    s += walker(kid, {
      track: [[0, 76, 128, 'l'], [10, 76, 128, 'r'], [12, 78, 128, 'l'], [14, 76, 128, 'r'], [16, 78, 128, 'l'], [18, 76, 128, 'l'],
        [30, 76, 129, 'l'], [32, 76, 127, 'l'], [34, 76, 129, 'l'], [36, 76, 127, 'l'], [38, 76, 129, 'l'],
        [56, 76, 128, 'l'],
        [66, 52, 118, 'l'], [74, 52, 118, 'r'], [86, 76, 128, 'r'], [88, 76, 125, 'r'], [90, 76, 128, 'r'], [92, 76, 125, 'r'], [94, 76, 128, 'l'], [100, 76, 128, 'l']],
      dur: D, shows: [[bubble('candy', 9), [[0, 22]]], [bubble('cry', 9), [[24, 56]]], [TEAR, [[24, 56]]], [at(4, -5, CANDY), [[74, 100]]], [bubble('heart', 9), [[86, 100]]]],
    })
    s += actor({ track: [[0, 82, 116, 'r'], [58, 82, 116, 'r'], [66, 40, 100, 'r'], [100, 40, 100, 'r']], dur: D, front: '', shows: [[BILL, [[58, 66]]]] })
  }

  // C. a cat pinches a fish, the fishmonger gives chase (16s)
  {
    const D = 16
    s += blink(at(60, 190, FISH), [[0, 38], [96, 100]], D)
    s += actor({
      track: [[0, 104, 174, 'l'], [36, 64, 190, 'l'], [40, 64, 190, 'r'], [60, 130, 176, 'r'], [68, 166, 160, 'r'], [90, 166, 160, 'l'], [100, 104, 174, 'l']],
      dur: D, front: CAT, shows: [[at(5, -4, FISH), [[38, 90]]], [bubble('fish', 6), [[20, 36]]]] })
    const fishmonger = who('hair', C.w, C.u)
    s += blink(walker(fishmonger, {
      track: [[0, 44, 200, 'r'], [40, 44, 200, 'r'], [44, 54, 198, 'r'], [58, 116, 186, 'r'], [64, 124, 184, 'l'], [86, 44, 200, 'l'], [88, 44, 200, 'r'], [100, 44, 200, 'r']],
      dur: D, shows: [[bubble('bang'), [[40, 58]]], [bubble('angry'), [[60, 82]]]] }), [[40, 88]], D)
  }

  s = s.slice(0, mABC) + `<g transform="translate(${LEFT_SHIFT},0)">` + s.slice(mABC) + '</g>'
  // D. a sleeping dog wakes, bites a passer-by and chases him off (18s)
  {
    const D = 18
    if (MODE === 'normal') {
      s += blink(at(176, 262, DOG_SLEEP), [[0, 38], [88, 100]], D) + blink(at(176, 262, bubble('zzz', 4)), [[4, 30]], D)
      s += actor({
        track: [[0, 176, 262, 'l'], [38, 176, 262, 'l'], [40, 172, 260, 'l'], [44, 170, 260, 'r'], [56, 205, 252, 'r'], [66, 242, 258, 'r'], [72, 248, 258, 'l'], [86, 176, 262, 'l'], [100, 176, 262, 'l']],
        dur: D, front: blink(DOG(), [[38, 88]], D), shows: [[bubble('angry', 6), [[40, 56]]], [bubble('bone', 6), [[74, 86]]]] })
    } else {
      // the dog trots off to doze by the coop
      s += actor({ track: MODE === 'out' ? [[0, 176, 262, 'l'], [100, 104, 280, 'l']] : [[0, 104, 280, 'r'], [100, 176, 262, 'l']], dur: OUT_DUR, once: true, front: DOG() })
    }
    s += central(o => blink(walker(who('hair', C.u, C.n), o), MODE === 'normal' ? [[0, 76]] : [[0, 100]], o.dur), {
      track: [[0, 96, 258, 'r'], [36, 160, 258, 'r'], [42, 162, 258, 'r'], [43, 162, 252, 'r'], [45, 162, 258, 'r'], [52, 196, 248, 'r'], [60, 236, 254, 'r'], [70, 290, 258, 'r'], [76, 330, 258, 'r'], [100, 330, 258, 'r']],
      dur: D, shows: [[bubble('ouch'), [[42, 58]]], [bubble('bang'), [[58, 72]]]] })
  }

  const mE = s.length // the left-hand stalls sit clear of the app's sidebar
  // E. a chicken breaks out of the coop and the vendor runs after it (15s)
  {
    const D = 15
    const loop = [[0, 30, 270], [10, 30, 270], [18, 60, 252], [28, 96, 270], [38, 120, 288], [50, 80, 294], [60, 56, 284], [70, 42, 276], [80, 30, 270], [100, 30, 270]]
    const face = (pts, lag) => pts.map(([p, x, y], j) => [Math.min(100, p + lag), x, y, pts[Math.min(j + 1, pts.length - 1)][1] < x ? 'l' : 'r'])
    s += actor({ track: face(loop, 0), dur: D, front: blink(CHICK, [[10, 80]], D) })
    const chase = face(loop, 7).filter(t => t[0] <= 100)
    chase.splice(0, 2, [0, 50, 252, 'r'], [17, 50, 252, 'r'])
    s += walker(who('hat', C.r, C.n), { track: chase, dur: D, shows: [[bubble('bang'), [[18, 40]]]] })
  }

  s = s.slice(0, mE) + `<g transform="translate(${LEFT_SHIFT},0)">` + s.slice(mE) + '</g>'
  // F. phở: the cook stirs, steam rises, diners slurp
  {
    s += at(422, 62, cls(anim('animation:@ 2.4s steps(4,end) infinite', 'to{rotate:360deg}'), rect(0, -1, 6, 1, '#5a3a22')))
    ;[0, 1, 2].forEach(j => {
      const k = anim(`opacity:0;animation:@ 3s linear${wait(-j)} infinite`, `20%{opacity:.8}to{translate:${j - 1}px -12px;opacity:0}`)
      s += at(419 + j * 3, 58, cls(k, rect(0, 0, 2, 2, '#ffffff')))
    })
    const diner = who("hair", C.D); s += at(402, 104, bob(diner.wrap(diner.b), 1, 0.9)) // a diner seen from behind
    s += at(402, 104, STOOL(C.c))
    s += blink(at(396, 82, bubble('heart')), [[20, 40]], 9) + blink(at(410, 82, bubble('note')), [[55, 75]], 9)
  }

  // G. weighing vegetables: the needle swings, then the deal (10s)
  {
    const D = 10
    s += blink(at(466, 156, bubble('money')), [[40, 60]], D)
    const buyer = who('hair', C.y, C.d)
    s += still(buyer, 390, 172) + blink(at(390, 172, bubble('ask')), [[10, 36]], D) + blink(at(390, 172, bubble('dots')), [[62, 80]], D)
    const k = anim(`rotate:5deg;animation:@ ${D}s ease-in-out infinite`, '0%,to{rotate:-60deg}20%{rotate:40deg}30%{rotate:-10deg}38%{rotate:15deg}46%,80%{rotate:5deg}')
    s += at(445, 186, cls(k, rect(0, -3, 1, 3, '#c8322c')))
  }

  // H. iced coffee and gossip
  s += seated(who('hat', C.u), 404, 250) + seated(who('hair', C.R, C.d, C.A), 446, 250, true, C.r)
  s += blink(at(446, 250, bubble('dots')), [[0, 30], [60, 80]], 11) + blink(at(404, 250, bubble('heart')), [[35, 50]], 11)

  // I. grandma naps in the hammock
  {
    const k = anim('animation:@ 5s ease-in-out infinite alternate', 'from{translate:0 -1px}to{translate:0 2px}')
    const nan = pp(grid(['AAA...........', 'AskstttttttlkK', '.ssMtttttttlk.'], { ...CC, t: lift(C.p), l: lift(C.d), K: C.s }, -7, -3))
    s += at(436, 268, cls(k, nan + blink(bubble('zzz', 4), [[0, 60]], 6)))
  }

  // J. traffic: a scooter piled with crates honks, a bicycle, a cyclo
  {
    const rider = who('hat', C.c)
    const SCOOT = grid(['TTTT', 'TbTb', 'TTTT', 'TbTb', 'TTTT', 'TbTb'], {}, -9, -14) +
      `<g transform="translate(0,-7)">${rider.wrap(rider.top)}</g>` +
      grid(['..........k.....', '..........kk....', 'TTTT.cccccccc...', 'TTTTcccccccccccy', 'TTTT.ccccccccc..', '.kk.........kk..', 'kggk.......kggk.', '.kk.........kk..'], {}, -8, -8)
    s += actor({ track: [[0, -30, 22, 'r'], [100, 520, 22, 'r']], dur: 22, delay: -6, front: SCOOT, shows: [[bubble('honk', 19), [[30, 44], [70, 80]]]] })
    const cyc = who('hair', C.w)
    const BIKE = `<g transform="translate(0,-5)">${cyc.wrap(cyc.top)}</g>` + grid(['..kk......k...', '....cccccc....', '.kkk.c..c.kkk.', 'k...kkcc.k...k', 'k...k....k...k', '.kkk......kkk.'], {}, -7, -6)
    s += actor({ track: [[0, 520, 30, 'l'], [100, -30, 30, 'l']], dur: 40, delay: -15, front: BIKE })
    const driver = who('hat', C.h), fare = who('hair', C.u)
    const CYCLO = `<g transform="translate(-4,-6)">${driver.wrap(driver.top)}</g>` + `<g transform="translate(6,-9)">${fare.wrap(fare.top)}</g>` +
      grid(['ddddd.......', 'ddddd.......', 'ddddd...ccc.', '.kk.cccc..c.', 'kggk......kk', '.kk.......kk'], {}, -6, -6)
    s += actor({ track: [[0, -30, 30, 'r'], [100, 520, 30, 'r']], dur: 55, delay: -40, front: CYCLO })
  }

  // K. a woman with a shoulder pole loops the aisle; pigeons take off as she passes (24s)
  {
    const D = 24
    const pole = rect(-12, -9, 24, 1, C.o) + rect(-12, -9, 1, 4, C.o) + rect(11, -9, 1, 4, C.o) + grids([basket(-11, 0, C.m, C.G), basket(12, 0, C.D, C.y)])
    s += central(o => walker(who('hat', C.p), o), { track: [[0, 200, 330, 'u'], [40, 200, 150, 'u'], [44, 210, 120, 'r'], [60, 280, 62, 'r'], [62, 290, 58, 'r'], [80, 330, 120, 'r'], [100, 330, 330, 'r']], dur: D, carry: pole })
    ;[[188, 200], [194, 204], [184, 207], [198, 198], [190, 210]].forEach(([x, y], j) => {
      const dx = (j - 2) * 14, dy = -30 - j * 4
      const away = `translate:${dx}px ${dy}px;opacity:0`, home = 'translate:0;opacity:1'
      const k = MODE === 'normal' ? anim(`animation:@ ${D}s ease-out infinite`, `22%{${home}}30%,70%{${away}}78%{${home}}`)
        : MODE === 'out' ? anim(`animation:@ 1.2s ease-out${wait(j / 10)} 1 forwards`, `to{${away}}`)
        : anim(`${away};animation:@ 1.5s ease-in ${1 + j / 10}s 1 forwards`, `to{${home}}`)
      s += at(x, y, cls(k, bob(at(0, 0, PIGEON, j % 2 === 1), 1, 0.8, -j * 0.2)))
    })
  }

  // L. the lottery-ticket seller does the rounds
  s += central(o => walker(who('hair', C.y, C.n, C.A), o), {
    track: [[0, 300, 300, 'u'], [20, 300, 230, 'u'], [21, 300, 230, 'r'], [26, 300, 230, 'r'], [40, 360, 200, 'r'], [46, 360, 200, 'l'], [62, 300, 110, 'l'], [68, 300, 110, 'l'], [84, 150, 140, 'l'], [90, 150, 140, 'r'], [100, 300, 300, 'r']],
    dur: 36, carry: grid(['zyz', 'yzy'], {}, 4, -8),
    shows: [[bubble('money'), [[21, 26], [40, 46], [62, 68], [84, 90]]]] })

  // N. a young man buys flowers for someone (10s)
  {
    const D = 10
    s += blink(at(428, 118, bubble('money')), [[20, 38]], D)
    s += still(who('hair', C.w, C.d), 384, 134) + blink(at(384, 134, bubble('ask')), [[2, 18]], D) + blink(at(384, 134, bubble('heart')), [[62, 96]], D)
    s += actor({ track: [[0, 425, 128, 'r'], [40, 425, 128, 'r'], [55, 390, 126, 'r'], [100, 390, 126, 'r']], dur: D, front: '',
      shows: [[grid(['1.1', '111', '.L.', '.L.'], { 1: C.D }, -1, -6), [[40, 100]]]] })
  }

  const mO = s.length // the left-hand stalls sit clear of the app's sidebar
  // O. a woman tries on conical hats by the clothes rail (12s)
  {
    const D = 12
    const plain = who('hair', C.i, C.d), hatted = who('hat', C.i, C.d)
    s += blink(still(plain, 88, 252), [[0, 25], [50, 70]], D) + blink(still(hatted, 88, 252), [[25, 50], [70, 100]], D)
    s += blink(at(88, 252, bubble('ask')), [[28, 46]], D) + blink(at(88, 252, bubble('heart')), [[74, 96]], D) + blink(at(114, 238, bubble('money')), [[78, 94]], D)
  }

  s = s.slice(0, mO) + `<g transform="translate(${LEFT_SHIFT},0)">` + s.slice(mO) + '</g>'
  // P. a kid with a balloon runs loops through the middle (20s)
  {
    const balloon = rect(3, -16, 1, 8, C.g) + at(3, -19, disc(3, C.r, C.r, 1, 1.2)) + rect(2, -21, 1, 1, '#ffffff')
    s += central(o => walker(who('kid', C.u, C.d), o), {
      track: [[0, 150, 200, 'r'], [25, 300, 180, 'r'], [40, 330, 240, 'r'], [50, 330, 240, 'l'], [75, 180, 260, 'l'], [90, 140, 230, 'u'], [100, 150, 200, 'u']],
      dur: 20, carry: balloon })
  }

  // R. shoppers stroll the bottom-left corner, under the agent market and away from the chat
  s += walker(who('hat', C.w, C.n), { track: [[0, 14, 140, 'r'], [40, 14, 284, 'r'], [56, 70, 292, 'u'], [100, 14, 140, 'u']], dur: 32 })
  s += walker(who('hair', C.y, C.d), { track: [[0, 84, 300, 'u'], [50, 34, 170, 'r'], [100, 84, 300, 'r']], dur: 26, delay: -9 })

  // ---------- the middle of the market: only people, so they can step aside for the chat ----------
  // `hang` keeps someone in place in 'normal' (drawn by `still`), and walks them aside otherwise.
  const hang = (p, x, y, f, normalSvg) => central(o => (MODE === 'normal' ? normalSvg : walker(p, o)), { track: [[0, x, y, f], [100, x, y, f]], dur: 10 })

  // Q. two old men at Chinese chess, a neighbour kibitzing (16s)
  {
    const D = 16
    s += rect(224, 146, 14, 9, '#c9a05a') + rect(225, 147, 12, 7, '#e8c878')
    for (let i = 0; i < 4; i++) s += rect(226 + i * 3, 147, 1, 7, '#a07a3a')
    s += grid(['r.k.r', '.k.r.', 'k.r.k'], {}, 228, 148)
    const a = who('hair', C.w, C.d, C.A), b = who('hat', C.u, C.d), c = who('bun', C.q, C.d)
    s += hang(a, 216, 154, 'r', seated(a, 216, 154, false, C.r) + blink(at(216, 152, bubble('dots')), [[10, 30]], D) + blink(at(216, 152, bubble('angry')), [[62, 76]], D))
    s += hang(b, 246, 154, 'l', seated(b, 246, 154, true, C.c) + blink(at(246, 152, bubble('note')), [[40, 56]], D) + blink(at(246, 152, bubble('heart')), [[80, 96]], D))
    s += hang(c, 232, 142, 'r', still(c, 232, 142) + blink(at(232, 142, bubble('ask')), [[34, 48]], D))
  }

  // R. kids skipping rope (two turn it, one jumps)
  {
    const jump = anim('animation:@ .8s step-end infinite', '50%{translate:0 -4px}')
    const k1 = who('kid', C.D), k2 = who('kid', C.e), k3 = who('kid', C.y)
    const rope = blink(`<path d="M276 226 Q290 236 304 226" stroke="${C.k}" stroke-width="1" fill="none"/>`, [[0, 50]], 0.8) +
      blink(`<path d="M276 226 Q290 210 304 226" stroke="${C.k}" stroke-width="1" fill="none"/>`, [[50, 100]], 0.8)
    s += hang(k1, 274, 230, 'r', still(k1, 274, 230)) + hang(k2, 306, 230, 'l', still(k2, 306, 230, true))
    s += hang(k3, 290, 232, 'r', cls(jump, still(k3, 290, 232)))
    if (MODE === 'normal') s += rope + blink(at(290, 232, bubble('note', 9)), [[0, 40]], 7)
  }

  // S. three women trading gossip (12s)
  {
    const D = 12
    const w1 = who('hat', C.p, C.d, C.a, true), w2 = who('bun', C.r, C.d), w3 = who('hair', C.v, C.n)
    s += hang(w1, 176, 96, 'r', still(w1, 176, 96) + blink(at(176, 96, bubble('dots')), [[0, 22], [66, 80]], D))
    s += hang(w2, 194, 96, 'l', still(w2, 194, 96, true) + blink(at(194, 96, bubble('bang')), [[24, 40]], D))
    s += hang(w3, 185, 106, 'u', at(185, 106, w3.wrap(w3.bs)) + blink(at(185, 106, bubble('ask')), [[44, 62]], D))
  }

  // T. a shoeshine boy and his customer
  {
    const man = who('hair', C.k, C.d), boy = who('kid', C.q)
    s += hang(man, 312, 132, 'l', seated(man, 312, 132, true, C.y) + blink(at(312, 130, bubble('zzz')), [[10, 50]], 9))
    s += hang(boy, 300, 136, 'r', at(300, 136, boy.wrap(boy.top)) + bob(rect(304, 131, 2, 1, C.k), 1, 0.4))
  }

  // U. a bánh mì cart pushed slowly through, stopping for a buyer (30s)
  {
    const cart = rect(6, -12, 18, 3, '#2a5fa0') + rect(6, -9, 18, 8, '#f2efe6') + rect(8, -8, 14, 4, '#cfe6ef') +
      grid(['qq.qq.qq'], {}, 10, -6) + grid(['.kk.', 'kggk', '.kk.'], {}, 7, -1) + grid(['.kk.', 'kggk', '.kk.'], {}, 19, -1) + rect(2, -8, 4, 1, C.g)
    s += central(o => walker(who('hat', C.w, C.n), o), {
      track: [[0, -30, 196, 'r'], [40, 210, 196, 'r'], [55, 210, 196, 'r'], [100, 520, 196, 'r']], dur: 30, delay: -12, carry: cart,
      shows: [[bubble('honk'), [[40, 46]]], [bubble('money'), [[47, 55]]]] })
  }

  // V. a man balancing a tower of plastic stools on his head
  {
    const stack = Array.from({ length: 5 }, (_, i) => rect(-3, -14 - i * 2, 6, 2, i % 2 ? C.r : '#e05a3a')).join('')
    s += central(o => walker(who('hair', C.y, C.d), o), { track: [[0, 260, 320, 'u'], [100, 270, 30, 'u']], dur: 34, delay: -9, carry: stack })
  }

  // W. more shoppers crossing the middle
  s += stroll(who('bun', C.u, C.d), [130, 320], [340, 40], 8, -4)
  s += stroll(who('hair', C.D, C.n), [350, 300], [120, 60], 9, -14)
  s += stroll(who('hat', C.G, C.d), [-10, 270], [490, 120], 9, -25)

  // M. shoppers passing through
  s += stroll(who('hair', C.G, C.n), [140, 320], [150, -10], 9, -8)
  s += stroll(who('hat', C.D, C.w, C.a, true), [360, 40], [350, 320], 7, -20)
  s += stroll(who('bun', C.q, C.d), [-10, 140], [490, 160], 10, -30)
  s += stroll(who('hair', C.c, C.n), [490, 222], [-10, 214], 8, -12)
  s += stroll(who('kid', C.y), [496, 224], [-4, 216], 8, -12)
  s += stroll(who('hat', C.c, C.n), [250, 320], [260, 40], 8, -5)
  s += stroll(who('bun', C.e, C.w, C.a, true), [490, 110], [-10, 100], 9, -22)
  // a stray dog on its rounds, sniffing
  s += central(o => actor({ ...o, front: DOG('#c9a466') }), { track: [[0, 330, 300, 'r'], [30, 330, 160, 'r'], [36, 330, 160, 'l'], [40, 330, 160, 'r'], [50, 330, 160, 'l'], [80, 260, 80, 'r'], [100, 330, 300, 'r']], dur: 30, delay: -10 })

  return s
}

// At night the words are near-white: dim each light color a character wears, fills and worn colors alike.
// the colors a character is drawn in
const drawnColors = () => [...STROKES].filter(([, n]) => DRAWN.some(d => d.includes(`"${n}"`))).map(([c]) => c)
function nightRules() {
  let r = ''
  for (const c of drawnColors()) if (dim(c) !== c) r += `.p .${STROKES.get(c)}{stroke:${dim(c)}}`
  for (const [k, c] of Object.entries(USUAL)) if (dim(c) !== c) r += `svg{--${k}:${dim(c)}}`
  for (const w of WORN) {
    const [slot, c] = w.split(':')
    if (dim(c) !== c) r += `[style*="--${w}"]{--${slot}:${dim(c)}!important}`
  }
  return `@media (prefers-color-scheme: dark){${r}}`
}

// ---------- the agent market's kit ----------
// hooks/register.tsx draws a stall per agent (marketSvg) over the scene, from these drawings and classes,
// which keep their names. A stall is 33 by 31 units: name plate, awning in the agent's color (--u), the seller
// (--t) behind the counter, and in front an aisle where a shopper walks up, haggles or finds no one, and leaves.
const SHOPPER = who('bun', C.u) // registers the shopper's poses (bunV walking, bunR standing, from behind)
const KIT_DEFS = `<g id="mst">${rect(1, 0, 31, 7, C.k)}${rect(2, 1, 29, 5, C.w)}${rect(1, 7, 31, 4, C.w)}` +
  `<path style="fill:var(--u)" d="M1 7h4v4h-4zm8 0h4v4h-4zm8 0h4v4h-4zm8 0h4v4h-4z"/><path fill="${C.o}" d="M2 11h1v8h-1zm28 0h1v8h-1z"/>` +
  `${rect(1, 19, 31, 6, C.k)}${rect(2, 20, 29, 4, C.B)}${rect(2, 20, 29, 1, C.t)}</g>` +
  // idle: the seller, goods on the counter, and the price when a shopper asks
  `<g id="mi"><use x="16" y="23" href="#hatF"/>${['#f2a33a', '#5aa84a', '#c8322c', '#e8c23a'].map((c, j) => rect([4, 8, 23, 27][j], 17, 3, 2, c)).join('')}` +
  `<use class="m2" x="8" y="29" href="#imoney"/></g>` +
  // busy: the goods under a cloth
  `<g id="mb">${rect(4, 16, 25, 3, C.g)}${rect(5, 16, 23, 2, C.x)}</g>` +
  // shoppers, feet in the aisle: one who asks, pays and is pleased; one who finds no one
  `<g id="mbuy"><use class="mw" href="#bunV"/><use class="mh" href="#bunR"/><use class="m1" x="6" href="#iask"/><use class="m3" x="6" href="#iheart"/></g>` +
  `<g id="mlook"><use class="mw" href="#bunV"/><use class="mh" href="#bunR"/><use class="m1" x="6" href="#iask"/><use class="m4" x="6" href="#idots"/></g>`
const KEEP = ['mst', 'mi', 'mb', 'mbuy', 'mlook', 'hatF', 'bunV', 'bunR', 'iask', 'imoney', 'iheart', 'idots']
// A 24 s visit, started at each stall's own --d: walk in (30-40%), stand at the counter (40-75%), walk off (75-85%).
const KIT_CSS = '.mq{opacity:0;animation:mq 24s linear infinite,mo 24s step-end infinite;animation-delay:var(--d)}' +
  '@keyframes mq{0%,30%{translate:0}40%,75%{translate:14px}85%,to{translate:28px}}@keyframes mo{0%{opacity:0}30%{opacity:1}85%{opacity:0}}' +
  '.mh{opacity:0}.m1,.m2,.m3,.m4{scale:0}.mw,.mh,.m1,.m2,.m3,.m4{animation:24s step-end infinite;animation-delay:var(--d)}' +
  '.mw{animation-name:mw}.mh{animation-name:mh}.m1{animation-name:m1}.m2{animation-name:m2}.m3{animation-name:m3}.m4{animation-name:m4}' +
  '@keyframes mw{40%{opacity:0}75%{opacity:1}}@keyframes mh{40%{opacity:1}75%{opacity:0}}' +
  '@keyframes m1{42%{scale:1}52%{scale:0}}@keyframes m2{54%{scale:1}62%{scale:0}}@keyframes m3{64%{scale:1}74%{scale:0}}@keyframes m4{54%{scale:1}70%{scale:0}}'

// ---------- assemble: one scene per mode ----------
// the drawings in <defs> that the body uses, directly or through another drawing
function defs(body) {
  const all = (PEOPLE_DEFS + [...POSE_DEFS.values()].join('') + THING_DEFS + BUBBLE_DEFS + PARASOL + KIT_DEFS).split(/(?=<g (?:class="p" )?id=")/)
  const id = d => d.match(/id="(\w+)"/)[1]
  let kept = [], seen = body + KEEP.map(k => `href="#${k}"`).join('')
  for (let more = true; more;) {
    more = false
    for (const d of all) if (!kept.includes(d) && seen.includes(`href="#${id(d)}"`)) { kept.push(d); seen += d; more = true }
  }
  return all.filter(d => kept.includes(d)).join('')
}
function build(mode) {
  MODE = mode
  css = ''
  uid = 0
  anims = new Map()
  MOVES_ONLY = new Set(FADES)
  sideSlot = 0
  let body = ground() + stalls() + stories() + canopies() + lights()
  // a path right after another of the same paint joins it
  for (let was; was !== body;) {
    was = body
    body = body.replace(/<path ((?:class|fill)="[^"]+") d="([^"]+)"\/><path \1 d="(M[^"]+)"\/>/g, '<path $1 d="$2$3"/>')
  }
  const style = [
    'svg{shape-rendering:crispEdges}',
    `svg{--l:${USUAL.l};--a:${USUAL.a}}.T{stroke:var(--t)}.L{stroke:var(--l)}.A{stroke:var(--a)}.U{stroke:var(--u)}.V{stroke:var(--v)}.bg{fill:#e6d7b6}.road{fill:#8c8578}.speck{fill:#cdbd99}`,
    '.b{scale:0}.fb{opacity:0}.fa{animation:fa .5s step-end infinite}.fb{animation:fb .5s step-end infinite}',
    '@keyframes fa{0%{opacity:1}50%{opacity:0}}@keyframes fb{0%{opacity:0}50%{opacity:1}}',
    '@media (prefers-color-scheme: dark){.bg{fill:#2a2433}.road{fill:#1f1b26}.speck{fill:#352e40}.glow{opacity:.5}}',
    '@media (prefers-reduced-motion: reduce){*{animation:none}}',
    nightRules(),
    css,
    FAMILIES,
    KIT_CSS,
  ].join('')
  let used = defs(body)
  // each drawing gets a short id
  ;[...used.matchAll(/ id="(\w+)"/g)].filter(([, id]) => !KEEP.includes(id)).forEach(([, id], i) => {
    const to = `i${i.toString(36)}`
    used = used.replaceAll(` id="${id}"`, ` id="${to}"`).replaceAll(`href="#${id}"`, `href="#${to}"`)
    body = body.replaceAll(`href="#${id}"`, `href="#${to}"`)
  })
  const strokes = [...STROKES].filter(([, n]) => (used + body).includes(`"${n}"`)).map(([c, n]) => `.${n}{stroke:${c}}`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">` +
    `<style>${strokes}${style}</style><defs>${used}</defs><rect class="bg" width="100%" height="100%"/>` +
    `<svg width="100%" height="100%" viewBox="0 0 480 300" preserveAspectRatio="xMidYMid slice">${body}</svg></svg>`
}

const SCENES = { normal: build('normal'), out: build('out'), back: build('back') }
const here = fileURLToPath(new URL('.', import.meta.url))
writeFileSync(here + '../hooks/scene.ts',
  `// Generated by tools/build-scene.mjs: edit that file and rerun it.\n` +
  `// normal: the market's day. out: people clear the middle for the chat. back: they return (${OUT_DUR}s).\n` +
  `export const SCENE_MS = ${OUT_DUR * 1000}\n` +
  Object.entries(SCENES).map(([k, v]) => `export const SCENE_${k.toUpperCase()} = ${JSON.stringify(v)}\n`).join(''))
for (const [k, v] of Object.entries(SCENES)) {
  writeFileSync(here + `preview-${k}.svg`, v)
  console.log(k, v.length)
}
// every character color stands TEXT_GAP:1 from the words in the mode it shows
const worst = (text, f) => Math.min(...[...drawnColors(), ...[...WORN].map(w => w.split(':')[1])].map(c => ratio(f(c), text)))
console.log(`character contrast with the text: day ${worst(DAY_TEXT, c => c).toFixed(2)}, night ${worst(NIGHT_TEXT, dim).toFixed(2)}`)
