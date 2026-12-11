// cho-saigon's people, animals, small things and speech-bubble icons, drawn in rows of palette characters.
import { bubbles, legs, people, pp } from '../../tools/kit/body.mjs'
import { lift } from '../../tools/kit/color.mjs'
import { grid } from '../../tools/kit/svg.mjs'
import { C, CC } from './palette.mjs'

// ---------- people: standing, facing right, feet on 0,0 ----------
// t (top), l (legs) and a (hair) are the outfit colors each person sets; s skin, k eyes and feet, M mouth.
people({
  palette: CC,
  adult: {
    heads: {
      hair: [['...aaaa...', '..aaaaaa..', '..aasssa..', '..assksk..', '..asssss..', '...ssMs...'],
        ['...aaaa...', '..aaaaaa..', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '...ssss...']],
      hat: [['....hh....', '...hhhh...', '..hhHhhh..', 'HHHHHHHHHH', '...sksks..', '...ssMs...'],
        ['....hh....', '...hhhh...', '..hhhhhh..', 'HHHHHHHHHH', '...aaaa...', '...ssss...']],
      bun: [['....aa....', '...aaaa...', '..aasssa..', '..assksk..', '..asssss..', '...ssMs...'],
        ['....aa....', '...aaaa...', '..aaaaaa..', '..aaaaaa..', '...aaaa...', '...ssss...']],
      // a pith helmet (mũ cối) in the top's color with a brim in a, as the dân phòng wear
      helmet: [['...tttt...', '..tttttt..', '..tttttt..', '.aaaaaaaa.', '...sksks..', '...ssMs...'],
        ['...tttt...', '..tttttt..', '..tttttt..', '.aaaaaaaa.', '...kkkk...', '...ssss...']],
    },
    torso: ['..tttttt..', '.stttttts.', '.stttttts.'],
    shorts: ['..llllll..'],
    dress: ['..tttttt..'],
    legs: [['..ll..ll..', '..kk..kk..'], ['...llll...', '...kkkk...']],
  },
  kid: {
    head: ['..aaaa..', '.aaaaaa.', '.asksks.', '..ssMs..'],
    back: ['..aaaa..', '.aaaaaa.', '.aaaaaa.', '..ssss..'],
    torso: ['.tttttt.', 'stttttts'],
    shorts: ['.llllll.'],
    legs: [['.ll..ll.', '.kk..kk.'], ['..llll..', '..kkkk..']],
  },
  usual: { l: C.d, a: C.a, stool: C.c },
})

// ---------- animals and things, facing right, feet on 0,0 ----------
export const DOG = (n = C.n) => pp(grid(['.......NN.', 'n......nkn', '.nnnnnnnnk', '.nnnnnnn..'], { ...CC, n: lift(n) }, -5, -6) +
  legs([['.n.n..n.n.', '.n.n..n.n.'], ['..nn...nn.', '..nn...nn.']], { ...CC, n: lift(n) }, -5, -2))
export const DOG_SLEEP = pp(grid(['.NN.......', 'nnnnnnnnn.', 'nknnnnnnnn', '.nnnnnnnn.'], CC, -5, -4))
export const CAT = pp(grid(['q....q.q', 'q....qqq', '.qqqqqkq', '.qqqqqq.'], CC, -4, -5) + legs([['.q.q.q.q'], ['..q.q.q.']], CC, -4, -1))
export const CHICK = pp(grid(['....r.', '...zkq', 'z..zzz', 'zzzzzz', '.zzzz.'], CC, -3, -6) + legs([['..q.q.'], ['...qq.']], CC, -3, -1))
export const FISH_ROWS = ['xxxx.x', 'xkxxxx'], FISH_MAP = { x: '#7f949e' }
// small things drawn once in <defs> and reused
export const THING_DEFS = `<g id="pg">${pp(grid(['..gk', 'gggq', '.q..'], CC, -2, -3))}</g><g id="fs">${grid(FISH_ROWS, FISH_MAP, -3, -1)}</g>`
export const FISH = '<use href="#fs"/>'
export const PIGEON = '<use href="#pg"/>'
export const BAG = grid(['.r.', 'rrr', 'rrr'], {}, -1, -1)
export const BILL = grid(['GGG', 'GyG'], {}, -1, -1)
export const CANDY = grid(['y.D.y', '.DDD.'], {}, -2, -1)
// a basket of two fruits, as an entry for grids()
export const basket = (x, y, f1, f2) => [['.1212.', '212121', 'BBBBBB', 'BbBbBb', '.BBBB.'], { 1: f1, 2: f2 }, x - 3, y - 4]
export const BOWL_ROWS = ['zttz', '.zz.']
export const WHEEL = ['.kk.', 'kggk', '.kk.']
export const STOOL = c => grid(['cccc', 'c..c'], { c }, -2, -2)
export const TEAR = grid(['W....W', 'W....W'], {}, -3, -6)

// speech-bubble icons, 5x3 each (bubble(name) shows one)
export const BUBBLE_DEFS = bubbles({
  ask: ['.kk..', '...k.', '..k..'], dots: ['.....', 'k.k.k', '.....'], money: ['GGGGG', 'GyGyG', 'GGGGG'],
  bang: ['..r..', '..r..', '..k..'], heart: ['.D.D.', '.DDD.', '..D..'], candy: ['y.D.y', '.DDD.', 'y.D.y'],
  cry: ['u...u', 'u...u', '.kkk.'], angry: ['r.r.r', '.rrr.', 'r.r.r'], zzz: ['kkk..', '.k...', 'kkk..'],
  honk: ['r.r.r', '.....', 'r.r.r'], bone: ['z...z', 'zzzzz', 'z...z'], ouch: ['r...r', '.r.r.', 'r...r'],
  fish: ['xxx.x', 'xkxxx', 'xxx.x'], note: ['..kk.', '..k..', 'kk...'],
})
