// cho-saigon's agent market kit, drawn over the scene's top-left corner by hooks/register.tsx (marketSvg).
import { who } from '../../tools/kit/body.mjs'
import { rect } from '../../tools/kit/svg.mjs'
import { C } from './palette.mjs'

// hooks/register.tsx draws a stall per agent (marketSvg) over the scene, from these drawings and classes,
// which keep their names. A stall is 33 by 31 units: name plate, awning in the agent's color (--u), the seller
// (--t) behind the counter, and in front an aisle where a shopper walks up, haggles or finds no one, and leaves.
export const SHOPPER = who('bun', C.u) // registers the shopper's poses (bunV walking, bunR standing, from behind)
export const KIT_DEFS = `<g id="mst">${rect(1, 0, 31, 7, C.k)}${rect(2, 1, 29, 5, C.w)}${rect(1, 7, 31, 4, C.w)}` +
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
export const KEEP = ['mst', 'mi', 'mb', 'mbuy', 'mlook', 'hatF', 'bunV', 'bunR', 'iask', 'imoney', 'iheart', 'idots']
// A 24 s visit, started at each stall's own --d: walk in (30-40%), stand at the counter (40-75%), walk off (75-85%).
export const KIT_CSS = '.mq{opacity:0;animation:mq 24s linear infinite,mo 24s step-end infinite;animation-delay:var(--d)}' +
  '@keyframes mq{0%,30%{translate:0}40%,75%{translate:14px}85%,to{translate:28px}}@keyframes mo{0%{opacity:0}30%{opacity:1}85%{opacity:0}}' +
  '.mh{opacity:0}.m1,.m2,.m3,.m4{scale:0}.mw,.mh,.m1,.m2,.m3,.m4{animation:24s step-end infinite;animation-delay:var(--d)}' +
  '.mw{animation-name:mw}.mh{animation-name:mh}.m1{animation-name:m1}.m2{animation-name:m2}.m3{animation-name:m3}.m4{animation-name:m4}' +
  '@keyframes mw{40%{opacity:0}75%{opacity:1}}@keyframes mh{40%{opacity:1}75%{opacity:0}}' +
  '@keyframes m1{42%{scale:1}52%{scale:0}}@keyframes m2{54%{scale:1}62%{scale:0}}@keyframes m3{64%{scale:1}74%{scale:0}}@keyframes m4{54%{scale:1}70%{scale:0}}'
