import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeMessageRule, ThemeSetArgs, Timer } from 'claude-code'

import type { MarketMode, Snapshot, SwarmAgent, SwarmTask, View } from '../types'
import { makeColors } from './make-colors.js'
import { DEF, MIL } from './palette.js'
import { SCENE_BACK, SCENE_MS, SCENE_NORMAL, SCENE_OUT } from './scene.js'
import * as LAB from './scene-milwaukee-lab.js'
import * as LAB_SIDEBAR from './scene-milwaukee-lab-sidebar.js'
import { GOODS, GOODS_PAL } from './market-stickers.js'
import { sticker, TOOLS } from './tool-stickers.js'

// Reads the event log written by the swarm hook (~/.claude/swarm/events.jsonl), plus the other machines'
// events the shared queue's sync.js copies to remote-events.jsonl, and draws agent status + task history
// in a pane beside the chat. It also sets the cho-saigon theme: a pixel-art Saigon market behind the chat,
// with a stall per agent slot in its top-left corner, standing empty while that agent works; or milwaukee-lab,
// a tool test lab whose top-right agent room has a desk per slot, the agent typing there while it works.

const PANE = 'swarm-board'
const TITLE = 'Swarm'
const POLL_MS = 2000
const MAX_READ = 3 * 1024 * 1024 // newest 3 MiB of the log is plenty for the board
const PAGE = 15
const STALE_MS = 6 * 3600e3
const RESERVE_MS = 60e3 // a granted dispatch holds a slot this long while waiting for its agent_start
const DEFAULT_MAX_WAIT_S = 1800 // SWARM_QUEUE_MAX_WAIT_S default, as in dashboard/lib.js
const REMOTE_FRESH_MS = 90e3 // an older copy of the other machines' events is ignored, as in dashboard/lib.js
const DEFAULT_STUCK_S = 2700 // SWARM_STUCK_S default, as in dashboard/lib.js

const snapshot = atom({ plugin: 'swarm-board', key: 'snapshot' } as const,
  { agents: [], tasks: [], at: 0, source: '' } as Snapshot, { shape: 'snapshot-1' })
const view = atom({ plugin: 'swarm-board', key: 'view' } as const,
  { tab: 'agents', filter: '', page: 0, open: null } as View, { shape: 'view-1' })
// The busy slots for the agent market, or null with no swarm log. Kept apart from the snapshot, which ticks
// every POLL_MS, so the backdrop redraws only when a slot turns busy or idle.
const market = atom({ plugin: 'swarm-board', key: 'market' } as const, null as string[] | null, { shape: 'market-1' })
// What the market crowd is doing: going about its day, clearing the middle for the chat, or coming back.
const mode = atom({ plugin: 'swarm-board', key: 'mode' } as const, 'normal' as MarketMode, { shape: 'mode-1' })
// This session's theme, an id from THEMES: kept for the session only (not $.store), so every session starts on cho-saigon.
const chosen = atom({ plugin: 'swarm-board', key: 'theme' } as const, 'cho-saigon' as string, { shape: 'theme-1' })

// Same roster as dashboard/lib.js DEFAULT_ROSTER (the pane uses its own icons).
type Roster = { type: string; slots: string[]; capacity: number; icon: string; color: string }
const ROSTER: Roster[] = [
  { type: 'lead', slots: ['Lead'], capacity: 3, icon: '♛', color: '#f59e0b' },
  { type: 'coder', slots: ['Coder 1'], capacity: 1, icon: '⌨', color: '#6366f1' }, // Opus
  { type: 'coder-lite', slots: ['Coder 2', 'Coder 3'], capacity: 1, icon: '⌨', color: '#4f46e5' }, // Sonnet
  { type: 'researcher', slots: ['Researcher'], capacity: 1, icon: '⌕', color: '#a855f7' },
  { type: 'reviewer', slots: ['Reviewer 1', 'Reviewer 2'], capacity: 2, icon: '✓', color: '#14b8a6' },
  { type: 'tester', slots: ['Tester'], capacity: 1, icon: '➚', color: '#818cf8' },
  { type: 'ux', slots: ['UX'], capacity: 1, icon: '◎', color: '#10b981' },
]

const MODEL_NAMES: Record<string, string> = {
  'claude-opus-5-6': 'Claude Opus 5.6', 'claude-sonnet-5-6': 'Claude Sonnet 5.6',
  'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5', 'claude-fable-5-2': 'Claude Fable 5.2',
}
const modelName = (m: string | null) => (m ? MODEL_NAMES[m] ?? m : '—')
const money = (c: number | null | undefined) => (c == null ? '—' : '$' + (c >= 1 ? c.toFixed(2) : c.toFixed(4)))
const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}
const ago = (ts: number | null, now: number) => {
  if (!ts) return '—'
  const s = (now - ts) / 1000
  if (s < 45) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)}m ago`
  if (s < 86400) return `${Math.round(s / 3600)}h ago`
  return `${Math.round(s / 86400)}d ago`
}
const STATUS_COLOR: Record<string, string> = {
  idle: 'success', completed: 'success', busy: 'warning', running: 'warning',
  failed: 'error', lost: 'error', blocked: 'suggestion', interrupted: 'suggestion', queued: 'suggestion',
}
const statusIcon = (s: string) => (s === 'queued' ? '◌' : '●')
const AGENT_TOOLS = new Set(['Agent', 'Task'])
const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s)
const firstLine = (s: string): string => (s || '').split('\n')[0] ?? ''
const typeLabel = (t: string) => (t === 'ux' ? 'UX' : capitalize(t))

type Ev = Record<string, any>

function workerStatus(last?: string): string {
  const s = (last || '').slice(0, 300)
  if (/^\s*(Status|Verdict):\s*(failed|FAIL)\b/im.test(s)) return 'failed'
  if (/^\s*(Status|Verdict):\s*(blocked|BLOCKED)\b/im.test(s)) return 'blocked'
  return 'completed'
}

// Pair an agent_start with its dispatch (FIFO per sid|type). Dispatches the user denied never get an
// agent_start; skip such heads (older than RESERVE_MS) when a newer dispatch is waiting behind them.
function takeDispatch(q: Ev[] | undefined, ts: number): Ev | undefined {
  if (!q) return undefined
  while (q.length > 1 && ts - q[0]!.ts > RESERVE_MS) q.shift()
  return q.shift()
}

// Same replay as dashboard/lib.js buildState, kept in step with it. Events with a `host` come from another
// machine and end by the shared queue's proc_gone {host, pids}; the pane checks no pids of its own.
// sid: this pane's session, whose model the Lead row shows (none without one).
export function build(events: Ev[], now: number, maxWaitMs = DEFAULT_MAX_WAIT_S * 1000, sid = ''): { agents: SwarmAgent[]; tasks: SwarmTask[] } {
  const tasks: SwarmTask[] = []
  const byAid = new Map<string, SwarmTask>()
  const leadOpen = new Map<string, SwarmTask>()
  const queue = new Map<string, Ev[]>()
  const lastSeen = new Map<string, number>()
  const lastModel = new Map<string, string>()
  const sidOf = new Map<SwarmTask, string>()
  const waiting = new Map<string, SwarmTask>() // tuid -> queued task
  const waited = new Map<Ev, number>() // dispatch -> ms it spent queued
  const procOf = new Map<SwarmTask, Ev>() // another machine's task -> its event (host, cpid, pid)
  const goneAt = new Map<string, number>() // `${host}:${pid}` -> ts of its last proc_gone
  // First slot of the role with a free seat (running < capacity); all full: the least loaded one.
  const slotFor = (type: string) => {
    const r = ROSTER.find(x => x.type === type)
    const slots = r?.slots ?? [type]
    const cap = r?.capacity ?? 1
    const runningOn = (s: string) => tasks.filter(t => t.agent === s && t.status === 'running').length
    return slots.find(s => runningOn(s) < cap) ?? slots.reduce((a, b) => (runningOn(b) < runningOn(a) ? b : a))
  }
  // A new turn of a sid cannot start while its PreToolUse still blocks: that waiter was cancelled (Esc).
  const cancelWaiters = (e: Ev) => {
    for (const t of tasks) if (t.status === 'queued' && sidOf.get(t) === e.sid) { t.status = 'interrupted'; t.end = e.ts }
  }
  for (const e of events) {
    if (e.type) e.type = String(e.type).split(':').pop() // plugin prefix off, as lib.baseType
    if (e.ev === 'proc_gone' && Array.isArray(e.pids)) for (const p of e.pids) goneAt.set(`${e.host}:${p}`, Math.max(goneAt.get(`${e.host}:${p}`) ?? 0, e.ts))
    if (e.ev === 'lead_start') {
      cancelWaiters(e)
      const prev = leadOpen.get(e.sid)
      if (prev && prev.status === 'running') { prev.status = 'interrupted'; prev.end = e.ts }
      const t: SwarmTask = { id: `${e.sid}:${e.ts}`, type: 'lead', agent: 'Lead', desc: e.prompt ?? '', status: 'running',
        start: e.ts, end: null, cost: null, model: null, requestedBy: e.user || 'you', cwd: e.cwd ?? '' }
      leadOpen.set(e.sid, t); sidOf.set(t, e.sid); tasks.push(t); lastSeen.set('Lead', e.ts)
      if (e.host) procOf.set(t, e)
    } else if (e.ev === 'lead_stop') {
      cancelWaiters(e)
      const t = leadOpen.get(e.sid)
      if (t && t.status === 'running') {
        Object.assign(t, { status: 'completed', end: e.ts, cost: e.cost ?? null, model: e.model ?? null, result: e.last, tokens: e.tokens })
        if (e.model && e.sid === sid) lastModel.set('lead', e.model)
      }
      lastSeen.set('Lead', e.ts)
    } else if (e.ev === 'queued') {
      if (!e.tuid || waiting.has(e.tuid)) continue
      const t: SwarmTask = { id: `q:${e.tuid}`, type: e.type, agent: '', desc: e.desc ?? e.type, brief: e.brief, status: 'queued',
        start: e.ts, end: null, cost: null, model: null, requestedBy: 'Lead', cwd: e.cwd ?? '', tuid: e.tuid }
      waiting.set(e.tuid, t); sidOf.set(t, e.sid); tasks.push(t)
      if (e.host) procOf.set(t, e)
    } else if (e.ev === 'queue_timeout') {
      const t = e.tuid ? waiting.get(e.tuid) : undefined
      if (t && t.status === 'queued') {
        Object.assign(t, { status: 'failed', end: e.ts, waitedMs: e.waitedMs ?? e.ts - t.start, result: `Gave up waiting for a free ${e.type ?? t.type} agent` })
        waiting.delete(e.tuid)
      }
    } else if (e.ev === 'dispatch') {
      const q = e.tuid ? waiting.get(e.tuid) : undefined
      if (q && q.status === 'queued') {
        waited.set(e, e.ts - q.start)
        tasks.splice(tasks.indexOf(q), 1); waiting.delete(e.tuid)
      }
      const k = `${e.sid}|${e.type}`
      queue.set(k, [...(queue.get(k) ?? []), e])
    } else if (e.ev === 'denied') { // refused by the permission check after its dispatch: never pair it
      const k = `${e.sid}|${e.type}`
      queue.set(k, (queue.get(k) ?? []).filter(d => d.tuid !== e.tuid))
    } else if (e.ev === 'agent_start') {
      const prev = byAid.get(e.aid)
      if (prev) { Object.assign(prev, { status: 'running', end: null }); lastSeen.set(prev.agent, e.ts); continue } // resumed via SendMessage: same task (agent_stop cost is cumulative)
      const d = takeDispatch(queue.get(`${e.sid}|${e.type}`), e.ts)
      const t: SwarmTask = { id: e.aid, type: e.type, agent: '', desc: d?.desc ?? e.type, brief: d?.brief, status: 'running',
        start: e.ts, end: null, cost: null, model: null, requestedBy: 'Lead', cwd: e.cwd ?? '' }
      if (d?.tuid) t.tuid = d.tuid
      if (d && waited.has(d)) t.waitedMs = waited.get(d)
      if (e.tp) t.tp = e.tp
      t.agent = slotFor(e.type)
      byAid.set(e.aid, t); sidOf.set(t, e.sid); tasks.push(t); lastSeen.set(t.agent, e.ts)
      if (e.host) procOf.set(t, { ...e, cpid: e.cpid || d?.cpid })
    } else if (e.ev === 'agent_stop') {
      const t = byAid.get(e.aid)
      if (t) {
        Object.assign(t, { status: e.killed ? 'interrupted' : workerStatus(e.last), end: e.ts, cost: e.cost ?? null, model: e.model ?? null, result: e.last, tokens: e.tokens })
        if (e.model) lastModel.set(t.type, e.model)
        lastSeen.set(t.agent, e.ts)
      }
    } else if (e.ev === 'session_end') {
      for (const t of tasks) {
        if ((t.status === 'running' || t.status === 'queued') && sidOf.get(t) === e.sid) { t.status = 'interrupted'; t.end = e.ts }
      }
    }
  }
  // when process `pid` of another machine's task ended (its proc_gone), or 0
  const deadAt = (e: Ev | undefined, t: SwarmTask, pid: unknown) => {
    const g = e && pid ? goneAt.get(`${e.host}:${pid}`) ?? 0 : 0
    return g >= t.start ? g : 0
  }
  for (const t of tasks) {
    if (t.status !== 'running' && t.status !== 'queued') continue
    const p = procOf.get(t)
    if (deadAt(p, t, p?.cpid)) { t.end = deadAt(p, t, p?.cpid); t.status = 'interrupted' }
    else if (t.status === 'running' && now - t.start > STALE_MS) t.status = 'lost'
    // A waiter that outlived the max wait without a dispatch or queue_timeout (its hook died).
    else if (t.status === 'queued' && now - t.start > maxWaitMs + RESERVE_MS) { t.status = 'interrupted'; t.end = t.start + maxWaitMs + RESERVE_MS }
    else if (t.status === 'queued' && deadAt(p, t, p?.pid)) { t.end = deadAt(p, t, p?.pid); t.status = 'interrupted' }
  }
  const agent = (name: string, type: string, icon: string, capacity: number): SwarmAgent => {
    const mine = tasks.filter(t => t.agent === name)
    const running = mine.filter(t => t.status === 'running')
    const queued = tasks.filter(t => t.type === type && t.status === 'queued').length
    return { name, type, icon, capacity, status: running.length ? 'busy' : 'idle', active: running.length, queued,
      current: running.map(t => firstLine(t.desc)), model: lastModel.get(type) ?? null, tasks: mine.length,
      cost: mine.reduce((a, t) => a + (t.cost ?? 0), 0), lastUpdated: lastSeen.get(name) ?? null }
  }
  const agents = ROSTER.flatMap(r => r.slots.map(s => agent(s, r.type, r.icon, r.capacity)))
  for (const t of tasks) if (t.agent && !agents.some(a => a.name === t.agent)) agents.push(agent(t.agent, t.type, '•', 1))
  tasks.sort((a, b) => b.start - a.start)
  return { agents, tasks }
}

// ---------- the agent market: one stall per roster slot, at the crowd's own scale ----------
// The stalls are drawn in scene units (480 by 300, sliced like the scene but anchored top-left so the corner is
// never cropped), from drawings the scene keeps for them (tools/build-scene.mjs, "the agent market's kit").
const INK = '#2a1c14'
const MARKET_X = 0 // where the block's top-left corner sits, in scene units
const MARKET_Y = 16 // below the window's title bar
const CELL_W = 33
const CELL_H = 31
// the shoppers' shirts, one per stall
const SHIRTS = ['#d93a7c', '#5aa84a', '#e07a2a', '#7a4fa0', '#e8c23a', '#2f8f86', '#c8322c', '#3b7fd0', '#f4b6c8']

// The market as a nested <svg> over the scene: for each slot a stall in the slot's color with its name. An idle
// stall has its seller, who haggles with a passing shopper; a busy one (the agent is working) has its goods under
// a cloth, and the shopper who comes by finds no one. Visits are staggered so the stalls don't move in step.
export function marketSvg(busy: readonly string[]): string {
  let stalls = '', labels = ''
  ROSTER.flatMap(r => r.slots.map(name => ({ name, color: r.color }))).forEach(({ name, color }, i) => {
    const x = (i % 3) * CELL_W
    const y = Math.floor(i / 3) * CELL_H
    const away = busy.includes(name)
    stalls += `<g transform="translate(${x},${y})" style="--u:${color};--t:${color};--d:-${(i * 7) % 24}s">` +
      `<use href="#mst"/><use href="#${away ? 'mb' : 'mi'}"/>` +
      `<use class="mq" x="3" y="31" style="--t:${SHIRTS[i % SHIRTS.length]}" href="#${away ? 'mlook' : 'mbuy'}"/></g>`
    labels += `<text x="${x + 16.5}" y="${y + 5.3}">${name}</text>`
  })
  return `<svg viewBox="0 0 480 300" preserveAspectRatio="xMinYMin slice" width="100%" height="100%">` +
    `<g transform="translate(${MARKET_X},${MARKET_Y})"><rect class="bg" width="${3 * CELL_W}" height="${3 * CELL_H + 1}"/>${stalls}` +
    `<g font-family="monospace" font-size="4.8" font-weight="bold" text-anchor="middle" fill="${INK}">${labels}</g></g></svg>`
}

// ---------- the Milwaukee lab's agent room: a desk per roster slot, top right ----------
// Drawn like the market, from drawings the milwaukee-lab scene keeps (themes/milwaukee-lab/lab.mjs), and sliced like the
// scene so it sits on it: the room is 150 by 89 units from x 330, y 16, with 50 by 29 desks and a door at x 430-442.
const DESK_W = 50
const DESK_H = 29
// where idle agents chat in the red hall (scene units, on SIDEBAR's plan), in threes: in the nook under the room, left of
// the logo and right of it, filled two by two; the last two groups move with the hall (`hall`: its x offset, layout.mjs)
const HALL_SPOTS = [[454, 130, 0], [466, 127, 0], [190, 188, 1], [202, 192, 1], [356, 214, 1], [368, 210, 1], [460, 142, 0], [196, 206, 1], [362, 228, 1]]
// where an agent stands beside its desk, on the side of the aisle it walks up (x in the room, by column)
const DESK_SIDE = [50, 96, 145]
const WALK_S = 2.4

// A walk at a steady pace through points, drawn where it ends: nested legs, each sliding from where it starts (lm), a
// pose per leg shown while it lasts (lp: from behind going up, else coming, flipped going left), then `end` (lr).
function walk(pts: number[][], look: number, end: string): string {
  const lens = pts.slice(1).map(([x, y], k) => Math.hypot(x! - pts[k]![0]!, y! - pts[k]![1]!))
  const pace = lens.reduce((a, b) => a + b, 0) / WALK_S
  const sec = (n: number) => `${+n.toFixed(2)}s`
  let t = 0, legs = '', poses = '', open = 0
  lens.forEach((len, k) => {
    if (!len) return
    const [x0, y0] = pts[k]!, [x1, y1] = pts[k + 1]!
    const time = `--t:${sec(len / pace)};--w:${sec(t)}`
    const up = y1! < y0! && Math.abs(y1! - y0!) > Math.abs(x1! - x0!)
    legs += `<g class="lm" style="--x:${x0! - x1!}px;--y:${y0! - y1!}px;${time}">`
    poses += `<use class="lp" style="${time}"${!up && x1! < x0! ? ' transform="scale(-1,1)"' : ''} href="#l${up ? 'v' : 'a'}${look}"/>`
    open++
    t += len / pace
  })
  const [x, y] = pts.at(-1)!
  return `<g transform="translate(${x},${y})">${legs}${poses}${end.replace('style="', `class="lr" style="--w:${sec(t)};`)}${'</g>'.repeat(open)}</g>`
}

// A busy agent sits at its desk typing; an idle one has left an empty chair to chat in the hall, eating and drinking. While
// the chat's text appears (out) the idle ones walk through the room's door to stand beside their desks, and walk back
// (back). Each slot keeps one look (lw/li/lb by slot), and their bubbles are staggered.
export function labSvg(busy: readonly string[], shown: MarketMode = 'normal', hall = 0): string {
  let desks = '', plates = '', agents = ''
  let idle = 0
  ROSTER.flatMap(r => r.slots.map(name => ({ name, color: r.color }))).forEach(({ name, color }, i) => {
    const x = (i % 3) * DESK_W
    const y = Math.floor(i / 3) * DESK_H
    const away = busy.includes(name)
    desks += `<g transform="translate(${x},${y})" style="--u:${color}"><use href="#ldk"/>${away ? `<use href="#lw${i % 4}"/>` : ''}</g>`
    plates += `<text x="${x + 26.5}" y="${y + 4.9}">${name}</text>`
    if (away) return
    const [hx, hy, moves] = HALL_SPOTS[idle]!
    const spot = [hx! + moves! * hall, hy!]
    const pose = (href: string) => `<use style="--d:-${(i * 5) % 16}s" href="#${href}${i % 4}"/>`
    const chat = pose(idle++ < 6 ? 'li' : 'lb')
    if (shown === 'normal') {
      agents += chat.replace('<use ', `<use x="${spot[0]}" y="${spot[1]}" `)
      return
    }
    // up the hall's top to the door, along the aisle in front of the bottom desks, up the aisle beside its desk
    const desk = [330 + x + DESK_SIDE[i % 3]!, 16 + y + 24]
    const route = [spot, ...(spot[1]! > 150 ? [[spot[0]!, 146], [436, 146]] : [[436, 116]]), [436, 102], [desk[0]!, 102], desk]
    agents += shown === 'out' ? walk(route, i % 4, pose('li')) : walk(route.reverse(), i % 4, chat)
  })
  return `<svg viewBox="0 0 480 300" preserveAspectRatio="xMidYMid slice" width="100%" height="100%"><g transform="translate(330,16)">` +
    `<path class="lf" d="M0 0h150v89h-150z"/>${desks}` +
    `<path class="wl" d="M0 0h2v89h-2zM0 87h100v2h-100zm112 0h38v2h-38z"/><path fill="#ffffff" d="M14 81h26v5h-26z"/>` +
    `<g font-family="monospace" font-size="4.2" font-weight="bold" text-anchor="middle" fill="${INK}">${plates}<text x="27" y="85">AGENT ROOM</text></g></g>` +
    `${agents}</svg>`
}

// ---------- the cho-saigon look ----------
// Warm market daylight, and a lantern-lit night market in dark mode.
const made = makeColors(DEF)
// The person's bubble: mango by day, a lantern-lit brown at night; Claude's reply plate: a lantern brown, darker at night
// (makeColors doesn't take these eight).
const colors = {
  ...made.theme,
  inputs: {
    light: { ...made.theme.inputs.light, 'bg-user-message': '#f7d98b', 'text-user-message': '#2a1c14',
      'bg-assistant-message': '#3a2a1e', 'text-assistant-message': '#ffffff' },
    dark: { ...made.theme.inputs.dark, 'bg-user-message': '#3d3226', 'text-user-message': '#f3ead8',
      'bg-assistant-message': '#241a12', 'text-assistant-message': '#f3ead8' },
  },
} as const

// The person's message as a calico cat: a rounded bubble with an orange-patched ear and a
// black-patched ear on top and a curled tail at the bottom right. Cut in nine (`slice`: top, right,
// bottom, left), the ears sit in the top corners and the tail in the bottom-right one, so they draw
// once whatever the message's size; the outline is in the words' color so it shows in both modes.
const BODY = 'M14 22H110A12 12 0 0 1 122 34V94A12 12 0 0 1 110 106H14A12 12 0 0 1 2 94V34A12 12 0 0 1 14 22Z'
const EARS = 'M6 24L10 2L28 22ZM118 24L114 2L96 22Z'
const TAIL = 'M120 100C131 100 137 94 137 84C137 78 132 76 128 78C131 82 131 92 120 92Z'
const CAT_BUBBLE: ThemeMessageRule = {
  backgroundColor: 'bg-user-message',
  color: 'text-user-message',
  paddingTop: 32,
  paddingBottom: 14,
  paddingLeft: 16,
  paddingRight: 34,
  shadow: { x: 3, y: 3, blur: 0, color: '#2a1c1455' },
  fill: {
    vector: {
      viewBox: [140, 110],
      slice: [36, 44, 34, 30],
      paths: [
        { d: EARS, color: '#f6f1e6' },
        { d: 'M6 24L10 2L15 13L12 24Z', color: '#e07a2a' }, // orange patch
        { d: 'M118 24L114 2L109 13L112 24Z', color: '#2a1c14' }, // black patch
        { d: 'M11 21L12 10L22 21ZM113 21L112 10L102 21Z', color: '#f4b6c8' }, // inner ears
        { d: TAIL, color: '#f6f1e6' },
        { d: 'M137 84C137 78 132 76 128 78C129.5 80 130.5 82 130.8 84Z', color: '#e07a2a' }, // tail tip
        { d: BODY, color: 'bg-user-message' },
        { d: BODY + EARS + TAIL, strokeWidth: 2, color: 'text-user-message' },
      ],
    },
  },
}

const SCENE = 'cho-saigon'
const BASE: ThemeSetArgs = {
  colors,
  // Keep the scene sharp and visible everywhere, sidebar included: clear glass, no blur.
  backdrop: { scene: SCENE, glass: { blur: 0, opacity: 0 } },
}
// Claude's reply: the lab's plate (messageRule, below) in lantern brown, with a parasol-red corner and one of the market's
// goods stuck on its top-left corner; the crowd still steps aside while the words appear. A function, so the goods are
// picked anew each time the look goes on.
const PARASOL = '#d2452f'
// the goods' die-cut edge: a rattan tan, the lightest warm tone that keeps 3:1 against white and cream words
const GOODS_EDGE = '#a08060'
const marketLook = (): ThemeSetArgs => ({
  ...BASE,
  style: {
    Heading: { fontFamily: ['mono'], fontWeight: 'bold' },
    UserMessage: CAT_BUBBLE,
    AssistantMessage: messageRules('assistant', PARASOL, GOODS, GOODS_EDGE, GOODS_PAL),
    // the tool row on the same plate, rounded like the replies
    ToolUse: { fontFamily: ['mono'], backgroundColor: 'bg-assistant-message', color: 'text-assistant-message', radius: 8, paddingX: 10 },
  },
})

// ---------- the milwaukee-lab look ----------
// Concrete greys and Milwaukee red; the person's message is a red block with white words (a deep red at night).
// Claude's words, larger and semibold, sit on a solid dark plate. Over a backdrop the app draws a rule's colors only on
// a fill solid enough, and every color of the drawing counts as behind the words: 0.4.1's 70% and 0.4.2's 90% glass
// were both dropped for the app's own colors on the desktop app, so the plate is solid, and every sticker color and the
// red corner stay at 3:1 or more against the words.
const milMade = makeColors(MIL)
const MIL_COLORS: ThemeSetArgs['colors'] = {
  ...milMade.theme,
  inputs: {
    light: { ...milMade.theme.inputs.light, 'bg-user-message': '#db011c', 'text-user-message': '#ffffff',
      'bg-assistant-message': '#1c1c20', 'text-assistant-message': '#ffffff' },
    dark: { ...milMade.theme.inputs.dark, 'bg-user-message': '#6a0c18', 'text-user-message': '#f3ead8',
      'bg-assistant-message': '#141416', 'text-assistant-message': '#f3ead8' },
  },
}
// Claude's reply: a rounded plate with a tool sticker on its top-left corner and a red corner at the bottom
// right. The sticker and the red corner sit in the corners of the 9-slice, so they draw once whatever the box's size.
// The sticker is stuck on the corner, hanging over the plate's edge; the words run the full width below it, and a
// one-line reply is still as tall as the two corners. The red corner fits a right slice of 32, and the right padding
// makes a one-word message's box at least as wide as the left and right slices, so short messages keep both corners.
const GLASS = 'M22 10H116A12 12 0 0 1 128 22V84A12 12 0 0 1 116 96H22A12 12 0 0 1 10 84V22A12 12 0 0 1 22 10Z'
// a 4-point red band round the bottom-right corner, 3 points inside the plate's edge so the dark rim keeps it apart
// from the lab's red floor, cut on a slant at both ends, with two slashes before it
const RED_CORNER = 'M108 93H116A9 9 0 0 0 125 84V70L121 74V84A5 5 0 0 1 116 89H112Z'
const SLASHES = 'M101 93H105L109 89H105ZM96 93H100L104 89H100Z'
// The sticker is upright and drawn 1.5 points to a pixel (3 screen pixels on a 2x screen), small beside the words.
// The lab's two kinds of message wear it, Claude's on the dark plate with a red band and the person's on the red plate with a
// black band (red on red would vanish); the market's replies wear it too, with its goods for stickers.
type Who = 'assistant' | 'user'
const ACCENT: Record<Who, `#${string}`> = { assistant: '#db011c', user: '#1c1c1c' }
// the stickers' die-cut edge: a steel grey, the lightest that keeps 3:1 against white and cream words (white can't)
const EDGE = '#84848a'
// One plate: `who`'s message colors, the corner band in `accent`, and `art` (a sticker) on the top-left corner.
const messageRule = (who: Who, accent: `#${string}`, art: ReturnType<typeof sticker>): ThemeMessageRule => ({
  backgroundColor: `bg-${who}-message`,
  color: `text-${who}-message`,
  // the red plate keeps its hard shadow, so it stands off the lab's red floor (the shadow is never behind the words)
  ...(who === 'user' ? { shadow: { x: 3, y: 3, blur: 0, color: '#1c1c1c55' } } : {}),
  paddingTop: 32,
  paddingBottom: 13,
  paddingLeft: 16,
  paddingRight: 48,
  fill: {
    vector: {
      viewBox: [128, 96],
      slice: [32, 32, 27, 42],
      paths: [
        { d: GLASS, color: `bg-${who}-message` },
        { d: RED_CORNER + SLASHES, color: accent },
        ...art,
      ],
    },
  },
})
// A rule list holds 4 rules and each reply keeps one: every time the look goes on, 4 different stickers of a set (the
// lab's 20 tools, the market's goods), drawn in the set's palette with an `edge` die-cut.
const messageRules = (who: Who, accent: `#${string}`, set: readonly { grid: readonly string[] }[], edge: `#${string}`,
  pal?: Record<string, `#${string}`>) => {
  const left = [...set]
  return [0, 1, 2, 3].map(() =>
    messageRule(who, accent, sticker(left.splice(Math.floor(Math.random() * left.length), 1)[0]!.grid, 22, 17, 1.5, 0, edge, pal)))
}
// both floor plans wear the same look; only the backdrop's scene differs
const milBase = (scene: string): ThemeSetArgs => ({ colors: MIL_COLORS, backdrop: { scene, glass: { blur: 0, opacity: 0 } } })
const milLook = (scene: string): ThemeSetArgs => ({
  ...milBase(scene),
  style: {
    Text: { fontSize: 16, lineHeight: 24, fontWeight: 'semibold' },
    Heading: { fontWeight: 'bold' },
    AssistantMessage: messageRules('assistant', ACCENT.assistant, TOOLS, EDGE),
    UserMessage: messageRules('user', ACCENT.user, TOOLS, EDGE),
    // the tool row on the same plate, rounded like the replies
    ToolUse: { fontFamily: ['mono'], backgroundColor: 'bg-assistant-message', color: 'text-assistant-message', radius: 8, paddingX: 10 },
  },
})

// The themes a session can pick (/swarm-board theme, the ▾ picker by the shoo icon). `look` is set, or `base` on an
// older build that refuses `style`; a theme with no look (none) leaves the app's own look: picking it clears the theme.
// `look` is a function so the market and the lab pick their reply stickers anew each time it goes on.
// `scene` is what the theme's Backdrop draws: its scene in each mode, their alt texts, and the agents drawn over it.
type Scene = { modes: Record<MarketMode, string>; alt: Record<MarketMode, string>; agents: (busy: readonly string[], shown: MarketMode) => string; agentsAlt: string }
type Theme = { id: string; label: string; aliases: string[]; look?: () => ThemeSetArgs; base?: ThemeSetArgs; scene?: Scene }
const SAIGON: Scene = {
  modes: { normal: SCENE_NORMAL, out: SCENE_OUT, back: SCENE_BACK },
  alt: {
    normal: 'A pixel-art Saigon market seen from above: stalls, shoppers haggling, a dog chasing a man, a kid begging for candy',
    out: 'The market crowd steps aside to the edges to leave the middle clear',
    back: 'The market crowd walks back into the middle',
  },
  agents: marketSvg,
  agentsAlt: 'in the top-left corner a stall for each of the swarm\'s agents, empty while it works',
}
// the lab on either floor plan: even (a closed sidebar) or with the left 97 units left to an open sidebar; `hall` is the
// plan's hall offset (themes/milwaukee-lab/layout.mjs, dx.hall), for the idle agents
const milScene = (m: { SCENE_NORMAL: string; SCENE_OUT: string; SCENE_BACK: string }, hall: number): Scene => ({
  modes: { normal: m.SCENE_NORMAL, out: m.SCENE_OUT, back: m.SCENE_BACK },
  alt: {
    normal: 'A pixel-art tool test lab seen from above: rooms for drop, wet, loud, manual and automated tests, battery and torque labs, around a red central hall with café tables',
    out: 'The lab crew steps aside through the doors into the side rooms to leave the middle clear',
    back: 'The lab crew walks back out into the hall',
  },
  agents: (busy, shown) => labSvg(busy, shown, hall),
  agentsAlt: 'in the top-right corner a desk for each of the swarm\'s agents, the agent typing there while it works and chatting in the hall otherwise',
})
const THEMES: Theme[] = [
  { id: 'cho-saigon', label: 'Chợ Sài Gòn', aliases: ['saigon'], look: marketLook, base: BASE, scene: SAIGON },
  { id: 'milwaukee-lab', label: 'Milwaukee Lab', aliases: ['milwaukee', 'mil'], look: () => milLook('milwaukee-lab'), base: milBase('milwaukee-lab'), scene: milScene(LAB, -40) },
  { id: 'milwaukee-lab-sidebar', label: 'Milwaukee Lab · sidebar', aliases: ['mil-sidebar'], look: () => milLook('milwaukee-lab-sidebar'),
    base: milBase('milwaukee-lab-sidebar'), scene: milScene(LAB_SIDEBAR, 0) },
  { id: 'none', label: 'Không theme', aliases: [] },
]
const findTheme = (name: string) => {
  const n = name.toLowerCase()
  return THEMES.find(t => t.id === n || t.aliases.includes(n))
}
const current = async ($: EngineInterface) => findTheme(await read($, chosen)) ?? THEMES[0]!
// The free gutter's columns right of the float's 1-column offset, as the last BesidePrompt draw saw them.
let gutter = 5
// What the picker (shoo.tsx) is drawn from: a list row is cut to the gutter.
const pickerProps = (t: Theme) => ({ theme: t.id, cols: gutter, themes: THEMES.map(({ id, label }) => ({ id, label })) })

// The whole backdrop as one SVG: a theme's scene (cho-saigon's unless named by id), with its agents spliced in.
export function backdrop(shown: MarketMode, busy: readonly string[] | null, id = 'cho-saigon') {
  // an id with no scene (none, or unknown) gets cho-saigon's, as the tests' two-argument calls do
  const theme = THEMES.find(t => t.id === id)?.scene ?? SAIGON
  const scene = theme.modes[shown]
  const source = busy ? scene.slice(0, scene.lastIndexOf('</svg>')) + theme.agents(busy, shown) + '</svg>' : scene
  const alt = theme.alt[shown] + (busy ? `; ${theme.agentsAlt}` : '')
  return { source, alt }
}

// How long the middle stays clear after the last text appears, and after the shoo button.
const QUIET_MS = 10_000
const SHOO_MS = 20_000
// The module's own timer (a reload starts it over, which is harmless: the next text re-arms it).
let timer: Timer | undefined
// When the middle may fill again: the later of the last text's quiet spell and the last shoo.
let clearUntil = 0

const setMode = ($: EngineInterface, value: MarketMode) => update($, mode, () => value)

// Text is appearing: clear the middle (once) and hold it clear.
async function clear($: EngineInterface) {
  timer?.cancel()
  timer = undefined
  if ((await read($, mode)) !== 'out') await setMode($, 'out')
}

// No new text: after a quiet spell (or what is left of a shoo) everyone walks back, then the day goes on.
async function settle($: EngineInterface, ms = QUIET_MS) {
  const now = await $.clock.now()
  clearUntil = Math.max(clearUntil, now + ms)
  timer?.cancel()
  timer = $.clock.after(clearUntil - now, () => {
    void setMode($, 'back')
    timer = $.clock.after(SCENE_MS + 300, () => void setMode($, 'normal'))
  })
}

// For /swarm-board: whether the message styles took, and what the last Backdrop render drew.
let styles = 'not set'
let backdropSeen = ''

// Puts a theme's look on. An older build may not take `style`: keep the colors and the scene. No theme at all leaves
// the board working. A theme with no look clears the session's theme: only ever on the person's pick, since a clear
// wipes whatever theme stands, another plugin's too.
async function wear($: EngineInterface, t: Theme) {
  if (!t.look) {
    try {
      await $.theme.clear()
      styles = 'off (theme none)'
    } catch (err) {
      styles = `off (theme none; clear failed: ${String(err)})`
    }
    return
  }
  try {
    await $.theme.set(t.look())
    styles = 'on'
  } catch (err) {
    styles = `off (${String(err)})`
    try { if (t.base) await $.theme.set(t.base) } catch (err2) { styles = `off, no theme (${String(err2)})` }
  }
}

// The person picked a theme, by command or picker: this session wears it from now on.
async function pick($: EngineInterface, t: Theme) {
  await update($, chosen, () => t.id)
  await wear($, t)
}

let logPath = ''
let remotePath = ''
let rotatedPath = ''
let maxWaitMs = 0
let sessionId = ''
let seen = ''
let stuckMs = DEFAULT_STUCK_S * 1000

// The newest MAX_READ of a JSONL file as events; [] when missing. `fresh` false: ignore it, and so a copy of
// the other machines' events older than REMOTE_FRESH_MS (sync stopped, queue unreachable) shows nothing.
async function readLog($: EngineInterface, path: string, st: { size: number } | null, maxRead = MAX_READ): Promise<Ev[]> {
  if (!st || maxRead <= 0) return []
  let text = ''
  try {
    const offset = Math.max(0, st.size - maxRead)
    text = await $.fs.read(path, { offset, length: st.size - offset })
    if (offset > 0) text = text.slice(text.indexOf('\n') + 1)
  } catch {
    return []
  }
  const events: Ev[] = []
  for (const line of text.split('\n')) {
    if (!line) continue
    try {
      const e = JSON.parse(line)
      if (e.type) e.type = String(e.type).split(':').pop()
      events.push(e)
    } catch { /* torn line */ }
  }
  return events
}

// Display only, as dashboard/lib.js buildState: a running agent whose transcript (tp) has been silent stuckMs is
// marked stuck; it keeps its status and its slot. mtimes: tp -> mtimeMs, missing = unknown (never stuck).
export function markStuck(tasks: SwarmTask[], now: number, mtimes: Map<string, number>, stuckMs: number): SwarmTask[] {
  return tasks.map(t => {
    const { stuck, silentMs, ...rest } = t
    const m = t.status === 'running' && t.tp ? mtimes.get(t.tp) : undefined
    if (m === undefined) return rest
    const silent = Math.max(0, now - m)
    return silent >= stuckMs ? { ...rest, silentMs: silent, stuck: true } : { ...rest, silentMs: silent }
  })
}

// Merge another machine's events into this one's: deduped (two syncs may both append), in ts order.
export function mergeEvents(local: Ev[], remote: Ev[]): Ev[] {
  if (!remote.length) return local
  const keys = new Set<string>()
  const fresh = remote.filter(e => { const k = JSON.stringify(e); return !keys.has(k) && !!keys.add(k) })
  return [...local, ...fresh].sort((a, b) => a.ts - b.ts)
}

async function refresh($: EngineInterface) {
  try {
    const now = await $.clock.now()
    if (!logPath) {
      const home = (await $.env.get('SWARM_HOME')) ??
        `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''}/.claude/swarm`
      logPath = `${home}/events.jsonl`
      rotatedPath = `${home}/events.1.jsonl`
      remotePath = `${home}/remote-events.jsonl`
      const w = Number((await $.env.get('SWARM_QUEUE_MAX_WAIT_S')) || DEFAULT_MAX_WAIT_S)
      maxWaitMs = (Number.isFinite(w) && w > 0 ? w : DEFAULT_MAX_WAIT_S) * 1000
      try { sessionId = await $.session.id() } catch { /* unknown: the Lead row shows no model */ }
      const k = Number((await $.env.get('SWARM_STUCK_S')) || DEFAULT_STUCK_S)
      stuckMs = (Number.isFinite(k) && k > 0 ? k : DEFAULT_STUCK_S) * 1000
    }
    const stat = async (p: string) => { try { return await $.fs.stat(p) } catch { return null } }
    // Transcripts of running agents, stat'ed on every poll: silence grows while the log stays unchanged.
    const stuck = async (tasks: SwarmTask[]) => {
      const mtimes = new Map<string, number>()
      for (const t of tasks) {
        if (t.status !== 'running' || !t.tp || mtimes.has(t.tp)) continue
        const m = await stat(t.tp)
        if (m) mtimes.set(t.tp, m.mtimeMs)
      }
      return markStuck(tasks, now, mtimes, stuckMs)
    }
    const st = await stat(logPath)
    let rst = await stat(remotePath)
    if (rst && now - rst.mtimeMs > REMOTE_FRESH_MS) rst = null
    const key = `${st?.size}:${st?.mtimeMs}|${rst?.size}:${rst?.mtimeMs}`
    if (key === seen) {
      const tasks = await stuck((await read($, snapshot)).tasks)
      await update($, snapshot, s => ({ ...s, tasks, at: now })) // keep ages/elapsed (and silence) ticking
      return
    }
    seen = key
    // The hook rotates a log past 32 MB into events.1.jsonl: a short current log continues in it, as lib.readEvents.
    const room = MAX_READ - (st?.size ?? 0)
    const older = room > 0 ? await readLog($, rotatedPath, await stat(rotatedPath), room) : []
    const events = mergeEvents([...older, ...await readLog($, logPath, st)], await readLog($, remotePath, rst))
    const built = build(events, now, maxWaitMs, sessionId)
    const agents = built.agents, tasks = await stuck(built.tasks)
    await update($, snapshot, () => ({ agents, tasks, at: now, source: logPath }))
    // Store who is busy only when that changes, so the backdrop redraws only then.
    const busy = st || rst ? agents.filter(a => a.status === 'busy').map(a => a.name) : null
    if (JSON.stringify(busy) !== JSON.stringify(await read($, market))) await update($, market, () => busy)
  } catch (err) {
    await update($, snapshot, s => ({ ...s, error: String(err) }))
  }
}

// A cloud session's page runs no surface module, so there the shoo icon (a Client) is left out: /swarm-board shoo instead.
let cloud = false

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    cloud = (await $.env.get('CLAUDE_CODE_REMOTE')) === 'true'
    await $.command.register({ name: 'swarm-board', description: 'Open the swarm pane: agent status and task history; shoo clears the scene\'s middle for 20 s; theme lists or picks this session\'s theme', argumentHint: `[shoo | theme [${THEMES.map(t => t.id).join('|')}]]` })
    void $.ui.open({ id: PANE, title: TITLE })
    clearUntil = 0
    await setMode($, 'normal')
    const unpainted = made.problems.find(line => line.startsWith("Desktop won't paint"))
    if (unpainted !== undefined) $.ui.toast(unpainted)
    // A new session starts on cho-saigon; a reload wears the session's pick again. With none nothing is cleared here:
    // a clear at the start (or a reload) would wipe another plugin's theme.
    const t = await current($)
    if (t.look) await wear($, t)
    else styles = 'off (theme none)'
    await refresh($)
    $.clock.every(POLL_MS, () => { void refresh($) })
    return next(e)
  })

  // Text is appearing: the crowd clears the middle. Never in the way: if that fails, the prompt goes on.
  on('prompt.submit', async ($, e, next) => {
    await clear($)
    await settle($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    await clear($)
    await settle($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    await clear($)
    await settle($)
    return next(e)
  })

  on('command.run', { command: 'swarm-board' }, async ($, e) => {
    const [word = '', id] = e.args.trim().split(/\s+/)
    const sub = word.toLowerCase()
    if (sub === 'shoo' && !(await current($)).look) return { text: 'No theme is on (theme none): there is nothing to clear.' }
    if (sub === 'shoo') {
      await clear($)
      await settle($, SHOO_MS)
      return { text: 'The middle is clear for 20 s.' }
    }
    if (sub === 'theme') {
      const cur = await current($)
      if (!id) {
        const list = THEMES.map(t => `${t.id} (${t.label})${t === cur ? ' ← current' : ''}`).join(', ')
        return { text: `Themes: ${list}. Pick one with /swarm-board theme <id>.` }
      }
      const t = findTheme(id)
      if (!t) return { text: `Unknown theme "${id}". Themes: ${THEMES.map(x => x.id).join(', ')}.` }
      await pick($, t)
      return { text: `Theme: ${t.id} (${t.label}) for this session.` }
    }
    const r = await $.ui.open({ id: PANE, title: TITLE })
    await refresh($)
    // 0.1.5: say what the surface answered, so an empty pane can be told apart from an unplaced one
    const busy = await read($, market)
    const theme = `market: ${busy ? `${busy.length} busy` : 'no swarm log'}; backdrop: ${backdropSeen || 'never drawn here'}; ` +
      `theme: ${(await current($)).id}; message styles: ${styles}`
    return { text: r.isPlaced ? `Swarm pane opened (0.4.5). ${theme}` : `Swarm pane not placed (0.4.5): ${r.reason}. ${theme}` }
  })

  on('ui.render', { component: 'Pane' }, async ($, e) => {
    try {
      const { Box, Text, Button } = $.ui.resolve(e)
      const snap = await read($, snapshot)
      const v = await read($, view)
      const now = snap.at || Date.now()
      const setView = (patch: Partial<View>) => update($, view, cur => ({ ...cur, ...patch }))
      const cols = e.props.bodyColumns ?? 100
      const wide = cols >= 90

      const day = new Date(now); day.setHours(0, 0, 0, 0)
      const today = snap.tasks.filter(t => t.start >= day.getTime())
      const busy = snap.agents.filter(a => a.status === 'busy').length
      const running = snap.tasks.filter(t => t.status === 'running').length
      const queued = snap.tasks.filter(t => t.status === 'queued').length
      const capW = wide ? 18 : 11

      const Cell = (p: { w: number | 'grow'; children: any; color?: string; dim?: boolean; bold?: boolean; right?: boolean }) => (
        <Box width={p.w === 'grow' ? undefined : p.w} flexGrow={p.w === 'grow' ? 1 : 0} flexShrink={p.w === 'grow' ? 1 : 0} paddingRight={1} justifyContent={p.right ? 'flex-end' : 'flex-start'}>
          <Text wrap="truncate-end" color={p.color} dimColor={p.dim} bold={p.bold} tabular>{p.children}</Text>
        </Box>
      )
      const Badge = ({ s }: { s: string }) => <Text color={STATUS_COLOR[s] ?? 'inactive'} bold>{statusIcon(s)} {s.toUpperCase()}</Text>

      const tabs = (
        <Box flexDirection="row" gap={1} marginBottom={1}>
          <Button key="tab-agents" hotkey="a" variant={v.tab === 'agents' ? 'primary' : undefined}
            onPress={() => setView({ tab: 'agents', open: null })}>Agents</Button>
          <Button key="tab-tasks" hotkey="t" variant={v.tab === 'tasks' ? 'primary' : undefined}
            onPress={() => setView({ tab: 'tasks', open: null })}>Tasks ({snap.tasks.length})</Button>
          {v.filter ? <Button key="clear" onPress={() => setView({ filter: '', page: 0 })}>✕ {v.filter}</Button> : null}
          <Text dimColor>  {busy}/{snap.agents.length} busy · {running} running{queued ? ` · ${queued} queued` : ''} · today {today.length} tasks · {money(today.reduce((a, t) => a + (t.cost ?? 0), 0))}</Text>
        </Box>
      )

      if (snap.error || !snap.source) {
        return <Box flexDirection="column">{tabs}<Text dimColor>{snap.error ?? 'Loading…'}</Text></Box>
      }

      if (v.tab === 'agents') {
        return (
          <Box flexDirection="column">
            {tabs}
            <Box flexDirection="row">
              <Cell w={16} dim bold>NAME</Cell><Cell w={9} dim bold>STATUS</Cell><Cell w={capW} dim bold>CAPACITY</Cell>
              <Cell w={18} dim bold>MODEL</Cell>{wide ? <Cell w={7} dim bold right>TASKS</Cell> : null}
              {wide ? <Cell w={10} dim bold right>COST</Cell> : null}<Cell w={11} dim bold>UPDATED</Cell>
              {wide ? <Cell w="grow" dim bold>CURRENT</Cell> : null}
            </Box>
            {snap.agents.map(a => (
              // A row is a Box, its name a text Button: older desktop apps refuse a Button holding a Box.
              <Box key={`row-${a.name}`} flexDirection="row">
                  <Box width={16} flexShrink={0} paddingRight={1}>
                    <Button key={`agent-${a.name}`} plain onPress={() => setView({ tab: 'tasks', filter: a.name, page: 0, open: null })}><Text bold wrap="truncate-end">{a.icon} {a.name}</Text></Button>
                  </Box>
                  {snap.tasks.some(t => t.stuck && t.agent === a.name)
                    ? <Cell w={9} color="error">⚠ STUCK</Cell>
                    : <Cell w={9} color={STATUS_COLOR[a.status]}>● {a.status.toUpperCase()}</Cell>}
                  <Box width={capW} flexShrink={0} paddingRight={1} flexDirection="row">
                    <Text tabular>{a.active} / {a.capacity}</Text>
                    {a.queued ? <Text dimColor wrap="truncate-end"> +{a.queued}{wide ? ' waiting' : ''}</Text> : null}
                  </Box>
                  <Cell w={18}>{modelName(a.model)}</Cell>
                  {wide ? <Cell w={7} right>{String(a.tasks)}</Cell> : null}
                  {wide ? <Cell w={10} right>{money(a.cost)}</Cell> : null}
                  <Cell w={11} dim>{ago(a.lastUpdated, now)}</Cell>
                  {wide ? <Cell w="grow" color="warning">{a.current[0] ?? ''}</Cell> : null}
              </Box>
            ))}
          </Box>
        )
      }

      const rows = v.filter ? snap.tasks.filter(t => t.agent === v.filter || t.status === v.filter) : snap.tasks
      const open = v.open ? snap.tasks.find(t => t.id === v.open) : undefined
      if (open) {
        return (
          <Box flexDirection="column">
            {tabs}
            <Button key="back" onPress={() => setView({ open: null })}>‹ Back</Button>
            <Text bold wrap="wrap">{open.desc}</Text>
            <Text><Badge s={open.status} />  {open.agent || '—'} ({open.type}) · requested by {open.requestedBy}</Text>
            {open.status === 'queued' ? <Text color="suggestion">Waiting for a free {typeLabel(open.type)} agent… ({dur(now - open.start)})</Text> : null}
            {open.waitedMs != null ? <Text dimColor>Waited {dur(open.waitedMs)} for a free slot</Text> : null}
            {open.stuck ? <Text color="error" wrap="wrap">⚠ Stuck? Its transcript has been silent {dur(open.silentMs ?? 0)}. It still holds its slot: stop it (TaskStop {open.id}) to free it.</Text> : null}
            <Text dimColor>{modelName(open.model)} · {money(open.cost)} · {dur((open.end ?? now) - open.start)} · {new Date(open.start).toLocaleString()}</Text>
            {open.tokens ? <Text dimColor>tokens: {open.tokens.input + open.tokens.cacheRead + open.tokens.cacheWrite} in · {open.tokens.output} out</Text> : null}
            <Text dimColor>{open.cwd}</Text>
            {open.brief ? <Box flexDirection="column" marginTop={1}><Text bold>Brief from Lead</Text><Text wrap="wrap" maxLines={14}>{open.brief}</Text></Box> : null}
            {open.result ? <Box flexDirection="column" marginTop={1}><Text bold>Result</Text><Text wrap="wrap" maxLines={14}>{open.result}</Text></Box> : null}
          </Box>
        )
      }
      const pages = Math.max(1, Math.ceil(rows.length / PAGE))
      const page = Math.min(v.page, pages - 1)
      const slice = rows.slice(page * PAGE, page * PAGE + PAGE)
      return (
        <Box flexDirection="column">
          {tabs}
          <Box flexDirection="row">
            <Cell w={wide ? 40 : 28} dim bold>DESCRIPTION</Cell><Cell w={13} dim bold>STATUS</Cell>
            <Cell w={9} dim bold right>COST</Cell>{wide ? <Cell w={17} dim bold>MODEL</Cell> : null}
            <Cell w={12} dim bold>AGENT</Cell>{wide ? <Cell w={12} dim bold>REQUESTED BY</Cell> : null}
            <Cell w={9} dim bold right>ELAPSED</Cell>
          </Box>
          {slice.length === 0 ? <Text dimColor>No tasks yet. Give Claude a task.</Text> : null}
          {slice.map(t => (
            <Box key={`row-${t.id}`} flexDirection="row">
                <Box width={wide ? 40 : 28} flexShrink={0} paddingRight={1}>
                  <Button key={`task-${t.id}`} plain onPress={() => setView({ open: t.id })}><Text wrap="truncate-end">{firstLine(t.desc) || t.id}</Text></Button>
                </Box>
                {t.stuck
                  ? <Cell w={13} color="error">⚠ STUCK {Math.floor((t.silentMs ?? 0) / 60e3)}m</Cell>
                  : <Cell w={13} color={STATUS_COLOR[t.status]}>{statusIcon(t.status)} {t.status.toUpperCase()}</Cell>}
                <Cell w={9} right>{money(t.cost)}</Cell>
                {wide ? <Cell w={17}>{modelName(t.model)}</Cell> : null}
                <Cell w={12} dim={!t.agent}>{t.agent || '—'}</Cell>
                {wide ? <Cell w={12} dim>{t.requestedBy}</Cell> : null}
                <Cell w={9} right>{dur((t.end ?? now) - t.start)}</Cell>
            </Box>
          ))}
          <Box flexDirection="row" gap={1} marginTop={1}>
            <Text dimColor>{rows.length ? page * PAGE + 1 : 0}–{Math.min(rows.length, (page + 1) * PAGE)} of {rows.length}</Text>
            {page > 0 ? <Button key="prev" hotkey="[" onPress={() => setView({ page: page - 1 })}>‹ Prev</Button> : null}
            {page < pages - 1 ? <Button key="next" hotkey="]" onPress={() => setView({ page: page + 1 })}>Next ›</Button> : null}
          </Box>
        </Box>
      )
    } catch (err) {
      // show a draw error in the pane instead of "has not drawn in this pane"
      const { Box, Text } = $.ui.resolve(e)
      return <Box flexDirection="column"><Text bold>swarm-board draw error</Text><Text wrap="wrap">{String((err as Error)?.stack ?? err)}</Text></Box>
    }
  })

  // Names the swarm agent on the Agent tool's gray transcript row.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!AGENT_TOOLS.has(e.props.tool) || e.props.isExpanded) return next(e)
    const snap = await read($, snapshot)
    const task = snap.tasks.find(t => t.tuid === e.props.tool_use_id)
    const input = (e.props.input ?? {}) as { subagent_type?: unknown }
    const type = typeof input.subagent_type === 'string' ? input.subagent_type.split(':').pop() ?? '' : ''
    const { Box, Text } = $.ui.resolve(e)
    if (task?.status === 'queued') {
      const row = await next(e)
      return (
        <Box flexDirection="row" gap={1}>
          <Text dimColor>◌ Queued · waiting for a {typeLabel(task.type)}</Text>
          {row}
        </Box>
      )
    }
    const name = task?.agent || typeLabel(type)
    if (!name) return next(e)
    const row = await next(e)
    const done = task ? task.status !== 'running' : !e.props.isRunning
    return (
      <Box flexDirection="row" gap={1}>
        <Text bold color={done ? undefined : 'warning'} dimColor={done}>{name}</Text>
        {row}
      </Box>
    )
  })

  // The session theme's scene with its agents, as one interactive Svg: one frame keeps the animation smooth.
  // Another theme's backdrop, surfaces that draw no scene, and a session on theme none are passed on.
  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const t = await current($)
    if (!t.scene || e.props.scene !== t.id) return next(e)
    const { Svg } = $.ui.resolve(e)
    const { source, alt } = backdrop(await read($, mode), await read($, market), t.id)
    backdropSeen = `${e.surface}, scene ${e.props.scene}, ${source.length} chars`
    return <Svg source={source} alt={alt} isInteractive />
  })

  // Neither Spinner nor ToolProgress carries the "N subagents working" text,
  // so running swarm agents get a dim band above the prompt instead.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const snap = await read($, snapshot)
    const running = snap.tasks.filter(t => t.status === 'running' && t.type !== 'lead').slice(0, 3)
    // Oldest waiter first: it is next in line for a slot.
    const queued = snap.tasks.filter(t => t.status === 'queued').sort((a, b) => a.start - b.start)
    if (!running.length && !queued.length) return next(e)
    const now = snap.at || Date.now()
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {running.map(t => (
          <Box key={t.id}><Text dimColor wrap="truncate-end">{t.stuck ? `⚠ ${t.agent} stuck? silent ${dur(t.silentMs ?? 0)}` : `● ${t.agent}`} · {firstLine(t.desc)} · {dur(now - t.start)}</Text></Box>
        ))}
        {queued.slice(0, 2).map(t => (
          <Box key={t.id}><Text dimColor wrap="truncate-end">◌ Waiting for a {typeLabel(t.type)} · {firstLine(t.desc)} · {dur(now - t.start)}</Text></Box>
        ))}
        {queued.length > 2 ? <Box key="more"><Text dimColor>+{queued.length - 2} more</Text></Box> : null}
      </Box>
    )
  })

  // On desktop, a small round shoo icon just right of the message box, at its foot: a width-0 cell (no room taken) that
  // stands at the message box's right edge, its float one column into the free gutter. A click clears the market's middle.
  // Above it a small ▾ opens the theme picker; on theme none the icon is gone and the ▾ stays.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (cloud || e.surface !== 'desktop' || e.props.floatColumns < 6) return next(e)
    gutter = e.props.floatColumns - 1
    const { Box, Client } = $.ui.resolve(e)
    return (
      <Box width={0}>
        <Box position="absolute" left={1} bottom={0}>
          <Client key="shoo" module="./shoo.tsx" props={pickerProps(await current($))} />
        </Box>
      </Box>
    )
  })
  on('ui.message', async ($, e, next) => {
    if (e.element !== 'shoo') return next(e)
    if (e.data === 'shoo') {
      if (!(await current($)).look) return {}
      await clear($)
      await settle($, SHOO_MS)
      return {}
    }
    const id = (e.data as { theme?: unknown } | null)?.theme
    const t = typeof id === 'string' ? findTheme(id) : undefined
    if (!t) return next(e)
    await pick($, t)
    return { props: pickerProps(t) }
  })
}
