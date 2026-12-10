// milwaukee-lab's people at work: who does what in each room, and the hall's coffee break. Each loop runs on its own
// clock; whoever is over the chat column (the manual and auto rooms, the hall) goes through hang/central/stroll.
import { bubble, seated, still } from '../../tools/kit/body.mjs'
import { actor, anim, blink, central, hang, stroll, walker } from '../../tools/kit/motion.mjs'
import { at, cls, grid, rect } from '../../tools/kit/svg.mjs'
import { CLIPBOARD, CUP, DRILL, NAILER, SANDWICH, SAW, TABLET, WRENCH, staff } from './characters.mjs'
import { C } from './palette.mjs'
import { L } from './layout.mjs'
import { CAMERAS, logoAt } from './rooms.mjs'

const SPARK = grid(['y.o', '.y.', 'o.y'], {}, -1, -1)
const SPRAY = grid(['.u.W', 'W.u.', '.W.u'], {}, 0, -1)
// a red record light, blinking
const REC = (x, y) => blink(rect(x, y, 1, 1, '#ff2a2a'), [[0, 50]], 1.2)

// a room's own drawing (rooms the chat never covers), moved to where the layout puts that room
const moved = (dx, s, from) => s.slice(0, from) + at(dx, 0, s.slice(from))

export function stories() {
  const { dx } = L, dm = dx.manual, da = dx.auto, dh = dx.hall
  let s = ''

  // 1. drop test: a tech on the platform lets a drill fall to the pad, it bounces; the cameras record (6s)
  {
    const D = 6
    s += still(staff('muff', C.h), 134, 46)
    s += actor({ track: [[0, 140, 38, 'r'], [25, 140, 38, 'r'], [40, 142, 92, 'r'], [44, 142, 88, 'r'], [48, 142, 92, 'r'], [90, 142, 92, 'r'], [91, 140, 38, 'r'], [100, 140, 38, 'r']],
      dur: D, front: DRILL })
    s += blink(at(142, 92, SPARK), [[40, 46]], D)
    s += CAMERAS.map(([x, y, f]) => REC(f ? x + 2 : x - 3, y - 6)).join('')
    s += blink(at(134, 46, bubble('bang')), [[42, 60]], D)
  }
  s = moved(dx.drop, s, 0)
  const left = s.length

  // 2. wet room: two techs cut concrete blocks with cut-off saws, the water spraying (1s)
  {
    const a = staff('muffl', C.H), b = staff('muff', C.a)
    s += still(a, 110, 152) + at(110, 152, SAW) + blink(at(120, 143, SPRAY), [[0, 50]], 0.6) + blink(at(120, 144, SPRAY), [[50, 100]], 0.6)
    s += still(b, 126, 185) + at(126, 185, SAW) + blink(at(136, 176, SPRAY), [[30, 80]], 0.6) + blink(at(136, 177, SPRAY), [[0, 30], [80, 100]], 0.6)
  }

  // 3. loud room: three techs drive bolts into the bolt plate with high-torque impact wrenches, sparks flying
  {
    const ps = [[staff('muff', C.a), 120, 244, false], [staff('muffl', C.h), 120, 258, false], [staff('muff', C.H), 156, 252, true]]
    for (const [p, x, y, f] of ps) s += still(p, x, y, f) + at(x, y, cls(anim('animation:@ .3s step-end infinite', '50%{translate:-1px 0}'), WRENCH), f)
    s += blink(at(131, 236, SPARK), [[0, 30], [60, 80]], 1.1) + blink(at(131, 250, SPARK), [[20, 50]], 0.9) + blink(at(145, 244, SPARK), [[40, 70]], 1.3)
  }
  s = moved(dx.left, s, left)

  // 4. manual room: three techs fire 18Ga brad nailers into boards on the benches (over the chat: they step aside)
  {
    const D = 5
    const ps = [[staff('muff', C.a), 186 + dm, 58, 'r', 0], [staff('muffl', C.H), 216 + dm, 90, 'r', 30], [staff('muff', C.h), 236 + dm, 90, 'l', 60]]
    for (const [p, x, y, f, t] of ps) {
      const tool = cls(anim(`animation:@ ${D}s step-end infinite`, `${t}%{translate:0 1px}${t + 6}%{translate:0}`), NAILER)
      s += hang(p, x, y, f, still(p, x, y, f === 'l') + at(x, y, tool, f === 'l') + blink(at(x, y, bubble('bang')), [[t, t + 12]], D))
    }
  }

  // 5. auto performance room: robot arms cycle the tools, an inspector with a clipboard walks the line (14s)
  {
    for (const [x, y, d] of [[260 + da, 33, 0], [296 + da, 33, -1], [278 + da, 61, -2]]) {
      const arm = grid(['GGGGGGGGGGk', 'GgggggggGGk'], {}, 0, -1)
      s += at(x + 15, y, cls(anim(`animation:@ 3s ease-in-out ${d}s infinite alternate`, 'to{rotate:-35deg}'), arm)) + at(x + 15, y, grid(['kk', 'kk'], {}, -1, -1))
      s += blink(at(x + 11, y - 2, grid(['x'], {}, 0, 0)), [[0, 50]], 0.2)
    }
    const insp = staff('long', C.a)
    s += central(o => walker(insp, o), { track: [[0, 256 + da, 100, 'r'], [45, 322 + da, 100, 'r'], [50, 322 + da, 100, 'l'], [95, 256 + da, 100, 'l'], [100, 256 + da, 100, 'r']], dur: 14, carry: CLIPBOARD,
      shows: [[bubble('ok'), [[45, 55]]], [bubble('chart'), [[95, 100]]]] })
  }

  const right = s.length
  // 6. battery & thermal lab: the chamber glows, the heat map shifts, a tech watches it, another loads packs
  {
    s += blink(rect(455, 163, 18, 4, C.O) + rect(455, 165, 18, 3, C.o), [[0, 60]], 2.4) + rect(455, 167, 18, 2, C.R)
    s += blink(grid(['ooyyuuub', 'oRoyyuub', 'RRoyyyub'], {}, 421, 199), [[0, 50]], 3) + blink(grid(['bbuuyyoo', 'buuyyoRo', 'buyyyoRR'], {}, 421, 199), [[50, 100]], 3)
    const t1 = staff('long', C.H), t2 = staff('hair', C.h)
    s += still(t1, 416, 214) + at(416, 214, TABLET) + blink(at(416, 214, bubble('chart')), [[10, 30]], 8)
    s += still(t2, 440, 196, true) + blink(at(440, 196, bubble('bolt')), [[50, 70]], 8)
  }

  // 7. torque & calibration lab: a tech checks a wrench on an analyser, the display counting; one at the bench
  {
    const t1 = staff('hair', C.a), t2 = staff('long', C.h)
    s += still(t1, 418, 264) + at(418, 264, WRENCH) + blink(grid(['yyy'], {}, 440, 242), [[0, 70]], 2)
    s += blink(grid(['yy'], {}, 410, 242), [[30, 90]], 1.6)
    s += still(t2, 454, 296, true) + blink(at(454, 296, bubble('ok')), [[20, 40]], 9)
  }
  s = moved(dx.right, s, right)

  // ---------- the hall: only people, so they can step aside for the chat ----------
  // café tables: eating, drinking, talking
  {
    const D = 12
    const tables = [[196 + dh, 126, staff('hair', C.a), staff('long', C.H), 'food', 'dots'], [364 + dh, 128, staff('long', C.a), staff('hair', C.h), 'coffee', 'heart'],
      [196 + dh, 266, staff('hair', C.H), staff('long', C.h), 'dots', 'ok'], [364 + dh, 268, staff('hair', C.h), staff('long', C.a), 'ask', 'coffee']]
    tables.forEach(([x, y, a, b, ia, ib], j) => {
      const t = (j * 23) % 60
      s += hang(a, x - 10, y + 3, 'r', seated(a, x - 10, y + 3, false, C.G) + at(x - 10, y + 1, j % 2 ? CUP : SANDWICH) + blink(at(x - 10, y + 1, bubble(ia)), [[t, t + 16]], D))
      s += hang(b, x + 10, y + 3, 'l', seated(b, x + 10, y + 3, true, C.G) + at(x + 10, y + 1, CUP, true) + blink(at(x + 10, y + 1, bubble(ib)), [[t + 30, t + 46]], D))
    })
  }
  // two colleagues talking shop by the logo
  {
    const D = 10, a = staff('hair', C.a, '#4a3a2a'), b = staff('long', C.h)
    const x = 236 + dh
    s += hang(a, x, 284, 'r', still(a, x, 284) + blink(at(x, 284, bubble('bolt')), [[0, 20]], D))
    s += hang(b, x + 14, 284, 'l', still(b, x + 14, 284, true) + blink(at(x + 14, 284, bubble('ok')), [[30, 50]], D))
  }
  // walking through, door to door: one with a tablet, one with a battery pack, someone coming in at the entrance
  s += central(o => walker(staff('long', C.a), o), { track: [[0, 206 + dm, 112, 'r'], [100, L.hr - 3, 190, 'r']], dur: 22, delay: -3, carry: TABLET })
  s += central(o => walker(staff('hair', C.H), o), { track: [[0, L.hr - 3, 262, 'l'], [100, L.left + 3, 246, 'l']], dur: 26, delay: -10, carry: grid(['RRk', 'kkk'], {}, 4, -8) })
  s += stroll(staff('hair', C.a, '#4a3a2a'), [logoAt().x, 312], [logoAt().x + 6, 112], 8, -6)
  return s
}
