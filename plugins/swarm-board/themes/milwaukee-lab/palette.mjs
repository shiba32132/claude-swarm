// milwaukee-lab's palette: one character per color, as used in the drawings' rows.
import { lifted } from '../../tools/kit/color.mjs'
import { usePalette } from '../../tools/kit/svg.mjs'

// R is Milwaukee red: every shirt, every tool body
export const C = usePalette({
  k: '#1c1c1c', s: '#e2a676', S: '#a8714a', M: '#a0402a', R: '#db011c', r: '#8e0012', a: '#2a1c14', h: '#7a4a24',
  H: '#d8b25a', d: '#2b2f3a', g: '#8a8d92', G: '#55595f', x: '#c9ccd0', z: '#ffffff', y: '#f2c200', u: '#3b8fd9',
  W: '#9fd3e6', o: '#ff8a1c', O: '#ffd27a', n: '#8a5a32', N: '#c89a5c', b: '#2a6bb5', e: '#3a3f47', q: '#5aa84a',
})
// the palette characters are drawn in: dark colors lifted clear of the day's text
export const CC = lifted(C)
