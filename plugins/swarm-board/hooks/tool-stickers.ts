// milwaukee-lab's reply stickers: 20 power tools as pixel art, each drawn as a die-cut sticker (a steel-grey outline one
// pixel wide and a hard dark shadow), upright. The lab look puts one in the top-left corner of Claude's reply
// box. Grids face left; '.' is clear, the other letters are PAL's colors (the lab's red, black and greys).

type Path = { d: string; color: `#${string}` }

// Every color stays at 3:1 or more against the reply's white and cream words: the app drops a reply rule for its own
// colors when a color of its drawing is under that (the style docs: every color of a fill counts as behind the words).
const PAL: Record<string, `#${string}`> = {
  R: '#db011c', // Milwaukee red
  r: '#8e0012', // its shade
  k: '#1c1c1c',
  d: '#45454b',
  g: '#6e6e76',
  s: '#7a7a82', // steel
  y: '#9a6a00', // lamp, LEDs
  G: '#237a30', // charge gauge
}

export const TOOLS: { name: string; grid: string[] }[] = [
  { name: 'drill/driver', grid: [
    '....kkkkkkkkk...',
    '...kRRRRRRRRRk..',
    'gsskRRRRRRRRRRk.',
    'gsskRRRRRRRRRRk.',
    '...kRRRRRRRRRk..',
    '....kkkk.kRRk...',
    '.......k.kRRk...',
    '.........kRRk...',
    '.........kRRk...',
    '........kkkkkk..',
    '.......kRRRRRRk.',
    '.......kkkkkkkk.',
  ] },
  { name: 'impact driver', grid: [
    '......kkkkkkk...',
    '.....kddRRRRRk..',
    'gggskddRRRRRRRk.',
    '...skddRRRRRRRk.',
    '.....kddRRRRRk..',
    '......kkk.kRRk..',
    '........k.kRRk..',
    '..........kRRk..',
    '..........kRRk..',
    '.........kkkkkk.',
    '........kRRRRRRk',
    '........kkkkkkkk',
  ] },
  { name: 'impact wrench', grid: [
    '.....kkkkkkkkk..',
    'ss..kdddRRRRRRk.',
    'sssskdddRRRRRRRk',
    'sssskdddRRRRRRRk',
    'ss..kdddRRRRRRk.',
    '.....kkkkk.kRRk.',
    '.........k.kRRk.',
    '...........kRRk.',
    '...........kRRk.',
    '..........kkkkkk',
    '.........kRRRRRk',
    '.........kkkkkkk',
  ] },
  { name: 'hammer drill', grid: [
    '.....kkkkkkkkk..',
    'ggsskdRRRRRRRRk.',
    'ggsskdRRRRRRRRk.',
    '....kdRRRRRRRk..',
    '....kkk.kkkRRk..',
    '...kk...k.kRRk..',
    '..kk......kRRk..',
    '.kk.......kRRk..',
    '.k.......kkkkkk.',
    '........kRRRRRRk',
    '........kkkkkkkk',
  ] },
  { name: 'circular saw', grid: [
    '........kkkk....',
    '.......kRRRRk...',
    '.......kRk.kRk..',
    '...kkkkkRk.kRk..',
    '..kRRRRRRRRRRk..',
    '.kRRRRRRRRRRRRk.',
    'kRRRRRkkkRRRRRRk',
    'kRRRRkdgdkRRRRRk',
    'kkkkkkkkkkkkkkkk',
    '..ssssssssssss..',
    '...sgsgsgsgss...',
    '.....ssssss.....',
  ] },
  { name: 'Sawzall', grid: [
    '..........kkkkk.',
    '......kkkkRRRRRk',
    '....kkddddRRRRRk',
    'sssskdddddRRk.Rk',
    'sgsgkdddddRRk.Rk',
    '....kkddddRRRRRk',
    '......kkkkkRRRk.',
    '..........kRRRk.',
    '..........kkkkk.',
  ] },
  { name: 'jigsaw', grid: [
    '..kkkkkkkkkk....',
    '.kRRRRRRRRRRk...',
    '.kRk......kRk...',
    '.kRRRRRRRRRRRk..',
    '.kRRRRRRRRRRRRk.',
    '.kddddddRRRRRRk.',
    'kkkkkkkkkkkkkkkk',
    '...ss...........',
    '...sg...........',
    '...ss...........',
    '...sg...........',
  ] },
  { name: 'angle grinder', grid: [
    '.kk.............',
    'kssk............',
    'ksskk...kk......',
    'kssdk...kk......',
    'kssdkkkkkkkkkkk.',
    'kssddkRRRRRRRRRk',
    'kssddkRRRRRRRRRk',
    'kssdkkkkkkkkkkk.',
    'ksskk...........',
    'kssk............',
    '.kk.............',
  ] },
  { name: 'ratchet', grid: [
    '..kkkk..........',
    '.kssssk.........',
    'kssddsskkkkkkkk.',
    'ksdkkdsssRRRRRRk',
    'ksdkkdsssRRRRRRk',
    'kssddsskkkkkkkk.',
    '.kssssk.........',
    '..kddk..........',
    '..kkkk..........',
  ] },
  { name: 'rotary hammer', grid: [
    '..........kkkkk.',
    '.....kkkkkRRRRRk',
    'gggskddddRRRk.Rk',
    'gggskddddRRRk.Rk',
    '.....kkkkRRRk.Rk',
    '.........kkRRRRk',
    '.........kRRRRRk',
    '.........kkkkkkk',
  ] },
  { name: 'multi-tool', grid: [
    'ss..............',
    'ssk...kkkkkkkk..',
    'sskkkkdRRRRRRRk.',
    'sgddddkRRRRRRRRk',
    'sgddddkRRRRRRRRk',
    'sskkkkdRRRRRRRk.',
    'ssk...kkkkkkkk..',
    'ss..............',
  ] },
  { name: 'band saw', grid: [
    '....kkkkkkkk....',
    '....kRk..kRk....',
    '.kkkkkkkkkkkkkk.',
    'kRRRRRRRRRRRRRRk',
    'kRRkkkkkkkkkkRRk',
    'kRRk........kRRk',
    'kRRk........kddk',
    'kRRk........kRRk',
    'kRRRk......kRRRk',
    'kssssssssssssssk',
    'kkkkk......kkkkk',
  ] },
  { name: 'heat gun', grid: [
    '.y..y...........',
    '..y..y..........',
    '.y..y...........',
    '....kkkkkkkkkkk.',
    'gggkdddRRRRRRRRk',
    'gsgkdddRRRRRRRRk',
    'gggkdddRRRRRRRRk',
    '....kkkkkk.kRRk.',
    '...........kRRk.',
    '...........kRRk.',
    '..........kkkkkk',
    '..........kRRRRk',
    '..........kkkkkk',
  ] },
  { name: 'framing hammer', grid: [
    '.kkkkkkkkkkkk...',
    'ksssssssssssssk.',
    'kssskkkkkksssssk',
    '.kkk....kRk.kkk.',
    '........kRk.....',
    '........kRk.....',
    '........kRk.....',
    '.......kkkkk....',
    '.......kdddk....',
    '.......kdddk....',
    '.......kdddk....',
    '........kkk.....',
  ] },
  { name: 'work light', grid: [
    '..kkkkkkkkkkkk..',
    '.kRRRRRRRRRRRRk.',
    '.kRyyyyyyyyyyRk.',
    '.kRyyyyyyyyyyRk.',
    '.kRyyyyyyyyyyRk.',
    '.kRRRRRRRRRRRRk.',
    '..kkkkkkkkkkkk..',
    '.......kk.......',
    '.......kk.......',
    '......kkkk......',
    '....kk.kk.kk....',
    '..kk...kk...kk..',
  ] },
  { name: 'PACKOUT', grid: [
    '.....kkkkkk.....',
    '.....k....k.....',
    '.kkkkkkkkkkkkkk.',
    'kddddddddddddddk',
    'kkkkkkkkkkkkkkkk',
    'kRRgRRRRRRRRgRRk',
    'kRRgRRRRRRRRgRRk',
    'kRRRRRRRRRRRRRRk',
    'kRRRRRRRRRRRRRRk',
    'kRRRRRRRRRRRRRRk',
    'kkkkkkkkkkkkkkkk',
    '.kk..........kk.',
  ] },
  { name: 'M18 battery', grid: [
    '...kkkkkkkkkk...',
    '..kRRRRRRRRRRk..',
    '..kRRkkkkkkRRk..',
    'kkkkkkkkkkkkkkkk',
    'kRRRRRRRRRRRRRRk',
    'kRRRRRRRRRRRRRRk',
    'kddddddddddddddk',
    'kdGGdGGdGGdkkddk',
    'kddddddddddddddk',
    'kkkkkkkkkkkkkkkk',
  ] },
  { name: 'tape measure', grid: [
    '...kkkkkkkk.....',
    '..kRRRRRRRRk....',
    '.kRRRRRRRRRRk...',
    'kRRRRkkkkRRRRk..',
    'kRRRkddddkRRRk..',
    'kRRRkddddkRRRkkk',
    'kRRRkddddkRRRssk',
    'kRRRRkkkkRRRRsgs',
    '.kRRRRRRRRRRk.ss',
    '..kkkkkkkkkkk...',
  ] },
  { name: 'pipe wrench', grid: [
    '.sss............',
    'sgsss...........',
    'ss.ss...........',
    '...kss..........',
    '...sssk.........',
    '.....kRRk.......',
    '......kRRk......',
    '.......kRRk.....',
    '........kRRk....',
    '.........kRRk...',
    '..........kRRk..',
    '...........kRRk.',
    '............kkk.',
  ] },
  { name: 'shop vac', grid: [
    '......kkkkkkkk..',
    '.....kRRRRRRRRk.',
    '.kkk.kkkkkkkkkk.',
    'kdddkkRRRRRRRRk.',
    'kdk..kRRRRRRRRk.',
    'kdk..kRRRRRRRRk.',
    'kdk..kRRRRRRRRk.',
    'kdk..kRRRRRRRRk.',
    'kdk..kkkkkkkkkk.',
    'kssk..kk....kk..',
    'kkkk............',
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

// One tool as a sticker, as fill paths: the cell `px` points wide, centred on cx, cy and turned `deg` degrees.
export function sticker(grid: readonly string[], cx: number, cy: number, px: number, deg: number, edge = PAL.R!): Path[] {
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
    ...[...byColor].map(([ch, cells]) => ({ d: path(cells), color: PAL[ch]! })),
  ]
}
