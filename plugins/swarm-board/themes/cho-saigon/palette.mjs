// cho-saigon's palette: one character per color, as used in the drawings' rows.
import { lifted } from '../../tools/kit/color.mjs'
import { usePalette } from '../../tools/kit/svg.mjs'

export const C = usePalette({
  k: '#2a1c14', s: '#e2a676', M: '#a0402a', h: '#ead48e', H: '#b8994d', a: '#2a1c14', A: '#d9d4cc',
  o: '#7a4a24', B: '#b07a3c', b: '#8a5a2a', m: '#f2a33a', D: '#d93a7c', G: '#5aa84a', L: '#2f7a32',
  R: '#c8322c', w: '#f2efe6', z: '#ffffff', y: '#e8c23a', c: '#3b7fd0', g: '#9aa3a8', x: '#c9d6dc',
  r: '#d2452f', e: '#2f8f86', p: '#7a4fa0', u: '#3b6fb5', n: '#8a5a32', N: '#6a4024', d: '#3a3550',
  q: '#e07a2a', t: '#d8a24a', T: '#8a6a3a', i: '#f4b6c8', v: '#58b0a0', W: '#7fb6d8',
})
// the palette characters are drawn in: dark colors lifted clear of the day's text
export const CC = lifted(C)
