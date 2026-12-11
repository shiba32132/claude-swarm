// cho-saigon's little stories: who walks where, when, and what they say. Each story loops on its own clock;
// whoever is in the middle goes through central() (or hang/stroll) so they step aside for the chat.
import { bubble, pp, seated, still, who } from '../../tools/kit/body.mjs'
import { lift } from '../../tools/kit/color.mjs'
import { MODE, OUT_DUR, actor, anim, blink, bob, central, hang, stroll, wait, walker } from '../../tools/kit/motion.mjs'
import { at, cls, disc, grid, grids, rect } from '../../tools/kit/svg.mjs'
import { BAG, BILL, CANDY, CAT, CHICK, DOG, DOG_SLEEP, FISH, PIGEON, STOOL, TEAR, basket } from './characters.mjs'
import { C, CC } from './palette.mjs'
import { CANDY_AT, FISH_AT, FRUIT_AT, LEFT_SHIFT, moved } from './stalls.mjs'

export function stories() {
  let s = ''

  // A-C play at their stalls, moved with them
  let m = s.length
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
  s = s.slice(0, m) + moved(FRUIT_AT, s.slice(m))
  m = s.length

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
  s = s.slice(0, m) + moved(CANDY_AT, s.slice(m))
  m = s.length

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
  s = s.slice(0, m) + moved(FISH_AT, s.slice(m))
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
    track: [[0, 300, 300, 'u'], [20, 300, 230, 'u'], [21, 300, 230, 'r'], [26, 300, 230, 'r'], [40, 360, 200, 'r'], [46, 360, 200, 'l'], [62, 300, 110, 'l'], [66, 300, 110, 'l'], [80, 88, 176, 'l'], [84, 88, 176, 'r'], [100, 300, 300, 'r']],
    dur: 50, carry: grid(['zyz', 'yzy'], {}, 4, -8),
    shows: [[bubble('money'), [[21, 26], [40, 46], [62, 66], [80, 84]]]] })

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
      track: [[0, 150, 200, 'r'], [25, 300, 180, 'r'], [40, 330, 240, 'r'], [50, 330, 240, 'l'], [70, 150, 270, 'l'], [84, 88, 232, 'l'], [86, 88, 232, 'r'], [100, 150, 200, 'u']],
      dur: 24, carry: balloon })
  }

  // ---------- the middle of the market: only people, so they can step aside for the chat ----------
  // `hang` (kit/motion.mjs) keeps someone in place in 'normal' and walks them aside otherwise.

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
      track: [[0, -30, 128, 'r'], [20, 100, 128, 'r'], [40, 210, 196, 'r'], [55, 210, 196, 'r'], [100, 520, 196, 'r']], dur: 30, delay: -12, carry: cart,
      shows: [[bubble('honk'), [[40, 46]]], [bubble('money'), [[47, 55]]]] })
  }

  // V. a man balancing a tower of plastic stools on his head
  {
    const stack = Array.from({ length: 5 }, (_, i) => rect(-3, -14 - i * 2, 6, 2, i % 2 ? C.r : '#e05a3a')).join('')
    s += central(o => walker(who('hair', C.y, C.d), o), { track: [[0, 260, 320, 'u'], [100, 270, 30, 'u']], dur: 34, delay: -9, carry: stack })
  }

  // W. more shoppers crossing the middle (on the left, W, M, L, P and U keep to the aisles round the fruit, candy and fish stalls)
  s += stroll(who('bun', C.u, C.d), [130, 320], [340, 40], 8, -4)
  s += stroll(who('hair', C.D, C.n), [350, 300], [120, 60], 9, -14)
  s += central(o => walker(who('hat', C.G, C.d), o), { track: [[0, 90, 310, 'u'], [21, 90, 200, 'r'], [100, 490, 120, 'r']], dur: 58, delay: -25 })

  // M. shoppers passing through
  s += stroll(who('hair', C.G, C.n), [140, 320], [150, -10], 9, -8)
  s += stroll(who('hat', C.D, C.w, C.a, true), [360, 40], [350, 320], 7, -20)
  s += stroll(who('bun', C.q, C.d), [-10, 126], [490, 160], 10, -30)
  s += stroll(who('hair', C.c, C.n), [490, 222], [-10, 166], 8, -12)
  s += stroll(who('kid', C.y), [496, 224], [-4, 168], 8, -12)
  s += stroll(who('hat', C.c, C.n), [250, 320], [260, 40], 8, -5)
  s += stroll(who('bun', C.e, C.w, C.a, true), [490, 110], [-10, 100], 9, -22)
  // a stray dog on its rounds, sniffing
  s += central(o => actor({ ...o, front: DOG('#c9a466') }), { track: [[0, 330, 300, 'r'], [30, 330, 160, 'r'], [36, 330, 160, 'l'], [40, 330, 160, 'r'], [50, 330, 160, 'l'], [80, 260, 80, 'r'], [100, 330, 300, 'r']], dur: 30, delay: -10 })

  // X. two dân phòng (neighbourhood militia) come down from the road and wave the crowd aside, stand guard at the
  // edges of the cleared middle while it lasts, and go back up the road when the crowd returns
  if (MODE !== 'normal') {
    const militia = who('helmet', '#7a8a3e', C.d, '#5a6b2e')
    const wave = blink(rect(4, -10, 1, 6, C.k), [[0, 50]], 0.5) + blink(rect(4, -5, 4, 1, C.k), [[50, 100]], 0.5) + rect(3, -5, 1, 1, C.R)
    // a soft golden halo behind each, slowly pulsing, so the eye finds them in the crowd
    const halo = cls(anim('animation:@ 1.6s ease-in-out infinite', '50%{opacity:.5}'),
      '<g><ellipse cy="-6" rx="9" ry="11" fill="#ffd84a" opacity=".4"/><ellipse cy="-6" rx="6" ry="8" fill="#fff4b0" opacity=".75"/></g>')
    const lit = { ...militia, fw: halo + militia.fw, bw: halo + militia.bw }
    const guard = (track, delay) => walker(lit, { track, dur: OUT_DUR, once: true, carry: bob(wave, -1, 0.5, delay), shows: [[bubble('bang'), [[10, 40]]]] })
    const left = [[0, 282, -14, 'l'], [55, 282, 140, 'l'], [100, 170, 146, 'l']]
    const right = [[0, 298, -14, 'r'], [55, 298, 140, 'r'], [85, 390, 146, 'r'], [100, 408, 146, 'r']]
    const home = side => [[0, ...side.at(-1).slice(1, 3), 'u'], ...(side === right ? [[15, 390, 146, 'u']] : []), [100, side[0][1], -14, 'u']]
    s += MODE === 'out' ? guard(left, 0) + guard(right, -0.25) : guard(home(left), 0) + guard(home(right), -0.25)
  }

  return s
}
