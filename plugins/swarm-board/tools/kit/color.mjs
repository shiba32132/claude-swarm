// Characters stay clear of the chat's words.
// Every color a person or animal wears keeps at least TEXT_GAP:1 contrast from the chat's text in the
// mode it shows, so a passer-by behind a line of text never reads as part of it. By day the words are
// near-black, so dark hair, legs and eyes are lifted (`lift`, baked into the art); at night the words are
// near-white, so light shirts, skin and fur are dimmed by CSS (nightRules in scene.mjs).
import { DEF } from '../../hooks/palette.js'

export const TEXT_GAP = 3
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = hex => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const mix = (a, b, t) => '#' + rgb(a).map((c, i) => Math.round((c + (rgb(b)[i] - c) * t) * 255).toString(16).padStart(2, '0')).join('')
// the least mix of `hex` toward `to` that stands TEXT_GAP:1 from `text`
function clear(hex, text, to) {
  if (ratio(hex, text) >= TEXT_GAP) return hex
  let lo = 0, hi = 1
  for (let i = 0; i < 20; i++) { const t = (lo + hi) / 2; ratio(mix(hex, to, t), text) >= TEXT_GAP ? (hi = t) : (lo = t) }
  return mix(hex, to, hi)
}
export const DAY_TEXT = DEF.light.gray.anchors['text-primary'], NIGHT_TEXT = DEF.dark.gray.anchors['text-primary']
const NIGHT = DEF.dark.gray.anchors['surface-0']
export const lift = hex => clear(hex, DAY_TEXT, '#ffffff')
export const dim = hex => clear(hex, NIGHT_TEXT, NIGHT)
// a palette with every color lifted: what characters are drawn in
export const lifted = palette => Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, lift(v)]))
