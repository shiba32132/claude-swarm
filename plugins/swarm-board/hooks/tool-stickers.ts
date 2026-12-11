// milwaukee-lab's reply stickers: 20 power tools as pixel art, each drawn as a die-cut sticker (a steel-grey outline one
// pixel wide and a hard dark shadow), upright. The lab look puts one in the top-left corner of Claude's reply
// box. Grids face left; '.' is clear, the other letters are PAL's colors (the lab's red, black and greys).

type Path = { d: string; color: `#${string}` }

// Every color stays at 3:1 or more against the reply's white and cream words: the app drops a reply rule for its own
// colors when a color of its drawing is under that (the style docs: every color of a fill counts as behind the words).
const PAL: Record<string, `#${string}`> = {
  R: '#db011c', // Milwaukee red
  H: '#ee2c44', // its lit side
  r: '#8e0012', // its shade
  k: '#1c1c1c',
  d: '#45454b',
  g: '#6e6e76',
  s: '#7a7a82', // steel
  h: '#84848a', // lit steel
  y: '#9a6a00', // lamp, LEDs
  G: '#237a30', // charge gauge
}

export const TOOLS: { name: string; grid: string[] }[] = [
  { name: 'drill/driver', grid: [
    '......kkkkkkkkkkkk..',
    '.....kRHHHHHHHHHRRk.',
    '..kkkdRRRRRRRRRRRRrk',
    'kkgsgdRRRRRRRRRRRRrk',
    'shgsgdRRRRRRRkkkkRrk',
    'kkgsgdRRRRRRRRRRRRrk',
    '..kkkdrrrrrrrrrrrrrk',
    '.....kkkkkkkdRRrkkk.',
    '..........dkdRRrk...',
    '..........dkdRRrk...',
    '...........kdRRrk...',
    '.......kkkkkkkkkkkk.',
    '......kRHHHHHHHHHRrk',
    '......kdGGGddddddrdk',
    '......kkkkkkkkkkkkkk',
  ] },
  { name: 'impact driver', grid: [
    '.......kkkkkkkkkk..',
    '......kRHHHHHHHRRk.',
    '...kkkdRRRRRRRRRRrk',
    'kkkdddgRRRRRRRRRRrk',
    'shkdhdgRRkkkkkRRRrk',
    'kkkdddgRRRRRRRRRRrk',
    '...kkkdrrrrrrrrrrrk',
    '......kkkkkdRRrkkk.',
    '.........dkdRRrk...',
    '.........dkdRRrk...',
    '..........kdRRrk...',
    '......kkkkkkkkkkkk.',
    '.....kyHHHHHHHHHRrk',
    '.....kdGGGdddddddrk',
    '.....kkkkkkkkkkkkkk',
  ] },
  { name: 'impact wrench', grid: [
    '......kkkkkkkkkkkkk..',
    '.....kRHHHHHHHHHHRRk.',
    '..kkkddRRRRRRRRRRRRrk',
    'hskdhdgRRRkkkkkkRRRrk',
    'sskdddgRRRRRRRRRRRRrk',
    '..kkkddrrrrrrrrrrrrrk',
    '.....kkkkkkkkdRRrkkkk',
    '...........dkdRRrk...',
    '...........dkdRRrk...',
    '............kdRRrk...',
    '............kdRRrk...',
    '........kkkkkkkkkkkk.',
    '.......kRHHHHHHHHHRrk',
    '.......kdGGGdddddddrk',
    '.......kkkkkkkkkkkkkk',
  ] },
  { name: 'hammer drill', grid: [
    '.......kkkkkkkkkkkk..',
    '......kRHHHHHHHHHRRk.',
    '...kkkdRRRRRRRRRRRRrk',
    'kkkgsgdRRRRRRRRRRRRrk',
    'shhgsgdRRRRRRRkkkkRrk',
    'kkkgsgdRRRRRRRRRRRRrk',
    '...kkkdrrrrrrrrrrrrrk',
    '...kdk.kkkkkkdRRrkkkk',
    '..kdk......dkdRRrk...',
    '..kdk......dkdRRrk...',
    '.kdk........kdRRrk...',
    '.kdk......kkkkkkkkkk.',
    '.kk......kRHHHHHHHRrk',
    '.........kdGGGddddrk.',
    '.........kkkkkkkkkkkk',
  ] },
  { name: 'circular saw', grid: [
    '......kkkkkk.........',
    '....kkRHHHHRkk....kkk',
    '...kRRRRRRRRRRk..kHRk',
    '..kRRRRRRRRRRRRk.kRrk',
    '.kRRRRRkkkRRRRRRkkRrk',
    '.kRRRRkdhdkRRRRRRRRrk',
    '.kRRRRkhdhkRRRkkkkkkk',
    '.kRRRRRkkkRRRkRHHHRrk',
    'ksssssssssssskdGGddrk',
    'kgsgsgsgsgsgskkkkkkkk',
    'kgsgsgsgsgsgk........',
    '.kkgsgsgsgkk.........',
    '...kkkkkkk...........',
  ] },
  { name: 'Sawzall', grid: [
    '............kkkkkkk..',
    '.........kkkRHHHHHRk.',
    '......kkkddRRRRRRRRrk',
    '.....kdkdhdRRRkkkkRrk',
    'hsssssdkdddRRk...kRrk',
    'sgsgsgdkdddRRk...kRrk',
    '.....kdkdddRRRkkkRRrk',
    '......kkkkkrrrrRRRRrk',
    '..........kkkkkRHHRrk',
    '..............kdGGdrk',
    '..............kkkkkkk',
  ] },
  { name: 'jigsaw', grid: [
    '...kkkkkkkkkkkk......',
    '..kRHHHHHHHHHHRk.....',
    '..kRkkkkkkkkkkRrk....',
    '..kRk........kRrk....',
    '.kkRkkkkkkkkkkRrkkkkk',
    'kRRRRRRRRRRRRRRRkHHRk',
    'kRHHHRRRRRRRRRRRkRRrk',
    'kddddddRRRRRRRRRkdGrk',
    'ksssssssssssssssskkkk',
    'kkkkkkkkkkkkkkkkkk...',
    '...sh................',
    '...sg................',
    '...sh................',
    '...sg................',
    '...s.................',
  ] },
  { name: 'angle grinder', grid: [
    '.kkk.................',
    'kshsk................',
    'ksssk.....kk.........',
    'kssdkk...kddk........',
    'ksddhk..kkkkkkkkkkkkk',
    'ksdddkkkRRRRRRRRkHRrk',
    'ksddkkdkRHHRRRRRkRRrk',
    'ksddhkdkRRRRRRRRkdGrk',
    'ksddkkkkrrrrrrrrkddrk',
    'ksddkk...kdddddkkkkkk',
    'ksssk.....kkkkk......',
    'kshsk................',
    '.kkk.................',
  ] },
  { name: 'ratchet', grid: [
    '..kkkk...............',
    '.khsssk..............',
    'khsddssk....kkkkkk...',
    'ksdkkdsskkkkRHHHRk...',
    'ksdkkdsssddkRRRRrkkkk',
    'khsddsssddkRRRRRrkGGk',
    '.ksssskkkkkkrrrrrkddk',
    '..kddk.....kkkkkkkkkk',
    '..kkkk...............',
  ] },
  { name: 'rotary hammer', grid: [
    '.............kkkkkkk.',
    '..........kkkRHHHHHk.',
    '.........kRRRRkkkkRrk',
    '.....kkkkRRRRRk..kRrk',
    'kkkkkdhdgRRRRRk..kRrk',
    'hssskdddgRRRRRk..kRrk',
    'kkkkkdddgRRRRRRRRRRrk',
    '.....kkkdrrrrkkkRRRrk',
    '.....kdk..kkkkRHHHHrk',
    '....kdk...kdGGddddddk',
    '....kdk...kkkkkkkkkkk',
    '...kdk...............',
    '...kk................',
  ] },
  { name: 'multi-tool', grid: [
    'sk...................',
    'hgk.....kkkkkkkkkkk..',
    'sgkk..kkRHHHHHHHHRk..',
    'sgddkkdkRRRRRRRRRRrkk',
    'sgdhddddRRRRkkkkRRrHk',
    'sgddkkdkRRRRRRRRRRrRk',
    'sgkk..kkrrrrrrrrrrrdk',
    'hgk.....kkkkkkkkkkkkk',
    'sk...................',
  ] },
  { name: 'band saw', grid: [
    '....kkkkkkkkkkkk....',
    '...kdk........kdk...',
    '.kkkkkkkkkkkkkkkkkk.',
    'kRHHHHHHHHHHHHHHHHRk',
    'kRdhdRRRRRRRRRRRRRrk',
    'kRhdhRkkkkkkkkkkRRrk',
    'kRdhdk.........kRRrk',
    'kRRRk..........kkkkk',
    'kRRRk..........kdhdk',
    'kRRRk..........kdddk',
    'kRRRRkkkkkkkkkkkRRrk',
    'kddssssssssssssssddk',
    'kRRRRRrkkkkkkkkRRRrk',
    'kkkkkkk.kdGGdk.kkkkk',
    '........kkkkkk......',
  ] },
  { name: 'heat gun', grid: [
    '.y...y...............',
    '..y...y.....kkkkkkk..',
    '.y...y.....kRHHHHHRk.',
    'kkkk......kRRRRRRRRrk',
    'kshkkkkkkkdRRRRRRRRrk',
    'ksskdhdkddgRRkkkkRRrk',
    'kshkkkkkkkdRRRRRRRRrk',
    'kkkk......kdrrrrrrrrk',
    '...........kkkkdRRrkk',
    '..............kdRRrk.',
    '.............dkdRRrk.',
    '..............kdRRrk.',
    '...........kkkkkkkkkk',
    '..........kRHHHHHHRrk',
    '..........kkkkkkkkkkk',
  ] },
  { name: 'framing hammer', grid: [
    '..kkkkkkkkkkkkkk..',
    '.khhhhhhhhhhhhssk.',
    'kssssssssssssssssk',
    'ksssskkkkkksgssssk',
    '.kkkk.....kssk.kkk',
    '.........kssk.....',
    '.........kssk.....',
    '.........ksdk.....',
    '........kRRRk.....',
    '........kRHRk.....',
    '........kRRrk.....',
    '........kRHRk.....',
    '........kRRrk.....',
    '........kdddk.....',
    '.........kkk......',
  ] },
  { name: 'work light', grid: [
    '.kkkkkkkkkkkkkkkkkk.',
    'kRHHHHHHHHHHHHHHHHRk',
    'kRkkkkkkkkkkkkkkkkRk',
    'kRkyyyyyyyyyyyyyykRk',
    'kRkyykyykyykyykyykRk',
    'kRkyyyyyyyyyyyyyykRk',
    'kRkkkkkkkkkkkkkkkkRk',
    'kRRRRRRRRRRRRRRRRRrk',
    '.kkkkkkkkkkkkkkkkkk.',
    '.........kk.........',
    '........kddk........',
    '........kddk........',
    '......kkkkkkkk......',
    '.....kRHHHHHRrk.....',
    '.....kkkkkkkkkk.....',
  ] },
  { name: 'PACKOUT', grid: [
    '......kkkkkkkk......',
    '.....kdkkkkkkdk.....',
    '.kkkkkdkkkkkkdkkkkk.',
    'kddddddddddddddddddk',
    'kdgdddddddddddddgddk',
    'kkkkkkkkkkkkkkkkkkkk',
    'kRHHHHHHHHHHHHHHHHRk',
    'kRsRRRRRRRRRRRRRsRrk',
    'kRsRRRRRRRRRRRRRsRrk',
    'kRRRRRRRRRRRRRRRRRrk',
    'kRRRRRRRRRRRRRRRRRrk',
    'kkkkkkkkkkkkkkkkkkkk',
    'kddddddddddddddddddk',
    'kkkkkkkkkkkkkkkkkkkk',
    '.kdk............kdk.',
  ] },
  { name: 'M18 battery', grid: [
    '....kkkkkkkkkkk.....',
    '...kRHHHHHHHHHRk....',
    '...kRRkkkkkkkRRrk...',
    '..kkkkddddddkkkkkk..',
    '.kRHHHHHHHHHHHHHRrk.',
    'kRRRRRRRRRRRRRRRRRrk',
    'kRRRRRRRRRRRRRRRRRrk',
    'kkkkkkkkkkkkkkkkkkkk',
    'kddddddddddddddddddk',
    'kdGGdGGdGGdddddkkdrk',
    'kddddddddddddddddddk',
    'kkkkkkkkkkkkkkkkkkkk',
  ] },
  { name: 'tape measure', grid: [
    '....kkkkkkkkk........',
    '..kkRHHHHHHHRkk......',
    '.kRHRRRRRRRRRRRk.....',
    'kRHRRRkkkkkRRRRrk....',
    'kRRRRkdddddkRRRrk....',
    'kRRRkddhddddkRRrk....',
    'kRRRkdddddddkRRrkkkkk',
    'kRRRkdddddddkRRrykykk',
    'kRRRRkdddddkRRRryyyyk',
    'kRRRRRkkkkkRRRRrkkkkk',
    '.kRRRRRRRRRRRRrk.....',
    '..kkrrrrrrrrrkk......',
    '....kkkkkkkkk........',
  ] },
  { name: 'pipe wrench', grid: [
    '.kkkkkk........',
    'khsssssk.......',
    'kssssssk.......',
    'kkkkkssk.......',
    '.kgsgkssk......',
    '.kkkkkssk......',
    '....kssssk.....',
    '....kshsgk.....',
    '.....kkskkk....',
    '.......kRHk....',
    '........kRHk...',
    '.........kRHk..',
    '..........kRHk.',
    '...........kRrk',
    '............kkk',
  ] },
  { name: 'shop vac', grid: [
    '........kkkkkkkkkkk.',
    '.......kRHHHHHHHHRrk',
    '.......kRRkkkkkkRRrk',
    '.......kkkkkkkkkkkkk',
    '..kkkk.kRHHHHHHHHRrk',
    '.kdddkkRRRRRRRRRRRrk',
    'kddkkddRRRRRRRRRRRrk',
    'kdk..kkRRRRRRRRRRRrk',
    'kdk...kRRRRRRRRRRRrk',
    'kdk...kRRRRRRRRRRRrk',
    'kdk...krrrrrrrrrrrrk',
    'kgk...kkkkkkkkkkkkkk',
    'kdk....kdk......kdk.',
    'ksk....kkk......kkk.',
    'kkk.................',
  ] },
]

// The cells of a mask as closed outlines: every cell's edges, minus those two cells share, chained into loops.
function outline(cells: Set<string>): number[][][] {
  const next = new Map<string, [number, number]>()
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const back = `${x1},${y1}>${x0},${y0}`
    if (next.has(back)) next.delete(back)
    else next.set(`${x0},${y0}>${x1},${y1}`, [x1, y1])
  }
  for (const c of cells) {
    const [x, y] = c.split(',').map(Number) as [number, number]
    edge(x, y, x + 1, y); edge(x + 1, y, x + 1, y + 1); edge(x + 1, y + 1, x, y + 1); edge(x, y + 1, x, y)
  }
  const from = new Map<string, string[]>()
  for (const k of next.keys()) {
    const a = k.split('>')[0]!
    from.set(a, [...(from.get(a) ?? []), k])
  }
  const loops: number[][][] = []
  while (next.size) {
    const first = next.keys().next().value!
    const loop: number[][] = []
    let k: string | undefined = first
    while (k && next.has(k)) {
      const [a] = k.split('>')
      const [x1, y1]: [number, number] = next.get(k)!
      next.delete(k)
      loop.push(a!.split(',').map(Number))
      k = from.get(`${x1},${y1}`)?.find(e => next.has(e))
    }
    loops.push(loop)
  }
  return loops
}

// One tool as a sticker, as fill paths: the cell `px` points wide, centred on cx, cy and turned `deg` degrees; its
// letters are `pal`'s colors (the market's goods bring their own).
export function sticker(grid: readonly string[], cx: number, cy: number, px: number, deg: number, edge = PAL.R!, pal = PAL): Path[] {
  const w = Math.max(...grid.map(r => r.length)), h = grid.length
  const cos = Math.cos(deg * Math.PI / 180), sin = Math.sin(deg * Math.PI / 180)
  const at = (x: number, y: number, dx = 0, dy = 0) => {
    const u = (x - w / 2) * px, v = (y - h / 2) * px
    return `${+(cx + u * cos - v * sin + dx).toFixed(1)} ${+(cy + u * sin + v * cos + dy).toFixed(1)}`
  }
  const path = (cells: Set<string>, dx = 0, dy = 0) =>
    outline(cells).map(l => 'M' + l.map(([x, y]) => at(x!, y!, dx, dy)).join('L') + 'Z').join('')
  const byColor = new Map<string, Set<string>>()
  const die = new Set<string>()
  grid.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return
    if (!byColor.has(ch)) byColor.set(ch, new Set())
    byColor.get(ch)!.add(`${x},${y}`)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) die.add(`${x + i},${y + j}`)
  }))
  return [
    { d: path(die, 0.8, 1.2), color: '#1c1c1c' }, // a hard shadow: a translucent color would count as see-through
    { d: path(die), color: edge },
    ...[...byColor].map(([ch, cells]) => ({ d: path(cells), color: pal[ch]! })),
  ]
}
