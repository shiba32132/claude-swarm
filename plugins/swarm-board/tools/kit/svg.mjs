// Pixel drawing: sprites from rows of characters, packed into as few SVG nodes as possible.

// The theme's palette: one character per color. grid() looks a character up here unless its map has it.
const PALETTE = {}
export const usePalette = colors => Object.assign(PALETTE, colors)

// One stroked <path> per color from rows of characters; '.' is empty. Each run of a color is a
// 1-unit line through the middle of its row, moved to relative to the end of the last one.
export const num = n => String(n).replace(/^(-?)0\./, '$1.')
// a worn color (var(--t) and friends) is painted by a class: T, L or A
// and every other stroke color by a short class (cN), written into the CSS once
export const STROKES = new Map()
const strokeClass = color => STROKES.get(color) ?? (STROKES.set(color, `c${STROKES.size.toString(36)}`), STROKES.get(color))
const paint = color => `class="${color.startsWith('var(') ? color[6].toUpperCase() : strokeClass(color)}"`
export function grid(rows, map = {}, ox = 0, oy = 0) {
  return grids([[rows, map, ox, oy]])
}
// several drawings [rows, map, ox, oy] at once, still one path per color
export function grids(list) {
  const byColor = new Map()
  for (const [rows, map = {}, ox = 0, oy = 0] of list) rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.' || ch === ' ') { x++; continue }
      let end = x
      while (end < row.length && row[end] === ch) end++
      const color = map[ch] ?? PALETTE[ch]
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
export const rect = (x, y, w, h, fill, extra = '') => extra
  ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`
  : `<path fill="${fill}" d="M${x} ${y}h${w}v${h}h${-w}z"/>`
// A lone <use> or <g> takes a place or a class itself; anything else is wrapped in a <g>. This keeps the
// same picture: CSS translate, rotate and scale apply outside the transform attribute, as an outer <g> would.
// classes that only move or fade, so a transform can sit on the same <g> (see anim() in motion.mjs)
const FADES = ['b', 'p', 'fa', 'fb']
FADES.push('m') // (class names differ by more than case: some pages match them case-blind)
export const MOVES_ONLY = new Set(FADES)
export const resetMoves = () => { MOVES_ONLY.clear(); FADES.forEach(c => MOVES_ONLY.add(c)) }
export const lone = svg => /^<use [^>]*\/>$/.test(svg)
export function oneG(svg) {
  if (!svg.startsWith('<g ')) return false
  let depth = 0
  for (const m of svg.matchAll(/<g[ >]|<\/g>/g)) {
    depth += m[0] === '</g>' ? -1 : 1
    if (depth === 0) return m.index + 4 === svg.length
  }
  return false
}
export const attr = (svg, a) => svg.slice(0, svg.indexOf('>')).includes(` ${a}=`)
export const add = (svg, a) => svg.replace(/^<(use|g) /, `<$1 ${a} `)
export const cls = (c, svg) => (lone(svg) || oneG(svg)) && !attr(svg, 'class') ? add(svg, `class="${c}"`) : `<g class="${c}">${svg}</g>`
export function at(x, y, svg, flip = false) {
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
export function disc(r, c1, c2 = c1, wedges = 8, squash = 1) {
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
