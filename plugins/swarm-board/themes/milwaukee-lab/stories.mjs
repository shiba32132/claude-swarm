// milwaukee-lab's people at work: who does what in each room, and the hall's coffee break. Each loop runs on its own
// clock; whoever is over the chat column (the manual and auto rooms, the hall) goes through hang/central with a route
// through a door into a side room (drop test, wet, loud, battery, torque), where they wait while the chat's text appears.
import { bubble, seated, still } from '../../tools/kit/body.mjs'
import { MODE, actor, anim, blink, central, facing, hang, walker } from '../../tools/kit/motion.mjs'
import { at, cls, grid, rect } from '../../tools/kit/svg.mjs'
import { CLIPBOARD, CUP, DRILL, NAILER, SANDWICH, SAW, TABLET, WRENCH, staff } from './characters.mjs'
import { C } from './palette.mjs'
import { L } from './layout.mjs'
import { CAMERAS, doors, logoAt } from './rooms.mjs'

const SPARK = grid(['y.o', '.y.', 'o.y'], {}, -1, -1)
const SPRAY = grid(['.u.W', 'W.u.', '.W.u'], {}, 0, -1)
// a red record light, blinking
const REC = (x, y) => blink(rect(x, y, 1, 1, '#ff2a2a'), [[0, 50]], 1.2)

// a room's own drawing (rooms the chat never covers), moved to where the layout puts that room
const moved = (dx, s, from) => s.slice(0, from) + at(dx, 0, s.slice(from))
// a spot in a room (or the hall), given at SIDEBAR's places
const R = (room, x, y) => [x + L.dx[room], y]
// a door's two sides, the near one first: from the hall in (the drop test door from the manual room), `by` along its wall
const IN = { wet: [-1, 0], loud: [-1, 0], drop: [-1, 0], battery: [1, 0], torque: [1, 0], manual: [0, -1], auto: [0, -1], entrance: [0, -1] }
function through(name, by = 0) {
  const [x, y] = doors()[name], [ix, iy] = IN[name], [bx, by2] = [iy ? by : 0, ix ? by : 0]
  return [[x - 7 * ix + bx, y - 7 * iy + by2], [x + 7 * ix + bx, y + 7 * iy + by2]]
}
// A walker's loop through stops at `speed` units a second; a number is a wait (seconds) where they are, standing, and
// [seconds, facing] one facing that way. In normal they walk only between stops; in the other modes `route` takes them.
function rounds(p, stops, speed, delay, carry, route) {
  const wait = s => typeof s === 'number' || typeof s[1] === 'string'
  const pts = [] // [seconds, x, y, facing, waited]
  let t = 0, f = 'r'
  stops.forEach((s, i) => {
    const next = stops.slice(i + 1).find(n => !wait(n)), last = pts.at(-1)
    if (wait(s)) {
      const [w, wf] = typeof s === 'number' ? [s] : s
      last[3] = wf ?? (f === 'u' ? 'r' : f)
      t += w
      pts.push([t, last[1], last[2], (f = next ? facing(last.slice(1, 3), next, last[3]) : last[3]), true])
      return
    }
    if (last) t += Math.hypot(s[0] - last[1], s[1] - last[2]) / speed
    if (next) f = facing(s, next, f)
    pts.push([t, s[0], s[1], f, false])
  })
  const pct = x => (100 * x) / t, dur = Math.round(t)
  const still = pts.flatMap(([x, , , , waited], i) => (waited ? [[pct(pts[i - 1][0]), pct(x)]] : []))
  const moving = still.reduce((m, [a, b]) => [...m.slice(0, -1), [m.at(-1)[0], a], [b, 100]], [[0, 100]]).filter(([a, b]) => b > a)
  const pose = (walk, stand) => blink(walk + carry, moving, dur, delay) + blink(stand + carry, still, dur, delay)
  return central(o => (MODE === 'normal' ? actor({ ...o, style: p.style, front: pose(p.fw, p.fs), back: pose(p.bw, p.bs), face: p.f }) : walker(p, o)),
    { track: pts.map(([x, px, py, pf]) => [pct(x), px, py, pf]), dur, delay, carry, route })
}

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
    // in 'out' behind the benches (or in front of the lower one) to the drop test room's side door, and along its far wall
    const [door, drop] = through('drop')
    const ps = [[staff('muff', C.a), 186 + dm, 58, 'r', 0, [R('manual', 186, 56), [door[0], 56], door, drop, R('drop', 156, 103), R('drop', 116, 103)]],
      [staff('muffl', C.H), 216 + dm, 90, 'r', 30, [R('manual', 214, 88), R('manual', 196, 88), [door[0], 88], drop, R('drop', 157, 103), R('drop', 132, 103)]],
      [staff('muff', C.h), 236 + dm, 90, 'l', 60, [R('manual', 240, 100), [door[0], 100], [door[0], 94], [drop[0], 94], R('drop', 154, 103)]]]
    for (const [p, x, y, f, t, route] of ps) {
      const tool = cls(anim(`animation:@ ${D}s step-end infinite`, `${t}%{translate:0 1px}${t + 6}%{translate:0}`), NAILER)
      s += hang(p, x, y, f, still(p, x, y, f === 'l') + at(x, y, tool, f === 'l') + blink(at(x, y, bubble('bang')), [[t, t + 12]], D), route)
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
      shows: [[bubble('ok'), [[45, 55]]], [bubble('chart'), [[95, 100]]]],
      // out of the room's door, across the hall to the battery lab, above the tech at the chamber to its far corner
      route: [[doors().auto[0], 100], through('auto')[0], [doors().auto[0], 150], ...through('battery'), R('right', 470, 182), R('right', 468, 218)] })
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
  // routes keep to the hall's edges: the left one by the wet and loud rooms' doors, the right one by the labs'
  const H = (x, y) => R('hall', x, y), LX = doors().wet[0] + 7, RX = doors().battery[0] - 7
  const wet = through('wet'), loud = through('loud', -4), battery = through('battery'), torque = through('torque')
  // café tables: eating, drinking, talking; in 'out' each table goes to its nearest side room
  {
    const D = 12
    const tables = [[196, 126, staff('hair', C.a), staff('long', C.H), 'food', 'dots',
      [H(186, 140), [LX, 140], wet[1], R('left', 138, 130)], [H(206, 146), [LX, 146], ...wet, R('left', 156, 194)]],
    [364, 128, staff('long', C.a), staff('hair', C.h), 'coffee', 'heart',
      [H(354, 146), [RX, 175], ...battery, R('right', 408, 186)], [H(374, 146), ...battery, R('right', 424, 186)]],
    [196, 266, staff('hair', C.H), staff('long', C.h), 'dots', 'ok',
      [H(180, 262), [LX, loud[0][1]], ...loud, R('left', 150, 228)], [H(206, 255), [LX, loud[0][1]], ...loud, R('left', 148, 228), R('left', 110, 228)]],
    [364, 268, staff('hair', C.h), staff('long', C.a), 'ask', 'coffee',
      [H(354, 252), ...torque, R('right', 404, 272)], [H(374, 256), ...torque, R('right', 404, 278), R('right', 430, 294)]]]
    tables.forEach(([x0, y, a, b, ia, ib, ra, rb], j) => {
      const t = (j * 23) % 60, x = x0 + dh
      s += hang(a, x - 10, y + 3, 'r', seated(a, x - 10, y + 3, false, C.G) + at(x - 10, y + 1, j % 2 ? CUP : SANDWICH) + blink(at(x - 10, y + 1, bubble(ia)), [[t, t + 16]], D), ra)
      s += hang(b, x + 10, y + 3, 'l', seated(b, x + 10, y + 3, true, C.G) + at(x + 10, y + 1, CUP, true) + blink(at(x + 10, y + 1, bubble(ib)), [[t + 30, t + 46]], D), rb)
    })
  }
  // two colleagues talking shop by the logo
  {
    const D = 10, a = staff('hair', C.a, '#4a3a2a'), b = staff('long', C.h)
    const x = 236 + dh
    s += hang(a, x, 284, 'r', still(a, x, 284) + blink(at(x, 284, bubble('bolt')), [[0, 20]], D),
      [[LX, 284], [LX, loud[0][1]], ...loud, R('left', 146, 228), R('left', 106, 228), R('left', 106, 288)])
    s += hang(b, x + 14, 284, 'l', still(b, x + 14, 284, true) + blink(at(x + 14, 284, bubble('ok')), [[30, 50]], D),
      [[x + 14, 286], [RX, 286], ...torque, R('right', 404, 294)])
  }
  // walking door to door, staying in each room a while: one with a tablet between the battery and torque labs, one with
  // a battery pack between the wet and loud rooms, a visitor from the entrance to the manual room and out again
  s += rounds(staff('long', C.a), [[RX, 220], ...battery, R('right', 410, 190), [5, 'r'], ...battery.toReversed(), ...torque, R('right', 404, 284), [5, 'r'],
    ...torque.toReversed(), [RX, 220]], 14, -3, TABLET, [...battery, R('right', 456, 182), R('right', 456, 192)])
  s += rounds(staff('hair', C.H), [[LX, 190], ...wet, R('left', 150, 162), [5, 'l'], ...wet.toReversed(), ...loud, R('left', 150, 228), [5, 'l'],
    ...loud.toReversed(), [LX, 190]], 14, -10, grid(['RRk', 'kkk'], {}, 4, -8), [...wet, R('left', 140, 165)])
  const [out, hall] = through('entrance'), manual = through('manual')
  s += rounds(staff('hair', C.a, '#4a3a2a'), [[out[0], 312], hall, H(220, 140), H(214, 112), ...manual, R('manual', 192, 100), [6, 'r'], ...manual.toReversed(),
    H(214, 112), H(220, 140), hall, [out[0], 312], 3], 14, -6, '', [])
  return s
}
